// EARS requirements, as written in `.kiro/specs/<name>/requirements.md`:
//
//   ### Requirement 3
//   **User Story:** As a member, I want ..., so that ...
//   #### Acceptance Criteria
//   1. WHEN a member submits the form THEN the system SHALL save it
//   2. IF the email is invalid THEN the system SHALL show an error
//
// A criterion is a list item or a plain line that starts with WHEN, WHILE, IF, WHERE or THE and contains SHALL
// (any case). Its id comes from the structure: the first criterion under "Requirement 3" is `r3-1`. A heading or
// plain line "Requirement <n>" (a number with a digit in it, an optional colon and title after it) starts a requirement;
// criteria before the first one are `ac-1`, `ac-2`, ... in order.
import { blocks, hasWord, slug, startsWithWord } from './common.js';
const STARTERS = ['WHEN', 'WHILE', 'IF', 'WHERE', 'THE'];
/** The number token of a "Requirement <n>" line (`3`, `3.1`, `2a`), or undefined when the line is not one. */
function requirementNumber(text) {
    if (!startsWithWord(text, 'REQUIREMENT'))
        return undefined;
    let i = 'REQUIREMENT'.length;
    while (text[i] === ' ' || text[i] === '#')
        i++; // "Requirement 3" and "Requirement #3"
    let tok = '';
    while (i < text.length && text[i] !== ' ' && text[i] !== ':' && tok.length < 40)
        tok += text[i++];
    while (tok.endsWith('.') || tok.endsWith(','))
        tok = tok.slice(0, -1);
    for (const ch of tok)
        if (ch >= '0' && ch <= '9')
            return tok;
    return undefined;
}
/** True when "Requirement <n>" is followed directly by a colon. */
function hasColonAfterNumber(text) {
    let i = 'REQUIREMENT'.length;
    while (text[i] === ' ' || text[i] === '#')
        i++;
    while (i < text.length && text[i] !== ' ' && text[i] !== ':')
        i++;
    return text[i] === ':';
}
export function parseEars(text) {
    const out = [];
    let req;
    let n = 0;
    let loose = 0;
    for (const b of blocks(text)) {
        if (b.kind === 'heading' || b.kind === 'para') {
            const r = requirementNumber(b.text.replace(/:$/, ''));
            // A long plain line is a boundary only when the number is followed by a colon ("Requirement 3: title"), the strong
            // signal; without it a long line is more likely prose that happens to begin with the word.
            if (r !== undefined && (b.kind === 'heading' || b.text.length < 200 || hasColonAfterNumber(b.text))) {
                req = slug(r) || undefined;
                n = 0;
                continue;
            }
        }
        if (b.kind === 'heading')
            continue;
        if (!STARTERS.some((w) => startsWithWord(b.text, w)) || !hasWord(b.text, 'SHALL'))
            continue;
        if (req === undefined)
            out.push({ id: `ac-${++loose}`, text: b.text });
        else
            out.push({ id: `r${req}-${++n}`, text: b.text });
    }
    return out;
}
