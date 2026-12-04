test('start.ps1: UTF-8 with BOM (Windows PowerShell 5.1)', () => {
  const buf = readFileSync('start.ps1');
  assert.equal(buf[0], 0xEF, 'нет BOM: пересохрани start.ps1 в UTF-8 with BOM');
  assert.equal(buf[1], 0xBB);
  assert.equal(buf[2], 0xBF);
});

test('start.ps1: кириллица не испорчена двойной перекодировкой', () => {
  const txt = readFileSync('start.ps1', 'utf8');
  assert.match(txt, /СВОД/, 'нет «СВОД» — файл перекодирован (mojibake)');
  assert.match(txt, /ошибка/, 'нет «ошибка» — файл перекодирован (mojibake)');
});