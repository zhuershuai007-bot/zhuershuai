const test = require('node:test'), assert = require('node:assert/strict');
const XLSX = require('@e965/xlsx'), C = require('../src/core.js'), A = require('../src/attendance.js');
const load = s => C.readFile(XLSX, new TextEncoder().encode(s), 'a.csv')[0];
const names = r => r.low.map(x => [x.name, x.days]);
const days = Array.from({ length: 31 }, (_, i) => i + 1);
const marks = (n, m = '√') => days.map((_, i) => i < n ? m : '').join(',');

test('按出勤天数列：少于 22 才算，正好 22 不算，不误用应出勤', () => {
  const t = load('三月考勤,,,\n姓名,应出勤天数,实际出勤天数,出勤率\n甲,23,21.5,93%\n乙,23,22,95%\n丙,23,21天,91%\n丁,23,23,100%\n合计,92,87.5,');
  const l = A.detect(t), r = A.pick(t, l, 22);
  assert.equal(l.total, 2);
  assert.deepEqual(names(r), [['甲', 21.5], ['丙', 21]]);
  assert.equal(r.checked, 4);
  assert.equal(r.low[0].row, 3);
  assert.deepEqual(names(A.pick(t, l, 21.5)), [['丙', 21]]);
});
test('空白和认不出的天数单独列出，不当成 0', () => {
  const t = load('姓名,出勤天数\n甲,\n乙,全勤\n丙,20\n,19');
  const r = A.pick(t, A.detect(t), 22);
  assert.deepEqual(names(r), [['丙', 20]]);
  assert.deepEqual(r.unsure.map(x => x.row), [2, 3, 5]);
});
test('同名的人分开列', () => {
  const t = load('工号,姓名,出勤天数\n001,甲,20\n002,甲,19');
  assert.deepEqual(A.pick(t, A.detect(t), 22).low.map(x => x.info), [['001'], ['002']]);
});
test('每日记号表：数记号，跳过星期行，半天算 0.5', () => {
  const week = days.map(d => '日一二三四五六'[d % 7]).join(',');
  const t = load(`姓名,${days}\n,${week}\n甲,${marks(22)}\n乙,${marks(21)}\n丙,${marks(21)}\n丁,${marks(0)}`.replace(/(丙,(?:√,){21})/, '$1半天'));
  const l = A.detect(t), r = A.pick(t, l, 22);
  assert.equal(l.days.length, 31);
  assert.deepEqual(names(r), [['乙', 21], ['丙', 21.5]]);
  assert.deepEqual(r.unsure.map(x => x.name), ['丁']);
});
test('不认识的记号先算 0 并要求确认，可改', () => {
  const t = load(`姓名,${days}\n甲,${marks(22, '迟到')}`);
  const l = A.detect(t);
  assert.deepEqual(A.marks(t, l), [{ mark: '迟到', count: 22, weight: 0, known: false }]);
  assert.deepEqual(names(A.pick(t, l, 22)), [['甲', 0]]);
  assert.deepEqual(names(A.pick(t, l, 22, { 迟到: 1 })), []);
});
test('两行表头：日期在第二行', () => {
  const t = load(`姓名,每日情况${','.repeat(30)},出勤天数\n,${days},\n甲,${marks(5)},20\n乙,${marks(5)},23`);
  const l = A.detect(t);
  assert.equal(l.start, 2); assert.equal(l.days.length, 31); assert.equal(l.total, 32);
  assert.deepEqual(names(A.pick(t, l, 22)), [['甲', 20]]);
});
test('日期写法的表头与打卡时间', () => {
  const t = load(`姓名,${days.map(d => `2025/3/${d}`)}\n甲,${marks(21, '08:55 18:01')}`);
  const l = A.detect(t);
  assert.equal(l.days.length, 31);
  assert.deepEqual(names(A.pick(t, l, 22)), [['甲', 21]]);
});
test('找不到姓名或出勤列时说明缺什么', () => {
  assert.equal(A.detect(load('a,b\n1,2')).name, -1);
  const l = A.detect(load('姓名,部门\n甲,销售'));
  assert.equal(l.total, -1); assert.equal(l.days.length, 0);
});
