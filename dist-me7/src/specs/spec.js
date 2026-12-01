// The plain SPEC.md convention. Headings group requirements by area; a requirement is a list item (bullet, numbered or
// checkbox) that contains MUST or SHALL as a word, in any case:
//
//   ## Login
//   - [LOGIN-1] A member MUST be able to sign in with an email and a password.
//   - [LOGIN-2]: The system SHALL lock an account after five failed attempts.
//   - Passwords must never be written to a log.
//
// An id in square brackets at the start of the item (an optional colon after it) is the stable id, lower-cased
// (`login-1`). Without one the id is a slug of the text, cut at 48 characters; give an item a bracketed id when its
// wording may change, because the slug follows the wording. Plain lines and prose outside list items are never requirements.
import { blocks, hasWord, idFrom, slug, withLetter } from './common.js';
/** `[ID] text`, `[ID]: text`; a task-list box (`[ ]`, `[x]`) in front is dropped first. */
function split(text) {
    let t = text;
    if (t.length >= 4 && t[0] === '[' && t[2] === ']' && (t[1] === ' ' || t[1] === 'x' || t[1] === 'X') && t[3] === ' ')
        t = t.slice(4).trim();
    if (t[0] !== '[')
        return { text: t };
    const close = t.indexOf(']');
    if (close < 2 || close > 60)
        return { text: t };
    const id = idFrom(t.slice(1, close), 'req');
    if (id === undefined)
        return { text: t };
    let rest = t.slice(close + 1);
    if (rest.startsWith(':'))
        rest = rest.slice(1);
    return { id, text: rest.trim() };
}
export function parseSpec(text) {
    const out = [];
    for (const b of blocks(text)) {
        if (b.kind !== 'item' || !(hasWord(b.text, 'MUST') || hasWord(b.text, 'SHALL')))
            continue;
        const { id, text: body } = split(b.text);
        if (body === '')
            continue;
        out.push({ id: id ?? withLetter(slug(body), 'req'), text: body });
    }
    return out;
}
