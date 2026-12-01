import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
function candidates() {
    const env = process.env;
    if (process.platform === 'win32') {
        const roots = [env.PROGRAMFILES, env['PROGRAMFILES(X86)'], env.LOCALAPPDATA].filter((x) => !!x);
        const rel = [
            'Google/Chrome/Application/chrome.exe',
            'Chromium/Application/chrome.exe',
            'Microsoft/Edge/Application/msedge.exe',
        ];
        return roots.flatMap((r) => rel.map((p) => join(r, p)));
    }
    if (process.platform === 'darwin') {
        return [
            '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
            '/Applications/Chromium.app/Contents/MacOS/Chromium',
            '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
        ];
    }
    return [
        '/usr/bin/google-chrome',
        '/usr/bin/google-chrome-stable',
        '/usr/bin/chromium',
        '/usr/bin/chromium-browser',
        '/snap/bin/chromium',
        '/usr/bin/microsoft-edge',
        '/usr/bin/microsoft-edge-stable',
    ];
}
/** Returns the path to a Chrome/Chromium/Edge binary, or undefined. OKPROOF_CHROME wins. */
export function findChrome() {
    const fromEnv = process.env.OKPROOF_CHROME;
    if (fromEnv && existsSync(fromEnv))
        return fromEnv;
    return candidates().find((p) => existsSync(p));
}
/**
 * Starts Chrome, retrying once when it fails to come up. CI runners and containers
 * occasionally start Chrome slowly or not at all on the first try, and a verdict
 * should not depend on that.
 */
let warnedNoSandbox = false;
export async function launchChrome(opts = {}) {
    if (!warnedNoSandbox && process.platform === 'linux' && process.getuid?.() === 0) {
        warnedNoSandbox = true;
        process.stderr.write('okproof: running as root on Linux, so Chrome starts with --no-sandbox. Page scripts then run without the browser sandbox: point okproof only at apps you trust, or run it as a non-root user.\n');
    }
    try {
        return await launchChromeOnce(opts);
    }
    catch (first) {
        if (/No Chrome, Chromium or Edge found/.test(String(first.message)))
            throw first;
        return launchChromeOnce(opts);
    }
}
async function launchChromeOnce(opts = {}) {
    const executablePath = opts.executablePath ?? findChrome();
    if (!executablePath) {
        throw new Error('No Chrome, Chromium or Edge found. Install one, or set OKPROOF_CHROME to its path.');
    }
    const timeoutMs = opts.timeoutMs ?? 30000;
    const profile = mkdtempSync(join(tmpdir(), 'okproof-chrome-'));
    const args = [
        `--user-data-dir=${profile}`,
        '--remote-debugging-port=0',
        ...((opts.headless ?? true) ? ['--headless=new'] : []),
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-extensions',
        '--disable-sync',
        '--mute-audio',
        // Small /dev/shm and no GPU are common in CI containers; these avoid crashes and hangs.
        '--disable-dev-shm-usage',
        '--disable-gpu',
        '--disable-background-networking',
        '--disable-component-update',
        ...(process.platform === 'linux' && process.getuid?.() === 0 ? ['--no-sandbox'] : []),
        ...(opts.args ?? []),
        'about:blank',
    ];
    const child = spawn(executablePath, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let exited = false;
    let killing;
    child.once('exit', () => { exited = true; });
    // A binary that cannot be spawned never emits 'exit'; treat it as gone so kill() does not wait forever.
    child.once('error', () => { exited = true; });
    const cleanup = () => {
        for (let i = 0; i < 5; i++) {
            try {
                rmSync(profile, { recursive: true, force: true });
                return;
            }
            catch { /* Windows may still hold locks */ }
        }
    };
    const kill = () => {
        killing ??= new Promise((resolve) => {
            const finish = () => { setTimeout(() => { cleanup(); resolve(); }, exited ? 0 : 200); };
            if (exited) {
                finish();
                return;
            }
            child.once('exit', () => { exited = true; finish(); });
            child.kill();
            setTimeout(() => { if (!exited)
                child.kill('SIGKILL'); }, 3000).unref();
        });
        return killing;
    };
    try {
        const wsEndpoint = await new Promise((resolve, reject) => {
            let buf = '';
            const timer = setTimeout(() => {
                reject(new Error(`Chrome did not report a DevTools endpoint within ${timeoutMs}ms.${buf ? ` Output: ${buf.trim().slice(-500)}` : ''}`));
            }, timeoutMs);
            child.stderr.on('data', (d) => {
                buf += d.toString();
                const m = /DevTools listening on (ws:\/\/\S+)/.exec(buf);
                if (m) {
                    clearTimeout(timer);
                    resolve(m[1]);
                }
            });
            child.once('error', (e) => { clearTimeout(timer); reject(new Error(`Could not start ${executablePath}: ${e.message}`)); });
            child.once('exit', (code, signal) => {
                clearTimeout(timer);
                reject(new Error(`Chrome exited early (${signal ?? `code ${code}`}).${buf ? ` Output: ${buf.trim().slice(-500)}` : ''}`));
            });
        });
        // Keep draining stderr so the pipe never fills.
        child.stderr.removeAllListeners('data');
        child.stderr.resume();
        return { wsEndpoint, process: child, kill };
    }
    catch (e) {
        await kill();
        throw e;
    }
}
