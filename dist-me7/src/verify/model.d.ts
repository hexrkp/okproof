export interface ToolCall {
    id: string;
    name: string;
    input: Record<string, unknown>;
}
export interface ToolResultPart {
    id: string;
    text: string;
    isError?: boolean;
    /** Base64 PNG, sent only when the agent asked for a screenshot. */
    imageBase64?: string;
}
export type Msg = {
    role: 'user';
    text: string;
}
/** `raw` is the provider's own assistant content, replayed verbatim (thinking blocks need it). */
 | {
    role: 'assistant';
    text?: string;
    toolCalls: ToolCall[];
    raw?: unknown;
} | {
    role: 'tool';
    results: ToolResultPart[];
};
export interface ToolDef {
    name: string;
    description: string;
    /** JSON Schema, type "object", additionalProperties false. */
    inputSchema: Record<string, unknown>;
}
export interface ModelRequest {
    system: string;
    messages: Msg[];
    tools: ToolDef[];
}
export type StopReason = 'tool_use' | 'end' | 'refusal' | 'max_tokens';
export interface ModelResponse {
    toolCalls: ToolCall[];
    text?: string;
    stop: StopReason;
    usage?: {
        input: number;
        output: number;
    };
    raw?: unknown;
}
export interface ModelClient {
    next(req: ModelRequest): Promise<ModelResponse>;
}
export interface ScriptedResponse {
    toolCalls?: {
        name: string;
        input: Record<string, unknown>;
    }[];
    text?: string;
    stop?: StopReason;
    usage?: {
        input: number;
        output: number;
    };
}
export type ScriptedStep = ScriptedResponse | ((req: ModelRequest) => ScriptedResponse);
/** Returns queued responses in order. For tests: never touches a network. */
export declare class ScriptedModel implements ModelClient {
    private readonly steps;
    readonly requests: ModelRequest[];
    private index;
    private callId;
    constructor(steps: ScriptedStep[]);
    next(req: ModelRequest): Promise<ModelResponse>;
}
export declare const DEFAULT_MODEL = "claude-opus-5-5";
export type Effort = 'low' | 'medium' | 'high' | 'xhigh' | 'max';
/** The slice of the SDK client the adapter uses, typed structurally so no install is needed to build. */
export interface AnthropicLike {
    messages: {
        create(params: Record<string, unknown>): Promise<AnthropicMessage>;
    };
}
interface AnthropicMessage {
    content: {
        type: string;
        text?: string;
        id?: string;
        name?: string;
        input?: unknown;
    }[];
    stop_reason: string | null;
    usage?: {
        input_tokens?: number;
        output_tokens?: number;
    };
}
export interface AnthropicModelOptions {
    /** Required unless OKPROOF_ANTHROPIC_API_KEY is set. ANTHROPIC_API_KEY is never read. */
    apiKey?: string;
    model?: string;
    effort?: Effort;
    maxTokens?: number;
    /** Inject a client (tests). When given, the SDK is not loaded. */
    client?: AnthropicLike;
}
export declare const MISSING_KEY_MESSAGE = "Set OKPROOF_ANTHROPIC_API_KEY (or pass apiKey) to use the Anthropic model. okproof never falls back to ANTHROPIC_API_KEY, auth tokens or CLI profiles, so you choose which account pays.";
export declare const MISSING_SDK_MESSAGE = "Install @anthropic-ai/sdk to use the Anthropic model: npm i @anthropic-ai/sdk";
/**
 * Adapter for the Anthropic Messages API. UNTESTED against the live API.
 *
 * The key must be explicit (option or OKPROOF_ANTHROPIC_API_KEY). It deliberately
 * does not read ANTHROPIC_API_KEY, ANTHROPIC_AUTH_TOKEN or any CLI auth profile:
 * a QA agent can spend a lot, and the user must pick which account pays.
 */
export declare class AnthropicModel implements ModelClient {
    private readonly apiKey;
    private readonly model;
    private readonly effort;
    private readonly maxTokens;
    private client;
    constructor(opts?: AnthropicModelOptions);
    private load;
    next(req: ModelRequest): Promise<ModelResponse>;
    /** Exposed for tests: the exact request body sent to the API. */
    buildRequest(req: ModelRequest): Record<string, unknown>;
}
export declare function parseAnthropicResponse(res: AnthropicMessage): ModelResponse;
export {};
