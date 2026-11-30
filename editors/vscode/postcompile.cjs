// Makes out/ load as CommonJS (the extension host needs it) although this package is type: module.
const { writeFileSync } = require('node:fs');
const { join } = require('node:path');
writeFileSync(join(__dirname, 'out', 'package.json'), '{ "type": "commonjs" }\n');
