// Fails when server data could reach a list method unguarded.
//
// `x?.map(...)` and `(x ?? []).map(...)` only skip null and undefined. An API
// or socket value can also be '' (a lost response body) or an object, and
// calling .map on either takes the whole screen down — "t?.some is not a
// function" in production. Wrap server data in asList() (src/lib/list.js).
//
// A line that is genuinely safe (a local array, never server data) can opt
// out with a trailing  // list-ok: <why>
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', 'src');
const METHODS = 'map|filter|some|find|findIndex|reduce|forEach|flatMap|every|slice|sort|includes|join';
const PATTERNS = [
  new RegExp(`\\?\\.(?:${METHODS})\\(`),          // x?.map(   x?.y?.filter(
  new RegExp(`\\?\\? \\[\\]\\)\\.(?:${METHODS})\\(`), // (x ?? []).map(
];

const files = [];
const walk = (dir) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (/\.(jsx?|mjs)$/.test(e.name)) files.push(p);
  }
};
walk(ROOT);

const hits = [];
for (const f of files) {
  fs.readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
    if (line.includes('list-ok:')) return;
    if (/^\s*(\/\/|\*)/.test(line)) return;
    if (PATTERNS.some((re) => re.test(line))) hits.push(`${path.relative(path.dirname(ROOT), f)}:${i + 1}: ${line.trim().slice(0, 140)}`);
  });
}

if (hits.length) {
  console.error(`Unguarded list access (wrap server data in asList, or mark // list-ok: <why>):\n${hits.join('\n')}`);
  process.exit(1);
}
console.log(`check-unsafe-lists: ${files.length} files clean`);
