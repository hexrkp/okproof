/** Everything except variables whose upper-cased name contains a secret word or starts with a credential prefix. */
export declare function scrubEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv;
