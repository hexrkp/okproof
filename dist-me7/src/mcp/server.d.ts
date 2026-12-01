import type { Readable, Writable } from 'node:stream';
/** Longest input line accepted (characters). A longer one is dropped with an error instead of being buffered. */
export declare const MAX_LINE_CHARS: number;
/** Most requests waiting to run at once. Past this a request is answered "server busy" instead of being queued. */
export declare const MAX_PENDING = 64;
/** Runs tasks one at a time, at most `max` waiting or running; `submit` returns false (and runs nothing) when full. */
export declare function createQueue(max: number, log: (message: string) => void): {
    submit(task: () => Promise<void>): boolean;
    idle(): Promise<void>;
    depth(): number;
};
export interface McpServerOptions {
    cwd?: string;
    log?: (message: string) => void;
    /** Operator opt-in for repro commands in okproof_verify_findings (CLI: `okproof mcp --allow-commands`). */
    allowCommands?: boolean;
}
/** Serve MCP until `input` ends. Resolves after every reply is flushed. */
export declare function startMcpServer(input: Readable, output: Writable, options?: McpServerOptions): Promise<void>;
