// Shape checks for a repro file read from disk. A repro file is data anyone with commit access can edit, so it is
// validated against the closed action vocabulary before anything replays it: an unknown action type would fall
// through execute(), and a missing array would throw a TypeError deep inside the replay. Plain value checks only:
// no RegExp is built from input and nothing repeats an open-ended pattern over the file's text.
import { VIEWPORT_MAX, VIEWPORT_MIN, viewportInRange } from './safety.js';
export const MAX_REPRO_ACTIONS = 500;
export const MAX_REPRO_ENTRIES = 500;
const MAX_STRING = 20000;
const MAX_NAMES = 100;
const ACTION_TYPES = ['goto', 'click', 'type', 'dblclick', 'press', 'setViewport', 'reload', 'back', 'forward', 'offline', 'assertText', 'assertUrl', 'assertNoProblems', 'assertCheck'];
const CHECK_KINDS = ['fitsViewport', 'tabReachable', 'focusVisible', 'escaped', 'notBlank', 'backRestored', 'singleSubmit', 'noFieldValue'];
const VARIANT_RESULTS = ['fails', 'passes', 'not-comparable', 'error'];
const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);
const isString = (v) => typeof v === 'string' && v.length <= MAX_STRING;
const isCount = (v) => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < 1_000_000;
function fail(file, where, problem) {
    throw new Error(`${file}: ${where} ${problem}. A repro file must be one that okproof verify wrote; delete it or rerun okproof verify.`);
}
function checkSpec(c, file, where) {
    if (!isObject(c) || typeof c.kind !== 'string' || !CHECK_KINDS.includes(c.kind))
        fail(file, where, 'has a check with an unknown kind');
    switch (c.kind) {
        case 'fitsViewport':
            if (!Array.isArray(c.names) || c.names.length > MAX_NAMES || !c.names.every(isString))
                fail(file, where, 'needs check.names to be a list of strings');
            break;
        case 'backRestored':
            if (!isString(c.path) || (c.heading !== undefined && !isString(c.heading)))
                fail(file, where, 'needs check.path (and an optional check.heading) to be strings');
            break;
        case 'singleSubmit':
            if (!isString(c.marker))
                fail(file, where, 'needs check.marker to be a string');
            break;
        case 'noFieldValue':
            if (!isString(c.text))
                fail(file, where, 'needs check.text to be a string');
            break;
        default:
            break;
    }
}
function checkAction(a, file, i) {
    const where = `actions[${i}]`;
    if (!isObject(a))
        fail(file, where, 'is not an object');
    const type = a.type;
    if (typeof type !== 'string' || !ACTION_TYPES.includes(type))
        fail(file, where, `has an unknown type ${JSON.stringify(typeof type === 'string' ? type.slice(0, 40) : typeof type)}`);
    if (a.actor !== undefined && (typeof a.actor !== 'string' || a.actor.length === 0 || a.actor.length > 32))
        fail(file, where, 'has an invalid actor tag');
    const str = (k) => {
        if (!isString(a[k]))
            fail(file, where, `needs ${k} to be a string`);
    };
    const target = () => {
        if (a.ref !== undefined && !isString(a.ref))
            fail(file, where, 'needs ref to be a string');
        str('role');
        str('name');
        if (!isCount(a.nth))
            fail(file, where, 'needs nth to be a whole number');
    };
    switch (type) {
        case 'goto':
            str('url');
            break;
        case 'click':
        case 'dblclick':
            target();
            break;
        case 'type':
            target();
            str('text');
            break;
        case 'press':
            str('key');
            break;
        case 'setViewport':
            if (!viewportInRange(a.width, a.height))
                fail(file, where, `needs width and height as numbers from ${VIEWPORT_MIN} to ${VIEWPORT_MAX}`);
            break;
        case 'offline':
            if (typeof a.on !== 'boolean')
                fail(file, where, 'needs on to be true or false');
            break;
        case 'assertText':
            str('text');
            if (typeof a.present !== 'boolean')
                fail(file, where, 'needs present to be true or false');
            break;
        case 'assertUrl':
            str('includes');
            break;
        case 'assertCheck':
            checkSpec(a.check, file, where);
            break;
        default: break; // reload, back, forward, assertNoProblems carry no fields
    }
}
/**
 * Validates a parsed repro file and returns it typed. Throws an Error that names `file` and the first problem,
 * never repeating long input back. Actions must be in the closed vocabulary, at most MAX_REPRO_ACTIONS of them.
 */
export function validateRepro(value, file = 'repro file') {
    if (!isObject(value))
        fail(file, 'the top level', 'is not a JSON object');
    if (value.version !== undefined && value.version !== 1)
        fail(file, 'version', 'is not 1');
    if (!isString(value.criterionId))
        fail(file, 'criterionId', 'is not a string');
    if (!isString(value.baseUrl))
        fail(file, 'baseUrl', 'is not a string');
    if (value.checkLinks !== undefined && typeof value.checkLinks !== 'boolean')
        fail(file, 'checkLinks', 'is not true or false');
    if (!Array.isArray(value.actions))
        fail(file, 'actions', 'is missing or not a list');
    if (value.actions.length > MAX_REPRO_ACTIONS)
        fail(file, 'actions', `has ${value.actions.length} entries, more than the limit of ${MAX_REPRO_ACTIONS}`);
    value.actions.forEach((a, i) => checkAction(a, file, i));
    const count = value.actions.length;
    if (!Array.isArray(value.violations) || value.violations.length > MAX_REPRO_ENTRIES)
        fail(file, 'violations', `is missing or not a list of at most ${MAX_REPRO_ENTRIES}`);
    value.violations.forEach((v, i) => {
        if (!isObject(v) || !isString(v.title) || !isString(v.expected) || !isString(v.actual))
            fail(file, `violations[${i}]`, 'needs title, expected and actual strings');
        if (!isCount(v.assertIndex) || v.assertIndex >= count)
            fail(file, `violations[${i}]`, 'has an assertIndex that is not the index of an action');
    });
    if (!Array.isArray(value.detectors) || value.detectors.length > MAX_REPRO_ENTRIES)
        fail(file, 'detectors', `is missing or not a list of at most ${MAX_REPRO_ENTRIES}`);
    value.detectors.forEach((d, i) => {
        if (!isObject(d) || !isString(d.kind) || !isString(d.title))
            fail(file, `detectors[${i}]`, 'needs kind and title strings');
    });
    if (value.variants !== undefined) {
        if (!Array.isArray(value.variants) || value.variants.length > MAX_REPRO_ENTRIES)
            fail(file, 'variants', `is not a list of at most ${MAX_REPRO_ENTRIES}`);
        value.variants.forEach((v, i) => {
            if (!isObject(v) || !isString(v.name) || typeof v.result !== 'string' || !VARIANT_RESULTS.includes(v.result) || (v.note !== undefined && !isString(v.note)))
                fail(file, `variants[${i}]`, 'needs a name, a known result and an optional note');
        });
    }
    return value;
}
/** Parses repro file text and validates it. A JSON syntax error never quotes the text. */
export function parseRepro(text, file) {
    let value;
    try {
        value = JSON.parse(text);
    }
    catch {
        throw new Error(`${file}: is not valid JSON. Delete it or rerun okproof verify.`);
    }
    return validateRepro(value, file);
}
