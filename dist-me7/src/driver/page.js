import { Cdp } from './cdp.js';
import { launchChrome } from './launch.js';
import { buildSnapshot } from './snapshot.js';
export const WAIT_UNTIL_VALUES = ['load', 'domcontentloaded', 'networkidle'];
const IDLE_MS = 500;
const EVENT_NAME = {
    load: 'the load event',
    domcontentloaded: 'DOMContentLoaded',
    networkidle: 'network idle (no requests for 500 ms)',
};
const KEYS = {
    Enter: { key: 'Enter', code: 'Enter', vk: 13, text: '\r' },
    Tab: { key: 'Tab', code: 'Tab', vk: 9 },
    Escape: { key: 'Escape', code: 'Escape', vk: 27 },
    Backspace: { key: 'Backspace', code: 'Backspace', vk: 8 },
    ArrowUp: { key: 'ArrowUp', code: 'ArrowUp', vk: 38 },
    ArrowDown: { key: 'ArrowDown', code: 'ArrowDown', vk: 40 },
    ArrowLeft: { key: 'ArrowLeft', code: 'ArrowLeft', vk: 37 },
    ArrowRight: { key: 'ArrowRight', code: 'ArrowRight', vk: 39 },
};
/** Most entries kept per problem log; later ones are counted, not stored (detector cursors index into the arrays). */
export const MAX_PROBLEM_ENTRIES = 500;
/** Appends `item` unless the log is full. Returns false when it was dropped. */
export function pushCapped(log, item, max = MAX_PROBLEM_ENTRIES) {
    if (log.length >= max)
        return false;
    log.push(item);
    return true;
}
export class Browser {
    cdp;
    chrome;
    waitUntil;
    pages = new Set();
    constructor(cdp, chrome, waitUntil) {
        this.cdp = cdp;
        this.chrome = chrome;
        this.waitUntil = waitUntil;
    }
    static async launch(opts = {}) {
        const chrome = await launchChrome(opts);
        try {
            const cdp = await Cdp.connect(chrome.wsEndpoint, opts.timeoutMs ?? 15000);
            return new Browser(cdp, chrome, opts.waitUntil ?? 'load');
        }
        catch (e) {
            await chrome.kill();
            throw e;
        }
    }
    get process() {
        return this.chrome.process;
    }
    async newPage() {
        const { targetId } = await this.cdp.send('Target.createTarget', { url: 'about:blank' });
        const { sessionId } = await this.cdp.send('Target.attachToTarget', { targetId, flatten: true });
        const page = new Page(this.cdp, targetId, sessionId);
        page.waitUntil = this.waitUntil;
        await page.init();
        this.pages.add(page);
        return page;
    }
    async close() {
        try {
            this.cdp.close();
        }
        catch { /* ignore */ }
        await this.chrome.kill();
    }
}
export class Page {
    cdp;
    targetId;
    sessionId;
    refs = new Map();
    problemLog = { console: [], network: [] };
    droppedProblems = 0;
    addProblem(kind, entry) {
        if (!pushCapped(this.problemLog[kind], entry))
            this.droppedProblems++;
    }
    requestUrls = new Map();
    inflight = new Set();
    lastNetworkAt = Date.now();
    requestLog = [];
    /** What goto and reload wait for when the call does not say. */
    waitUntil = 'load';
    constructor(cdp, targetId, sessionId) {
        this.cdp = cdp;
        this.targetId = targetId;
        this.sessionId = sessionId;
    }
    /** Enables the domains the driver needs and starts collecting problems. */
    async init() {
        const s = this.sessionId;
        this.cdp.on('Runtime.consoleAPICalled', (p, sid) => {
            if (sid !== s || (p.type !== 'error' && p.type !== 'warning'))
                return;
            const text = (p.args ?? []).map((a) => a.value !== undefined ? String(a.value) : a.description ?? a.type).join(' ');
            this.addProblem('console', `${p.type}: ${text}`);
        });
        this.cdp.on('Runtime.exceptionThrown', (p, sid) => {
            if (sid !== s)
                return;
            const d = p.exceptionDetails ?? {};
            this.addProblem('console', `exception: ${d.exception?.description ?? d.text ?? 'unknown'}`);
        });
        this.cdp.on('Log.entryAdded', (p, sid) => {
            if (sid !== s || p.entry?.level !== 'error')
                return;
            this.addProblem('console', `log error: ${p.entry.text}${p.entry.url ? ` (${p.entry.url})` : ''}`);
        });
        this.cdp.on('Network.requestWillBeSent', (p, sid) => {
            if (sid !== s)
                return;
            this.requestUrls.set(p.requestId, p.request?.url);
            this.inflight.add(p.requestId);
            this.lastNetworkAt = Date.now();
            if (this.requestLog.length < 2000) {
                this.requestLog.push({ method: String(p.request?.method ?? 'GET'), url: String(p.request?.url ?? ''), postData: typeof p.request?.postData === 'string' ? p.request.postData : undefined });
            }
        });
        const settled = (p, sid) => {
            if (sid !== s)
                return;
            this.inflight.delete(p.requestId);
            this.lastNetworkAt = Date.now();
        };
        this.cdp.on('Network.loadingFinished', settled);
        this.cdp.on('Network.loadingFailed', settled);
        this.cdp.on('Network.loadingFailed', (p, sid) => {
            if (sid !== s || p.canceled)
                return;
            this.addProblem('network', `${this.requestUrls.get(p.requestId) ?? p.requestId} ${p.errorText}`);
        });
        this.cdp.on('Network.responseReceived', (p, sid) => {
            if (sid !== s || !(p.response?.status >= 400))
                return;
            this.addProblem('network', `${p.response.status} ${p.response.url}`);
        });
        await Promise.all([
            this.cdp.send('Runtime.enable', {}, s),
            this.cdp.send('Log.enable', {}, s),
            this.cdp.send('Network.enable', {}, s),
            this.cdp.send('Page.enable', {}, s),
        ]);
    }
    send(method, params = {}) {
        return this.cdp.send(method, params, this.sessionId);
    }
    /**
     * Lets `rewrite` change the headers of every request this page makes (Fetch domain), per request URL.
     * Return the full header list to send, or undefined to leave the request alone. Used to add credentials
     * to requests for the app's own origin only; Network.setExtraHTTPHeaders would add them to every host.
     */
    async rewriteRequestHeaders(rewrite) {
        this.cdp.on('Fetch.requestPaused', (p, sid) => {
            if (sid !== this.sessionId)
                return;
            const requestId = p.requestId;
            const cont = (params = {}) => {
                this.cdp.send('Fetch.continueRequest', { requestId, ...params }, this.sessionId).catch(() => { });
            };
            // A response-stage pause (not requested) or an error pause is passed through untouched.
            if (p.responseStatusCode !== undefined || p.responseErrorReason !== undefined)
                return cont();
            try {
                const headers = rewrite(String(p.request?.url ?? ''), { ...(p.request?.headers ?? {}) });
                if (!headers)
                    return cont();
                cont({ headers: Object.entries(headers).map(([name, value]) => ({ name, value })) });
            }
            catch {
                cont();
            }
        });
        await this.send('Fetch.enable', { patterns: [{ urlPattern: '*', requestStage: 'Request' }] });
    }
    /** Raw DevTools Protocol command on this page's session, for things the driver has no method for (cookies, headers, ...). */
    command(method, params = {}) {
        return this.send(method, params);
    }
    /**
     * Starts a navigation and waits for the chosen event. A timeout throws an error that says what
     * was being waited for and what to try instead.
     */
    async navigateAndWait(begin, what, opts) {
        const timeoutMs = opts.timeoutMs ?? 30000;
        const waitUntil = opts.waitUntil ?? this.waitUntil;
        const event = waitUntil === 'domcontentloaded' ? 'Page.domContentEventFired' : 'Page.loadEventFired';
        const deadline = Date.now() + timeoutMs;
        const slow = () => new Error(`Page did not finish loading within ${timeoutMs / 1000}s (waited for ${EVENT_NAME[waitUntil]}). The server or a resource is slow; try waitUntil: 'domcontentloaded' or a larger timeoutMs.`);
        // The listener inside waitFor has its own timer; ours is the one that produces the message.
        const fired = this.cdp.waitFor(event, this.sessionId, timeoutMs + 1000);
        fired.catch(() => { });
        let timer;
        const timedOut = new Promise((_, reject) => { timer = setTimeout(() => reject(slow()), timeoutMs); });
        timedOut.catch(() => { });
        try {
            const res = await Promise.race([begin(), timedOut]);
            if (res && res.errorText)
                throw new Error(`${what} failed: ${res.errorText}`);
            await Promise.race([fired, timedOut]);
            if (waitUntil === 'networkidle') {
                for (;;) {
                    if (this.inflight.size === 0 && Date.now() - this.lastNetworkAt >= IDLE_MS)
                        break;
                    if (Date.now() >= deadline)
                        throw slow();
                    await new Promise((r) => setTimeout(r, 50));
                }
            }
        }
        finally {
            clearTimeout(timer);
        }
        this.refs = new Map();
    }
    async goto(url, opts = {}) {
        await this.send('Page.enable');
        await this.navigateAndWait(() => this.send('Page.navigate', { url }), `Navigation to ${url}`, opts);
    }
    async reload(opts = {}) {
        await this.navigateAndWait(() => this.send('Page.reload'), 'Reload', opts);
    }
    /** Goes back one history entry. Returns false when there is nothing to go back to. */
    async back() {
        const h = await this.send('Page.getNavigationHistory');
        const prev = h.entries[h.currentIndex - 1];
        if (!prev)
            return false;
        // A page restored from the back/forward cache fires no load event, so do not insist on one.
        const loaded = this.cdp.waitFor('Page.loadEventFired', this.sessionId, 3000);
        loaded.catch(() => { });
        await this.send('Page.navigateToHistoryEntry', { entryId: prev.id });
        await loaded.catch(() => undefined);
        this.refs = new Map();
        return true;
    }
    /** Goes forward one history entry. Returns false when there is nothing to go forward to. */
    async forward() {
        const h = await this.send('Page.getNavigationHistory');
        const next = h.entries[h.currentIndex + 1];
        if (!next)
            return false;
        const loaded = this.cdp.waitFor('Page.loadEventFired', this.sessionId, 3000);
        loaded.catch(() => { });
        await this.send('Page.navigateToHistoryEntry', { entryId: next.id });
        await loaded.catch(() => undefined);
        this.refs = new Map();
        return true;
    }
    async setViewport(width, height) {
        await this.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
    }
    async setOffline(offline) {
        await this.send('Network.emulateNetworkConditions', { offline, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    }
    async snapshot() {
        await this.send('Accessibility.enable');
        const { nodes } = await this.send('Accessibility.getFullAXTree');
        const snap = buildSnapshot(nodes);
        this.refs = snap.refs;
        return snap;
    }
    backendId(ref) {
        const id = this.refs.get(ref);
        if (id === undefined)
            throw new Error(`Unknown ref ${ref}; take a new snapshot`);
        return id;
    }
    async click(ref) {
        await this.clickTimes(ref, 1);
    }
    /** Two clicks in the same tick, as a fast double click (no waiting between them). */
    async doubleClick(ref) {
        await this.clickTimes(ref, 2);
    }
    /** Requests the page has made so far (method, url, post body when small). */
    requests() {
        return this.requestLog.map((r) => ({ ...r }));
    }
    async clickTimes(ref, times) {
        const backendNodeId = this.backendId(ref);
        await this.send('DOM.scrollIntoViewIfNeeded', { backendNodeId }).catch(() => { });
        let x, y;
        try {
            const { quads } = await this.send('DOM.getContentQuads', { backendNodeId });
            const q = quads.find((c) => c.length >= 8);
            if (!q)
                throw new Error('no quads');
            x = (q[0] + q[2] + q[4] + q[6]) / 4;
            y = (q[1] + q[3] + q[5] + q[7]) / 4;
        }
        catch {
            throw new Error(`Cannot click ${ref}: element has no visible box`);
        }
        await this.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
        for (let n = 1; n <= times; n++) {
            const base = { x, y, button: 'left', clickCount: n };
            await this.send('Input.dispatchMouseEvent', { ...base, type: 'mousePressed' });
            await this.send('Input.dispatchMouseEvent', { ...base, type: 'mouseReleased' });
        }
    }
    async type(ref, text) {
        await this.send('DOM.focus', { backendNodeId: this.backendId(ref) });
        await this.send('Input.insertText', { text });
    }
    async press(key) {
        const k = KEYS[key];
        if (!k)
            throw new Error(`Unsupported key "${key}". Supported: ${Object.keys(KEYS).join(', ')}`);
        const base = { key: k.key, code: k.code, windowsVirtualKeyCode: k.vk, nativeVirtualKeyCode: k.vk };
        await this.send('Input.dispatchKeyEvent', k.text ? { ...base, type: 'keyDown', text: k.text } : { ...base, type: 'rawKeyDown' });
        await this.send('Input.dispatchKeyEvent', { ...base, type: 'keyUp' });
    }
    async evaluate(expression) {
        const r = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
        if (r.exceptionDetails) {
            const d = r.exceptionDetails;
            throw new Error(`evaluate failed: ${d.exception?.description ?? d.text}`);
        }
        return r.result?.value;
    }
    async screenshot() {
        const { data } = await this.send('Page.captureScreenshot', { format: 'png' });
        return Buffer.from(data, 'base64');
    }
    url() {
        return this.evaluate('location.href');
    }
    title() {
        return this.evaluate('document.title');
    }
    /** How many problem entries were ignored because a log was full. */
    problemsDropped() {
        return this.droppedProblems;
    }
    problems() {
        return { console: [...this.problemLog.console], network: [...this.problemLog.network] };
    }
    async close() {
        await this.cdp.send('Target.closeTarget', { targetId: this.targetId }).catch(() => { });
    }
}
