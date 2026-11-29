// Checks server.json (the MCP Registry manifest) against package.json, using the
// rules of the registry's draft schema that matter for an npm stdio package.
// Usage: node scripts/check-server-json.mjs [rootDir]. Exits 1 and lists every problem.
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

export function checkServerJson(server, pkg) {
  const errs = [];
  const str = (v, max, min = 1) => typeof v === 'string' && v.length >= min && v.length <= max;
  if (!str(server.name, 200, 3) || !/^[a-zA-Z0-9.-]+\/[a-zA-Z0-9._-]+$/.test(server.name)) errs.push('name must look like "io.github.owner/repo"');
  if (server.name !== pkg.mcpName) errs.push(`server.json name "${server.name}" must equal package.json mcpName "${pkg.mcpName}"`);
  if (!str(server.description, 100)) errs.push('description is required and at most 100 characters');
  if (server.title !== undefined && !str(server.title, 100)) errs.push('title must be 1 to 100 characters');
  if (server.version !== pkg.version) errs.push(`server.json version "${server.version}" must equal package.json version "${pkg.version}"`);
  if (!server.repository || typeof server.repository.url !== 'string' || typeof server.repository.source !== 'string') errs.push('repository needs url and source');
  const pk = Array.isArray(server.packages) ? server.packages : [];
  if (pk.length === 0) errs.push('packages needs at least one entry');
  for (const [i, p] of pk.entries()) {
    const at = `packages[${i}]`;
    if (p.registryType !== 'npm') errs.push(`${at}.registryType must be "npm"`);
    if (p.identifier !== pkg.name) errs.push(`${at}.identifier "${p.identifier}" must equal package name "${pkg.name}"`);
    if (p.version !== pkg.version) errs.push(`${at}.version "${p.version}" must equal package.json version "${pkg.version}"`);
    if (p.registryBaseUrl !== undefined && p.registryBaseUrl !== 'https://registry.npmjs.org') errs.push(`${at}.registryBaseUrl must be https://registry.npmjs.org`);
    if (!p.transport || p.transport.type !== 'stdio') errs.push(`${at}.transport.type must be "stdio"`);
    for (const [j, a] of (p.packageArguments ?? []).entries()) {
      if (a.type !== 'positional' && a.type !== 'named') errs.push(`${at}.packageArguments[${j}].type must be positional or named`);
      if (a.type === 'positional' && a.value === undefined && a.valueHint === undefined) errs.push(`${at}.packageArguments[${j}] needs value or valueHint`);
    }
  }
  return errs;
}

if (process.argv[1]?.endsWith('check-server-json.mjs')) {
  const root = resolve(process.argv[2] ?? '.');
  let errs;
  try {
    errs = checkServerJson(JSON.parse(readFileSync(join(root, 'server.json'), 'utf8')), JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')));
  } catch (e) {
    errs = [`cannot read server.json/package.json: ${e.message}`];
  }
  if (errs.length > 0) {
    for (const e of errs) console.error(`FAIL server.json: ${e}`);
    process.exit(1);
  }
  console.log('ok   server.json matches package.json');
}
