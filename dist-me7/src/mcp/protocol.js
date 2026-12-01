// Newline-delimited JSON-RPC 2.0 for MCP, independent of any transport:
// feed it lines, it calls `write` with reply lines (no trailing newline).
import { runTool, tools as defaultTools } from './tools.js';
const SUPPORTED = ['2025-06-18', '2025-03-26', '2024-11-05'];
const LATEST = '2025-06-18';
export function createProtocol(options) {
    const tools = options.tools ?? defaultTools;
    const cwd = options.cwd ?? process.cwd();
    const version = options.version ?? '0.0.0';
    const log = options.log ?? (() => { });
    const state = { adds: 0 };
    const send = async (msg) => {
        await options.write(JSON.stringify(msg));
    };
    const reply = (id, result) => send({ jsonrpc: '2.0', id, result });
    const fail = (id, code, message) => send({ jsonrpc: '2.0', id, error: { code, message } });
    async function handleRequest(id, method, params) {
        const p = params && typeof params === 'object' && !Array.isArray(params) ? params : undefined;
        switch (method) {
            case 'initialize': {
                const asked = p?.protocolVersion;
                return reply(id, {
                    protocolVersion: typeof asked === 'string' && SUPPORTED.includes(asked) ? asked : LATEST,
                    capabilities: { tools: {} },
                    serverInfo: { name: 'okproof', version },
                });
            }
            case 'ping':
                return reply(id, {});
            case 'tools/list':
                return reply(id, { tools: tools.map((t) => ({ name: t.name, description: t.description, inputSchema: t.inputSchema })) });
            case 'tools/call': {
                if (!p || typeof p.name !== 'string')
                    return fail(id, -32602, 'tools/call needs params.name (string).');
                const tool = tools.find((t) => t.name === p.name);
                if (!tool)
                    return fail(id, -32602, `Unknown tool "${p.name}". Available: ${tools.map((t) => t.name).join(', ')}.`);
                const args = p.arguments ?? {};
                if (typeof args !== 'object' || args === null || Array.isArray(args)) {
                    return fail(id, -32602, 'params.arguments must be an object.');
                }
                return reply(id, await runTool(tool, args, { cwd, state, allowCommands: options.allowCommands === true }));
            }
            default:
                return fail(id, -32601, `Method not found: ${method}`);
        }
    }
    return {
        rejectLine: (message) => fail(null, -32600, `Invalid Request: ${message}`),
        async rejectBusy(line) {
            let id;
            try {
                id = JSON.parse(line)?.id;
            }
            catch {
                return;
            }
            if (typeof id === 'string' || typeof id === 'number')
                await fail(id, -32000, 'server busy');
        },
        async handleLine(line) {
            const text = line.trim();
            if (text === '')
                return;
            let msg;
            try {
                msg = JSON.parse(text);
            }
            catch {
                return fail(null, -32700, 'Parse error: each line must be one JSON object.');
            }
            if (typeof msg !== 'object' || msg === null || Array.isArray(msg)) {
                return fail(null, -32600, 'Invalid Request: expected a single JSON-RPC object (batches are not supported).');
            }
            const m = msg;
            const hasId = 'id' in m && m.id !== undefined;
            if (typeof m.method !== 'string') {
                if ('result' in m || 'error' in m)
                    return; // a response to something we never sent
                if (hasId)
                    return fail(m.id, -32600, 'Invalid Request: "method" must be a string.');
                return;
            }
            if (!hasId) {
                log(`notification ${m.method}`);
                return; // notifications never get a reply, known or not
            }
            const id = m.id;
            if (typeof id !== 'string' && typeof id !== 'number')
                return fail(null, -32600, 'Invalid Request: "id" must be a string or number.');
            try {
                await handleRequest(id, m.method, m.params);
            }
            catch (e) {
                log(`internal error: ${e.stack ?? e}`);
                await fail(id, -32603, `Internal error: ${e.message}`);
            }
        },
    };
}
