// The monorepo root hoists tailwindcss v4 (used by web) and nativewind. When
// nativewind/preset or the spawned Tailwind CLI requires `tailwindcss/lib/*`
// from the hoisted nativewind, Node resolves the root v4 copy whose exports
// map blocks `./lib/*` (ERR_PACKAGE_PATH_NOT_EXPORTED). That crash happens in
// a child process NativeWind spawns, which then never reports back and Metro
// hangs forever on the first bundle request.
//
// Fix: nest a symlink to the mobile workspace's Tailwind v3 copy inside the
// hoisted nativewind package so its lookups resolve v3 first.
const fs = require('node:fs');
const path = require('node:path');

const mobileRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(mobileRoot, '../..');
const tailwindV3 = path.join(mobileRoot, 'node_modules', 'tailwindcss');
const nativewindDir = path.join(repoRoot, 'node_modules', 'nativewind');
const nestedDir = path.join(nativewindDir, 'node_modules');
const linkPath = path.join(nestedDir, 'tailwindcss');

if (!fs.existsSync(tailwindV3) || !fs.existsSync(nativewindDir)) {
  process.exit(0);
}

const version = JSON.parse(
  fs.readFileSync(path.join(tailwindV3, 'package.json'), 'utf8')
).version;

if (!version.startsWith('3.')) {
  console.error(`link-tailwind: expected Tailwind v3 in apps/mobile, found v${version}`);
  process.exit(1);
}

fs.mkdirSync(nestedDir, { recursive: true });
fs.rmSync(linkPath, { recursive: true, force: true });
fs.symlinkSync(path.relative(nestedDir, tailwindV3), linkPath, 'dir');
console.log(`link-tailwind: nativewind -> tailwindcss v${version}`);
