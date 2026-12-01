import { type ChildProcess } from 'node:child_process';
export interface LaunchOptions {
    executablePath?: string;
    headless?: boolean;
    timeoutMs?: number;
    args?: string[];
}
export interface LaunchedChrome {
    wsEndpoint: string;
    process: ChildProcess;
    kill(): Promise<void>;
}
/** Returns the path to a Chrome/Chromium/Edge binary, or undefined. OKPROOF_CHROME wins. */
export declare function findChrome(): string | undefined;
export declare function launchChrome(opts?: LaunchOptions): Promise<LaunchedChrome>;
