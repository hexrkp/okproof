import { type ToolDefinition } from './tools.js';
export interface ProtocolOptions {
    write: (line: string) => void | Promise<void>;
    cwd?: string;
    version?: string;
    tools?: ToolDefinition[];
    log?: (message: string) => void;
    /** Let okproof_verify_findings run repro commands when the agent also asks for it. Default false. */
    allowCommands?: boolean;
}
export interface Protocol {
    /** Handle one input line. Resolves once any reply has been written. */
    handleLine(line: string): Promise<void>;
    /** Answer a line that was dropped before it reached handleLine (too long). */
    rejectLine(message: string): Promise<void>;
    /** Answer a line the server had no room to queue: JSON-RPC -32000 "server busy" for its id; nothing for a notification or an unparseable line. */
    rejectBusy(line: string): Promise<void>;
}
export declare function createProtocol(options: ProtocolOptions): Protocol;
