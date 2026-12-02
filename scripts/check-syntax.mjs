import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';

const targets = ['server.js', 'js', 'scripts', 'tests'];
const files = [];

function walk(p) {
  const st = statSync(p);
  if (st.isDirectory()) {
    for (const e of readdirSync(p)) walk(join(p, e));
  } else if (p.endsWith('.js') || p.endsWith('.mjs')) {
    files.push(p);
  }
}

for (const t of targets) {
  try { walk(t); } catch { /* файл/папка появится позже */ }
}

for (const f of files) {
  execFileSync(process.execPath, ['--check', f], { stdio: 'inherit' });
}
console.log(`Syntax OK: ${files.length} file(s)`);