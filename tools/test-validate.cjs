// Fails when the built route breaks a hard structural check of tools/validate-route.mjs (wrong map, a thing in two
// steps, a missing picture ...). Backtracking and gate findings are listed in data/validation-report.txt and do not fail.
const { spawnSync } = require('node:child_process'), path = require('node:path');
const r = spawnSync(process.execPath, [path.join(__dirname, 'validate-route.mjs'), '--strict'], { cwd: path.join(__dirname, '..'), encoding: 'utf8' });
process.stdout.write(r.stdout || ''); process.stderr.write(r.stderr || '');
if (r.status !== 0) { console.error('\nvalidate-route: hard checks failed'); process.exit(1); }
console.log('validate-route: hard checks passed');
