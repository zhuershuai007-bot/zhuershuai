const test = require('node:test'), assert = require('node:assert/strict');
const XLSX = require('@e965/xlsx'), C = require('../src/core.js');
const enc = s => new TextEncoder().encode(s);
const csv = (name, s) => C.readFile(XLSX, enc(s), name);
const show = r => r.rows.map(x => x.map(C.show));
const base = { merge: true, trim: true, dropEmpty: true, normalize: true };

test('按表头名合并，顺序不同也对得上，缺列有提醒', () => {
  const r = C.process([...csv('a.csv', '商品,数量\n苹果,1'), ...csv('b.csv', '数 量,商品,备注\n2,梨,x')], base);
  assert.deepEqual(r.headers, ['商品', '数量', '备注']);
  assert.deepEqual(show(r), [['苹果', '1', ''], ['梨', '2', 'x']]);
  assert.ok(r.issues.some(i => i.type === '列对不上' && i.source === 'a.csv' && i.column === '备注'));
});
test('GBK CSV 与伪装成 xls 的文本', () => {
  const gbk = Uint8Array.from([0xc9,0xcc,0xc6,0xb7,0x2c,0x61,0x0a,0xc6,0xbb,0xb9,0xfb,0x2c,0x31]); // 商品,a\n苹果,1
  for (const n of ['a.csv', 'a.xls']) {
    const [t] = C.readFile(XLSX, gbk, n);
    assert.deepEqual(t.grid, [['商品', 'a'], ['苹果', '1']]);
  }
});
test('标题行上方被识别，表头行可改，行号是原表行号', () => {
  const [t] = csv('a.csv', '三月销售表,,\n商品,数量,日期\n苹果,abc,2025/3/1\n梨,2,2025/3/2\n桃,3,2025/3/3');
  assert.equal(t.headerRow, 2);
  const r = C.process([t], base);
  assert.equal(r.rows.length, 3);
  assert.ok(r.issues.some(i => i.type === '认不出的数字' && i.row === 3 && i.value === 'abc'));
  assert.equal(C.show(r.rows[0][1]), 'abc');
  assert.ok(r.issues.some(i => i.type === '表头上方内容'));
});
test('编号保持文本', () => {
  const r = C.process(csv('a.csv', '编号,身份证,金额\n001,110101199001011234,"¥1,200.50"\n002,110101199001011235,(30)'), base);
  assert.deepEqual(r.rows, [['001', '110101199001011234', 1200.5], ['002', '110101199001011235', -30]]);
});
test('日期', () => {
  const ok = s => { const d = C.parseDate(s); return d && d.date; };
  for (const s of ['2025-3-4', '2025/03/04', '2025.3.4', '2025年3月4日', '20250304']) assert.equal(ok(s), '2025-03-04', s);
  assert.equal(ok('25/12/2025'), '2025-12-25');
  assert.equal(ok('12/25/2025'), '2025-12-25');
  assert.equal(C.show(C.parseDate('2025-3-4 9:05')), '2025-03-04 09:05:00');
  for (const s of ['2025-02-30', '03/04/2025', '3月4日', '25-3-4', 'x']) assert.ok(!ok(s), s);
  const r = C.process(csv('a.csv', '日期,n\n2025/3/1,1\n03/04/2025,1\n2025年3月5日,1'), base);
  assert.deepEqual(show(r).map(x => x[0]), ['2025-03-01', '03/04/2025', '2025-03-05']);
  assert.ok(r.issues.some(i => i.type === '认不出的日期' && i.row === 3));
});
test('数字', () => {
  assert.equal(C.parseNumber('１，２００'), 1200);
  assert.equal(C.parseNumber('12元'), 12);
  for (const s of ['1,2', '$5', '15%', '1.2万', '007', '-', '', '1234567890123456']) assert.equal(C.parseNumber(s), null, s);
  assert.equal(C.parseNumber('0.5'), 0.5);
});
test('空行、空格、重复行', () => {
  const t = csv('a.csv', '商品,n\n 苹果 ,1\n,\n苹果,1\n苹果,2');
  const r = C.process(t, { ...base, dedupe: true });
  assert.deepEqual(show(r), [['苹果', '1'], ['苹果', '2']]);
  assert.equal(r.stats.empty, 1); assert.equal(r.stats.dup, 1);
  assert.ok(r.issues.some(i => i.type === '已删重复行' && i.row === 4));
  assert.equal(C.process(t, base).rows.length, 3);
});
test('合计行：提醒，可排除', () => {
  const t = csv('a.csv', '商品,金额\n苹果,1\n梨,2\n合计,3');
  const s = { group: '商品', sums: ['金额'] };
  assert.ok(C.process(t, { ...base, summary: s }).issues.some(i => i.type === '疑似合计行'));
  const r = C.process(t, { ...base, dropTotals: true, summary: s });
  assert.deepEqual(r.summary.rows.at(-1), ['总计', 2, 3]);
});
test('汇总：按月、空白、未识别、浮点', () => {
  const t = csv('a.csv', '日期,金额\n2025/3/1,0.1\n2025/3/9,0.2\n2025/4/1,坏\n,5\n某天,1');
  const r = C.process(t, { ...base, summary: { group: '日期', byMonth: true, sums: ['金额'] } });
  assert.deepEqual(r.summary.headers, ['日期（月）', '行数', '金额 合计']);
  assert.deepEqual(r.summary.rows, [['2025-03', 2, 0.3], ['2025-04', 1, 0], ['某天', 1, 1], ['（空白）', 1, 5], ['总计', 5, 6.3]]);
});
test('方案里的列不存在会提醒', () => {
  const r = C.process(csv('a.csv', 'a,b\n1,2'), { ...base, summary: { group: 'x', sums: ['y'] } });
  assert.equal(r.issues.filter(i => i.type === '找不到列').length, 2);
});
test('重名和空白表头不丢数据', () => {
  const r = C.process(csv('a.csv', 'a,a,,b\n1,2,3,4\n1,2,3,4'), base);
  assert.deepEqual(r.headers, ['a', 'a(2)', '未命名列C', 'b']);
});
test('不合并时分表输出且重复只在本表内判断', () => {
  const r = C.process([...csv('a.csv', 'x,y\n1,2'), ...csv('b.csv', 'x,z\n1,3')], { ...base, merge: false, dedupe: true });
  assert.deepEqual(r.sheets.map(s => s.headers), [['x', 'y'], ['x', 'z']]);
});
test('Excel 往返：日期、百分比、公式错误、前导零', () => {
  const ws = XLSX.utils.aoa_to_sheet([['日期', '比例', '编号', 'e'], [45720, 0.15, '007', 1], [45721.5, 0.2, '008', 2]]);
  ws.A2.z = 'yyyy/m/d'; ws.A3.z = 'yyyy/m/d h:mm'; ws.B2.z = ws.B3.z = '0%'; ws.D3 = { t: 'e', v: 42, w: '#N/A' };
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'S');
  const bytes = new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }));
  const r = C.process(C.readFile(XLSX, bytes, 'a.xlsx'), { ...base, source: true });
  assert.deepEqual(show(r)[0].slice(0, 3), ['2025-03-04', '0.15', '007']);
  assert.equal(show(r)[1][0], '2025-03-05 12:00:00');
  assert.equal(r.formats['比例'], '0%');
  assert.ok(r.issues.some(i => i.type === '公式错误'));
  const out = XLSX.read(XLSX.write(C.toWorkbook(XLSX, r), { type: 'array' }), { cellNF: true });
  const s = out.Sheets['整理结果'];
  assert.equal(s.A2.v, 45720); assert.equal(s.A2.z, 'yyyy-mm-dd'); assert.equal(s.B2.z, '0%');
  assert.equal(s.C2.v, '007'); assert.equal(s.C2.t, 's');
  assert.ok(out.SheetNames.includes('提醒'));
});
