import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('start.cmd: только ASCII (баг парсера cmd на Win10)', () => {
  const buf = readFileSync('start.cmd');
  assert.ok(buf.length > 0, 'start.cmd пуст');
  for (const b of buf) assert.ok(b < 0x80, `не-ASCII байт 0x${b.toString(16)} в start.cmd`);
});

test('_launch.ps1: UTF-8 with BOM (Windows PowerShell 5.1)', () => {
  const buf = readFileSync('_launch.ps1');
  assert.equal(buf[0], 0xEF, 'нет BOM: пересохрани _launch.ps1 в UTF-8 with BOM');
  assert.equal(buf[1], 0xBB);
  assert.equal(buf[2], 0xBF);
});

test('_launch.ps1: кириллица не испорчена двойной перекодировкой', () => {
  const txt = readFileSync('_launch.ps1', 'utf8');
  assert.match(txt, /СВОД/, 'нет «СВОД» — файл перекодирован (mojibake)');
  assert.match(txt, /ошибка/, 'нет «ошибка» — файл перекодирован (mojibake)');
});

test('tools/ игнорируется git (portable Node не коммитим)', () => {
  const gi = readFileSync('.gitignore', 'utf8');
  assert.match(gi, /^tools\/?$/m);
});