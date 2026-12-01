// Wires the protocol to a pair of streams (stdin/stdout for `okproof mcp`).
// stdout carries protocol messages only; everything else goes to stderr.
import { readFileSync } from 'node:fs';
import { createProtocol } from './protocol.js';
function packageVersion() {
    try {
        const pkg = JSON.parse(readFileSync(new URL('../../../package.json', import.meta.url), 'utf8'));
        return pkg.version ?? '0.0.0';
    }
    catch {
        return '0.0.0';
    }
}
/** Longest input line accepted (characters). A longer one is dropped with an error instead of being buffered. */
export const MAX_LINE_CHARS = 1024 * 1024;
/** Most requests waiting to run at once. Past this a request is answered "server busy" instead of being queued. */
export const MAX_PENDING = 64;
/** Runs tasks one at a time, at most `max` waiting or running; `submit` returns false (and runs nothing) when full. */
export function createQueue(max, log) {
    let chain = Promise.resolve();
    let pending = 0;
    return {
        submit(task) {
            if (pending >= max)
                return false;
            pending++;
            chain = chain
                .then(task)
                .catch((e) => log(`unhandled: ${e.message}`))
                .then(() => {
                pending--;
            });
            return true;
        },
        idle: () => chain,
        depth: () => pending,
    };
}
/** Serve MCP until `input` ends. Resolves after every reply is flushed. */
export function startMcpServer(input, output, options = {}) {
    const log = options.log ?? ((m) => process.stderr.write(`okproof mcp: ${m}\n`));
    const protocol = createProtocol({
        cwd: options.cwd,
        allowCommands: options.allowCommands,
        version: packageVersion(),
        log,
        write: (line) => new Promise((resolve) => output.write(line + '\n', () => resolve())),
    });
    // Lines are split here, not by readline, so one endless line cannot grow a buffer without limit.
    const queue = createQueue(MAX_PENDING, log);
    const then = (f) => {
        queue.submit(f);
    };
    let busy = Promise.resolve();
    const handle = (line) => {
        if (!queue.submit(() => protocol.handleLine(line)))
            busy = busy.then(() => protocol.rejectBusy(line)).catch((e) => log(`unhandled: ${e.message}`));
    };
    const tooLong = () => then(() => protocol.rejectLine(`Input line is longer than ${MAX_LINE_CHARS} characters and was dropped.`));
    let buf = '';
    let dropping = false;
    input.setEncoding('utf8');
    input.on('data', (chunk) => {
        let start = 0;
        for (;;) {
            const nl = chunk.indexOf('\n', start);
            if (nl === -1) {
                if (!dropping) {
                    buf += chunk.slice(start);
                    if (buf.length > MAX_LINE_CHARS) {
                        dropping = true;
                        buf = '';
                        tooLong();
                    }
                }
                return;
            }
            if (dropping)
                dropping = false;
            else {
                const line = buf + chunk.slice(start, nl);
                buf = '';
                if (line.length > MAX_LINE_CHARS)
                    tooLong();
                else
                    handle(line);
            }
            start = nl + 1;
        }
    });
    return new Promise((resolve) => {
        input.on('end', () => {
            if (!dropping && buf !== '') {
                const line = buf;
                handle(line);
            }
            void Promise.all([queue.idle(), busy]).then(() => resolve());
        });
    });
}
