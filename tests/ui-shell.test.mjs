import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('UI-каркас: index.html подключает app.css и app.js как модуль', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /href="css\/app\.css"/);
  assert.match(html, /src="js\/app\.js"/);
  assert.match(html, /type="module"/);
});

test('UI-каркас: токены и grid-layout на месте', () => {
  const css = readFileSync(new URL('../css/app.css', import.meta.url), 'utf8');
  for (const token of ['--bg', '--panel', '--ink', '--accent', '--good', '--warn', '--bad']) {
    assert.ok(css.includes(token), 'нет токена ' + token);
  }
  assert.match(css, /grid-template/);
});