export declare class CdpError extends Error {
    constructor(message: string);
}
/** Rejects with a CdpError if `promise` has not settled within `ms`. The timer is cleared as soon as the promise settles. */
export declare function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T>;
/** Default time a single protocol call may take before it is treated as a hung renderer. */
export declare const DEFAULT_CALL_TIMEOUT_MS = 60000;
type Listener = (params: any, sessionId?: string) => void;
export declare class Cdp {
    private readonly ws;
    private nextId;
    private readonly pending;
    private readonly listeners;
    private closed;
    /** Per-call timeout for send(); 0 disables it. Injectable for tests. */
    callTimeoutMs: number;
    private constructor();
    /** Wraps an already-open socket (or a test double with the same shape). */
    static fromWebSocket(ws: WebSocket, opts?: {
        callTimeoutMs?: number;
    }): Cdp;
    static connect(wsUrl: string, timeoutMs?: number): Promise<Cdp>;
    send<T = any>(method: string, params?: Record<string, unknown>, sessionId?: string): Promise<T>;
    on(event: string, listener: Listener): () => void;
    waitFor<T = any>(event: string, sessionId: string | undefined, timeoutMs: number, match?: (params: any) => boolean): Promise<T>;
    close(): void;
    private onMessage;
    private onClose;
}
export {};
