// Minimal Chrome DevTools Protocol client over Node's built-in WebSocket.
// Flat sessions: every message carries an optional sessionId.
export class CdpError extends Error {
    constructor(message) {
        super(message);
        this.name = 'CdpError';
    }
}
/** Rejects with a CdpError if `promise` has not settled within `ms`. The timer is cleared as soon as the promise settles. */
export function withTimeout(promise, ms, label) {
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new CdpError(`${label}: no response within ${ms}ms`)), ms);
        promise.then((v) => { clearTimeout(timer); resolve(v); }, (e) => { clearTimeout(timer); reject(e); });
    });
}
/** Default time a single protocol call may take before it is treated as a hung renderer. */
export const DEFAULT_CALL_TIMEOUT_MS = 60000;
export class Cdp {
    ws;
    nextId = 1;
    pending = new Map();
    listeners = new Map();
    closed = false;
    /** Per-call timeout for send(); 0 disables it. Injectable for tests. */
    callTimeoutMs = DEFAULT_CALL_TIMEOUT_MS;
    constructor(ws) {
        this.ws = ws;
        ws.addEventListener('message', (ev) => this.onMessage(String(ev.data)));
        ws.addEventListener('close', () => this.onClose());
        ws.addEventListener('error', () => this.onClose());
    }
    /** Wraps an already-open socket (or a test double with the same shape). */
    static fromWebSocket(ws, opts = {}) {
        const c = new Cdp(ws);
        if (opts.callTimeoutMs !== undefined)
            c.callTimeoutMs = opts.callTimeoutMs;
        return c;
    }
    static connect(wsUrl, timeoutMs = 10000) {
        const WS = globalThis.WebSocket;
        if (!WS) {
            return Promise.reject(new CdpError('The okproof browser driver and verifier need Node 22 or later (global WebSocket is missing; this is Node ' + process.versions.node + '). Everything else in okproof runs on Node 20.'));
        }
        return new Promise((resolve, reject) => {
            const ws = new WS(wsUrl);
            const timer = setTimeout(() => {
                try {
                    ws.close();
                }
                catch { /* ignore */ }
                reject(new CdpError(`Timed out after ${timeoutMs}ms connecting to ${wsUrl}`));
            }, timeoutMs);
            ws.addEventListener('open', () => {
                clearTimeout(timer);
                resolve(new Cdp(ws));
            }, { once: true });
            ws.addEventListener('error', () => {
                clearTimeout(timer);
                reject(new CdpError(`Could not connect to ${wsUrl}`));
            }, { once: true });
        });
    }
    send(method, params = {}, sessionId) {
        if (this.closed)
            return Promise.reject(new CdpError(`${method}: connection closed`));
        const id = this.nextId++;
        return new Promise((res, rej) => {
            const limit = this.callTimeoutMs;
            let timer;
            const resolve = (v) => { if (timer)
                clearTimeout(timer); res(v); };
            const reject = (e) => { if (timer)
                clearTimeout(timer); rej(e); };
            if (limit > 0) {
                timer = setTimeout(() => {
                    this.pending.delete(id);
                    rej(new CdpError(`${method}: no response within ${limit}ms (the browser may be hung)`));
                }, limit);
            }
            this.pending.set(id, { method, resolve, reject });
            const msg = { id, method, params };
            if (sessionId)
                msg.sessionId = sessionId;
            try {
                this.ws.send(JSON.stringify(msg));
            }
            catch (e) {
                this.pending.delete(id);
                reject(new CdpError(`${method}: ${e.message}`));
            }
        });
    }
    on(event, listener) {
        let set = this.listeners.get(event);
        if (!set)
            this.listeners.set(event, (set = new Set()));
        const s = set;
        s.add(listener);
        return () => { s.delete(listener); };
    }
    waitFor(event, sessionId, timeoutMs, match) {
        return new Promise((resolve, reject) => {
            const off = this.on(event, (params, sid) => {
                if (sessionId !== undefined && sid !== sessionId)
                    return;
                if (match && !match(params))
                    return;
                clearTimeout(timer);
                off();
                resolve(params);
            });
            const timer = setTimeout(() => {
                off();
                reject(new CdpError(`Timed out after ${timeoutMs}ms waiting for ${event}`));
            }, timeoutMs);
        });
    }
    close() {
        this.onClose();
        try {
            this.ws.close();
        }
        catch { /* ignore */ }
    }
    onMessage(data) {
        let msg;
        try {
            msg = JSON.parse(data);
        }
        catch {
            return;
        }
        if (typeof msg.id === 'number') {
            const p = this.pending.get(msg.id);
            if (!p)
                return;
            this.pending.delete(msg.id);
            if (msg.error)
                p.reject(new CdpError(`${p.method}: ${msg.error.message ?? JSON.stringify(msg.error)}`));
            else
                p.resolve(msg.result);
            return;
        }
        if (typeof msg.method === 'string') {
            const set = this.listeners.get(msg.method);
            if (!set)
                return;
            for (const l of [...set]) {
                try {
                    l(msg.params, msg.sessionId);
                }
                catch { /* listener errors must not break the pump */ }
            }
        }
    }
    onClose() {
        if (this.closed)
            return;
        this.closed = true;
        for (const [, p] of this.pending)
            p.reject(new CdpError(`${p.method}: connection closed`));
        this.pending.clear();
    }
}
