// Small argument helpers shared by the commands that take repeated flags
// (--results, --dir). Nothing here builds a regular expression from input.
/** Removes every `--name value` / `--name=value` from `list`. Returns the values (in order) and the rest. Throws when a value is missing. */
export function takeValues(list, name) {
    const flag = `--${name}`;
    const values = [];
    const rest = [];
    for (let i = 0; i < list.length; i++) {
        const a = list[i];
        if (a === flag) {
            const v = list[i + 1];
            if (v === undefined || v.startsWith('--'))
                throw new Error(`${flag} needs a value.`);
            values.push(v);
            i++;
        }
        else if (a.startsWith(`${flag}=`)) {
            const v = a.slice(flag.length + 1);
            if (v === '')
                throw new Error(`${flag} needs a value.`);
            values.push(v);
        }
        else
            rest.push(a);
    }
    return { values, rest };
}
/** Removes a bare switch. */
export function takeSwitch(list, name) {
    const flag = `--${name}`;
    return { on: list.includes(flag), rest: list.filter((a) => a !== flag) };
}
/** `--dir` values (each may hold several folders, one per line), or the positional folder, or the default. Distinct, in order. */
export function proofDirs(dirFlags, positional, fallback = '.okproof') {
    const out = [];
    const add = (d) => {
        const t = d.trim();
        if (t !== '' && !out.includes(t))
            out.push(t);
    };
    for (const v of dirFlags)
        for (const line of v.split(/\r?\n/))
            add(line);
    if (positional !== undefined)
        add(positional);
    if (out.length === 0)
        out.push(fallback);
    return out;
}
