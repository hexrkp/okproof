export declare const FINDINGS_SCHEMA: {
    type: string;
    properties: {
        findings: {
            description: string;
        };
        base: {
            type: string;
            description: string;
        };
        blocking_severity: {
            type: string;
            description: string;
        };
        allow_commands: {
            type: string;
            description: string;
        };
    };
    required: string[];
    additionalProperties: boolean;
};
/** Runs the checks and returns the report. `resolvePath` maps a findings path to a safe absolute path (throws when outside the working directory). */
export declare function runFindingsTool(args: Record<string, unknown>, cwd: string, resolvePath: (p: string) => string, serverAllowsCommands?: boolean): Promise<string>;
