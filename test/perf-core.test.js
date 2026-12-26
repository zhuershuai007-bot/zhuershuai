const test = require('node:test'), assert = require('node:assert/strict');
const XLSX = require('@e965/xlsx'), T = require('../src/core.js'), P = require('../src/perf-core.js');
const csv = s => T.readFile(XLSX, new TextEncoder().encode(s), 'a.csv');
const book = (aoa, fmt = {}) => {
  const ws = XLSX.utils.aoa_to_sheet(aoa); for (const a in fmt) ws[a].z = fmt[a];
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'S');
  return T.readFile(XLSX, new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' })), 'a.xlsx');
};
const item = (id, name, weight, o = {}) => ({ id, name, weight, mode: 'auto', better: 'high', target: 100, ...o });
function sample() {
  const s = P.emptyState();
  s.people = [['p1', '张三', '销售部'], ['p2', '李四', '销售部'], ['p3', '王五', '客服部']].map(([id, name, dept]) => ({ id, no: '', name, dept, post: '销售' }));
  s.forms = [{ post: '销售', items: [item('i1', '销售额', 60), item('i2', '态度', 40, { mode: 'manual', target: null })] }];
  s.periods = [{ id: '2026-11', locked: false, skip: {}, values: { p1: { i1: 90, i2: 90 }, p2: { i1: 150, i2: 80 }, p3: { i1: 0, i2: 50 } } }];
  return s;
}
const row = (s, id, p = '2026-11') => P.evaluate(s, p).rows.find(r => r.person.id === id);

test('加权得分、120% 封顶、总分封顶、等级', () => {
  const s = sample();
  assert.deepEqual([row(s, 'p1').total, row(s, 'p1').grade], [90, 'A']);
  assert.equal(row(s, 'p2').items[0].points, 72);
  assert.equal(row(s, 'p2').total, 100);
  s.settings.full = false; assert.equal(row(s, 'p2').total, 104);
  assert.deepEqual([row(s, 'p3').total, row(s, 'p3').grade], [20, 'D']);
});
test('等级按显示的分数判定，浮点误差不降级', () => {
  const s = sample(); s.forms[0].items = [item('i1', 'a', 33.3), item('i2', 'b', 33.3), item('i3', 'c', 33.4)];
  s.periods[0].values.p1 = { i1: 90, i2: 90, i3: 90 };
  assert.deepEqual([row(s, 'p1').total, row(s, 'p1').grade], [90, 'A']);
});
test('漏填不当 0，也不参与排名；0 是有效值', () => {
  const s = sample(); delete s.periods[0].values.p1.i2;
  const r = row(s, 'p1');
  assert.deepEqual([r.status, r.total, r.rank, r.missing], ['missing', null, null, ['态度']]);
  assert.equal(row(s, 'p3').status, 'ok');
});
test('越低越好：目标÷实际，实际为 0 封顶，目标为 0', () => {
  const i = item('x', '投诉', 100, { better: 'low', target: 2 }), st = P.emptyState().settings;
  assert.equal(P.scoreItem(i, 4, st).points, 50);
  assert.equal(P.scoreItem(i, 0, st).points, 120);
  assert.equal(P.scoreItem({ ...i, target: 0 }, 0, st).points, 100);
  assert.equal(P.scoreItem({ ...i, target: 0 }, 1, st).points, 0);
  assert.equal(P.scoreItem(i, -1, st).status, 'invalid');
  assert.equal(P.scoreItem(item('y', '利润', 100), -5, st).points, 0);
  assert.equal(P.scoreItem(item('y', '态度', 100, { mode: 'manual' }), 101, st).status, 'invalid');
});
test('权重不是 100、目标缺失、指标重名都不出结果', () => {
  const s = sample(); s.forms[0].items[0].weight = 50;
  assert.equal(row(s, 'p1').status, 'badform'); assert.equal(row(s, 'p1').total, null);
  assert.ok(P.checkForm([item('a', 'x', 100, { target: null })]).length);
  assert.ok(P.checkForm([item('a', 'x', 50), item('b', 'x ', 50)]).length);
  assert.ok(P.checkForm([]).length);
  assert.deepEqual(P.checkForm([item('a', 'x', 33.3), item('b', 'y', 33.3), item('c', 'z', 33.4)]), []);
});
test('部门排名与总排名，并列同名次', () => {
  const s = sample(); s.people.push({ id: 'p4', no: '', name: '赵六', dept: '销售部', post: '销售' });
  s.periods[0].values.p2 = { i1: 90, i2: 90 }; s.periods[0].values.p4 = { i1: 50, i2: 50 };
  assert.deepEqual(['p1', 'p2', 'p4', 'p3'].map(i => row(s, i).deptRank), [1, 1, 3, 1]);
  assert.equal(row(s, 'p3').rank, 4);
});
test('确认：有漏填不能锁，不参加的除外；锁定后不受改动影响', () => {
  const s = sample(); delete s.periods[0].values.p3.i1;
  assert.ok(P.lock(s, '2026-11').length); assert.equal(s.periods[0].locked, false);
  s.periods[0].skip.p3 = true;
  assert.deepEqual(P.lock(s, '2026-11'), []);
  s.forms[0].items[0].target = 9999; s.people = []; s.settings.grades[0].min = 99;
  assert.deepEqual([row(s, 'p1').total, row(s, 'p1').grade], [90, 'A']);
  P.unlock(s, '2026-11'); assert.equal(row(s, 'p1').total, 90);
  P.useCurrent(s, '2026-11'); assert.equal(P.evaluate(s, '2026-11').rows.length, 0);
});
test('历期对比只比同类考核期', () => {
  const s = sample();
  s.periods.push({ id: '2026-Q4', locked: false, skip: {}, values: {} }, { id: '2026-12', locked: false, skip: {}, values: { p1: { i1: 80, i2: 80 } } });
  const h = P.history(s, 'month');
  assert.deepEqual(h.periods, ['2026-11', '2026-12']);
  assert.deepEqual(h.rows.find(r => r.name === '张三').totals, [90, 80]);
  assert.equal(row(s, 'p1', '2026-12').change, -10);
  assert.equal(row(s, 'p1', '2026-11').change, null);
});
test('导入人员：新增、更新、重名标出、合计行跳过、空白不清掉旧值', () => {
  const s = sample();
  const r = P.importPeople(s, csv('员工名单,,,\n姓名,所属部门,职位,工号\n张 三,,主管,\n钱七,财务部,会计,001\n孙八,A,B,\n孙八,C,D,\n合计,4,,'));
  assert.deepEqual([r.added, r.updated], [2, 1]);
  const z = r.people.find(p => p.id === 'p1');
  assert.deepEqual([z.dept, z.post], ['销售部', '主管']);
  assert.equal(r.people.find(p => p.name === '钱七').no, '001');
  assert.ok(r.issues.some(i => /重名/.test(i.message)));
  assert.equal(s.people.length, 3);
  assert.throws(() => P.importPeople(s, csv('甲,乙\n1,2')), /姓名/);
});
test('同名不同工号是两个人', () => {
  const r = P.importPeople(P.emptyState(), csv('工号,姓名,部门,岗位\n1,张三,A,x\n2,张三,B,x'));
  assert.equal(r.people.length, 2);
});
test('导入实际数据：空白不覆盖，认不出的标出', () => {
  const s = sample();
  const r = P.importActuals(s, '2026-11', csv('姓名,销售额,态度,别的\n张三,"1,00.5",88,1\n李四,,八十,\n周九,1,1,'));
  assert.deepEqual(r.changes.map(c => [c.personId, c.itemId, c.value, c.old]), [['p1', 'i2', 88, 90]]);
  assert.equal(r.issues.filter(i => i.column === '别的').length, 1);
  assert.ok(r.issues.some(i => i.value === '八十') && r.issues.some(i => i.value === '周九') && r.issues.some(i => i.value === '1,00.5'));
});
test('导入实际数据：重名不猜，重复行不覆盖', () => {
  const s = sample(); s.people[1].name = '张三';
  assert.equal(P.importActuals(s, '2026-11', csv('姓名,销售额\n张三,1')).changes.length, 0);
  s.people[0].no = '01'; s.people[1].no = '02';
  const r = P.importActuals(s, '2026-11', csv('工号,姓名,销售额\n01,张三,91\n01,张三,92\n02,王五,93'));
  assert.deepEqual(r.changes.map(c => c.value), [91]); assert.equal(r.issues.length, 2);
});
test('百分数按 95 处理；单位相差悬殊会提醒', () => {
  const s = sample(); s.forms[0].items[0].target = 95;
  let r = P.importActuals(s, '2026-11', book([['姓名', '销售额'], ['张三', 0.95], ['李四', 0.95]], { B2: '0%' }));
  assert.deepEqual(r.changes.map(c => c.value), [95, 0.95]);
  assert.equal(r.issues.filter(i => /单位/.test(i.message)).length, 1);
  assert.equal(P.parseNum('95%'), 95); assert.equal(P.parseNum(''), null);
});
test('锁定的考核期拒绝导入', () => {
  const s = sample(); P.lock(s, '2026-11');
  assert.throws(() => P.importActuals(s, '2026-11', csv('姓名,销售额\n张三,1')), /确认/);
});
test('模板填好能导回来；导出的汇总和绩效单内容正确', () => {
  const s = sample();
  const rt = wb => T.readFile(XLSX, new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' })), 'x.xlsx');
  const t = rt(P.templateBook(XLSX, s, '2026-11'));
  assert.equal(P.importActuals(s, '2026-11', t).issues.length, 0);
  const sum = rt(P.summaryBook(XLSX, s, '2026-11'));
  assert.ok(sum[0].grid.some(r => r.includes('张三') && r.includes(90) && r.includes('A')));
  s.people[1].name = '张三'; s.people[2].name = '王/五:*';
  assert.equal(P.slipBook(XLSX, s, '2026-11').SheetNames.length, 3);
  delete s.periods[0].values.p1.i1;
  assert.ok(rt(P.summaryBook(XLSX, s, '2026-11'))[0].grid.some(r => r.some(c => /未填/.test(c))));
});
test('备份往返一致，损坏的备份拒绝恢复', () => {
  const s = sample(); P.lock(s, '2026-11');
  assert.deepEqual(P.restore(P.backup(s)), s);
  for (const bad of ['', '{}', '[]', 'null', JSON.stringify({ ...s, people: [{}] }), JSON.stringify({ ...s, periods: [{ id: 'x' }] }), JSON.stringify({ ...s, settings: {} })])
    assert.throws(() => P.restore(bad), /备份/);
});
test('等级设置检查', () => {
  const st = P.emptyState().settings; assert.deepEqual(P.checkSettings(st), []);
  st.grades[1].min = 95; assert.ok(P.checkSettings(st).length);
});
