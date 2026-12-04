import { existsSync, mkdirSync, readFileSync, copyFileSync, statSync } from 'node:fs';
import { join, normalize } from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { listBackups, rotateBackups, DEFAULT_DIR, DEFAULT_KEEP } from './backup.mjs';

const hash = (p) => createHash('sha256').update(readFileSync(p)).digest('hex');

export function replicateBackups(srcDir = DEFAULT_DIR, targets = [], keep = DEFAULT_KEEP) {
  const files = listBackups(srcDir);
  const report = [];
  for (const target of targets) {
    mkdirSync(target, { recursive: true });
    let copied = 0, skipped = 0;
    for (const f of files) {
      const src = join(srcDir, f);
      const dst = join(target, f);
      if (existsSync(dst) && statSync(dst).size === statSync(src).size && hash(dst) === hash(src)) { skipped++; continue; }
      copyFileSync(src, dst);
      copied++;
    }
    const removed = rotateBackups(target, keep);
    report.push({ target, copied, skipped, removed: removed.length });
  }
  return report;
}

const isDirect = process.argv[1] && normalize(fileURLToPath(import.meta.url)) === normalize(process.argv[1]);
if (isDirect) {
  const targets = (process.env.SVOD_REPLICA_TARGETS || '').split(/[;,]/).map((s) => s.trim()).filter(Boolean);
  if (!targets.length) { console.error('[replicate] задай SVOD_REPLICA_TARGETS (пути через ; или ,)'); process.exit(1); }
  for (const r of replicateBackups(DEFAULT_DIR, targets)) {
    console.log(`[replicate] ${r.target}: copied=${r.copied} skipped=${r.skipped} rotated=${r.removed}`);
  }
}