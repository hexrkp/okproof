// A tiny argument parser for the newer subcommands: declared valued flags and switches, no guessing.
export interface ParsedArgs {
  positional: string[];
  values: Map<string, string>;
  switches: Set<string>;
}

/** `valued` flags take one value (--flag v or --flag=v); `bool` flags take none. Anything else starting with "--" throws. */
export function parseArgs(list: string[], spec: { valued: string[]; bool: string[] }): ParsedArgs {
  const out: ParsedArgs = { positional: [], values: new Map(), switches: new Set() };
  for (let i = 0; i < list.length; i++) {
    const a = list[i]!;
    if (!a.startsWith('--')) { out.positional.push(a); continue; }
    const eq = a.indexOf('=');
    const name = eq === -1 ? a.slice(2) : a.slice(2, eq);
    if (spec.bool.includes(name)) { out.switches.add(name); continue; }
    if (!spec.valued.includes(name)) throw new Error(`Unknown option ${a}.`);
    const v = eq === -1 ? list[++i] : a.slice(eq + 1);
    if (v === undefined || (eq === -1 && v.startsWith('--'))) throw new Error(`--${name} needs a value.`);
    out.values.set(name, v);
  }
  return out;
}
