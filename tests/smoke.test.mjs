import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';

test('каркас репозитория на месте', () => {
  const required = [
    'package.json', 'package-lock.json', 'LICENSE',
    '.gitignore', '.gitattributes', '.editorconfig',
    '.github/workflows/ci.yml', '.github/workflows/release.yml',
    'index.html', 'db/.gitkeep', 'assets/.gitkeep'
  ];
  for (const p of required) assert.ok(existsSync(p), `нет файла: ${p}`);
});

test('package.json: тип модуля и скрипты', () => {
  const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
  assert.equal(pkg.type, 'module');
  for (const s of ['start', 'dev', 'check', 'test']) {
    assert.ok(pkg.scripts[s], `нет скрипта ${s}`);
  }
});

test('приватность: боевые данные исключены из git', () => {
  const gi = readFileSync('.gitignore', 'utf8');
  assert.match(gi, /db\/\*\.sqlite/);
  assert.match(gi, /node_modules/);
  assert.match(gi, /\.env/);
});
