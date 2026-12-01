// OpenSpec delta specs (`openspec/changes/<name>/specs/<area>/spec.md`), and the base specs they change:
//
//   ## ADDED Requirements
//   ### Requirement: Session expiry
//   The system SHALL expire idle sessions.
//   #### Scenario: Idle session
//   - **WHEN** a session is idle for 30 minutes
//   - **THEN** the session is closed
//
// One criterion per `#### Scenario: <name>`. The id is the requirement name and the scenario name, slugged
// (`session-expiry-idle-session`); the text is the scenario name followed by its WHEN / THEN / AND / GIVEN bullets.
// Scenarios under a `## REMOVED Requirements` or `## RENAMED Requirements` heading are not criteria.
import { blocks, slug, startsWithWord, withLetter } from './common.js';
const STEPS = ['GIVEN', 'WHEN', 'THEN', 'AND', 'BUT'];
/** The name after "Requirement:" / "Scenario:" in a heading, or undefined when the heading is not of that kind. */
function named(text, kind) {
    if (!startsWithWord(text, kind))
        return undefined;
    const rest = text.slice(kind.length).trimStart();
    return rest.startsWith(':') ? rest.slice(1).trim() : undefined;
}
export function parseOpenSpec(text) {
    const out = [];
    let skip = false; // inside a REMOVED / RENAMED section
    let req = '';
    let current;
    const flush = () => {
        if (!current)
            return;
        out.push({ id: current.id, text: current.steps.length > 0 ? `${current.name}: ${current.steps.join(' ')}` : current.name });
        current = undefined;
    };
    for (const b of blocks(text)) {
        if (b.kind === 'heading') {
            flush();
            if (b.level <= 2) {
                skip = startsWithWord(b.text, 'REMOVED') || startsWithWord(b.text, 'RENAMED');
                req = '';
            }
            const r = named(b.text, 'Requirement');
            if (r !== undefined)
                req = slug(r);
            const sc = named(b.text, 'Scenario');
            if (sc !== undefined && sc !== '' && !skip) {
                const id = withLetter([req, slug(sc)].filter((p) => p !== '').join('-'), 'sc');
                current = { id, name: sc, steps: [] };
            }
            continue;
        }
        if (current && b.kind === 'item' && STEPS.some((w) => startsWithWord(b.text, w)))
            current.steps.push(b.text);
    }
    flush();
    return out;
}
