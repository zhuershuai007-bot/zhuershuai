(function (root) {
'use strict';
const T = typeof module !== 'undefined' && module.exports ? require('./core.js') : root.TableCore;
const key = T.headKey, text = v => T.show(v).replace(/\s+/g, ' ').trim();
const copy = x => JSON.parse(JSON.stringify(x));
const round = x => Math.round((x + Math.sign(x) * 1e-9) * 100) / 100;
const uid = () => 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
const isNum = v => typeof v === 'number' && Number.isFinite(v);
const PERIOD = /^\d{4}-(0[1-9]|1[0-2]|Q[1-4])$/;
const typeOf = id => id.includes('Q') ? 'quarter' : 'month';
const periodName = id => { const [y, p] = id.split('-'); return p[0] === 'Q' ? `${y}年第${p[1]}季度` : `${y}年${+p}月`; };

function emptyState() {
  return { app: 'perf-review', version: 1, people: [], forms: [], periods: [],
    settings: { cap: 120, full: true, grades: [{ name: 'A', min: 90 }, { name: 'B', min: 80 }, { name: 'C', min: 60 }, { name: 'D', min: 0 }] } };
}
/* 95% 与 95 视为同一个数；认不出返回 null */
function parseNum(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string') return null;
  return T.parseNumber(v.normalize('NFKC').trim().replace(/%$/, ''));
}

function checkForm(items) {
  const out = [], seen = new Set();
  if (!items || !items.length) return ['还没有指标'];
  items.forEach((i, n) => {
    const name = text(i.name) || `第 ${n + 1} 项`, k = key(i.name);
    if (!text(i.name)) out.push(`第 ${n + 1} 项没有名称`);
    else if (seen.has(k)) out.push(`“${name}”重复了`);
    seen.add(k);
    if (['姓名', '工号', '部门', '岗位'].includes(k)) out.push(`“${name}”不能用作指标名`);
    if (!isNum(i.weight) || i.weight <= 0) out.push(`“${name}”的权重要大于 0`);
    if (i.mode === 'auto') {
      if (!isNum(i.target)) out.push(`“${name}”没有填目标值`);
      else if (i.better === 'low' ? i.target < 0 : i.target <= 0) out.push(`“${name}”的目标值要大于 0`);
    }
  });
  const sum = items.reduce((a, i) => a + (isNum(i.weight) ? i.weight : 0), 0);
  if (Math.abs(sum - 100) > 1e-6) out.push(`权重合计是 ${round(sum)}%，需要等于 100%`);
  return out;
}
function checkSettings(st) {
  const out = [], g = st.grades;
  if (!isNum(st.cap) || st.cap < 100) out.push('完成率上限不能低于 100%');
  if (g.some(x => !text(x.name)) || new Set(g.map(x => key(x.name))).size < g.length) out.push('等级名称不能为空或重复');
  if (g.some((x, i) => !isNum(x.min) || x.min < 0 || (i && x.min >= g[i - 1].min))) out.push('等级分数线要从高到低，且不能为负数');
  if (g[g.length - 1].min !== 0) out.push('最后一个等级的分数线必须是 0');
  return out;
}

/* rate 为百分比；points 为计入总分的得分 */
function scoreItem(i, v, st) {
  if (v == null) return { status: 'missing', rate: null, points: null };
  const bad = { status: 'invalid', rate: null, points: null };
  if (!isNum(v)) return bad;
  let rate;
  if (i.mode === 'manual') { if (v < 0 || v > 100) return bad; rate = v; }
  else if (i.better === 'low') {
    if (v < 0) return bad;
    rate = v === 0 ? (i.target === 0 ? 100 : st.cap) : i.target / v * 100;
  } else rate = v / i.target * 100;
  return { status: 'ok', rate: round(rate), points: round(i.weight * Math.max(0, Math.min(rate, st.cap)) / 100) };
}
const findPeriod = (s, id) => { const p = s.periods.find(x => x.id === id); if (!p) throw new Error('没有这个考核期'); return p; };
const formFor = (forms, post) => forms.find(f => key(f.post) === key(post));

function compute(s, p) {
  const { people, forms, settings } = p.rules || s;
  const rows = people.map(person => {
    const form = formFor(forms, person.post), vals = p.values[person.id] || {};
    const r = { person, status: 'ok', items: [], missing: [], total: null, grade: null, rank: null, deptRank: null, change: null };
    if (form) r.items = form.items.map(i => ({ item: i, value: vals[i.id] == null ? null : vals[i.id], ...scoreItem(i, vals[i.id], settings) }));
    if (p.skip[person.id]) r.status = 'skip';
    else if (!form) r.status = 'noform';
    else if (checkForm(form.items).length) r.status = 'badform';
    else {
      r.missing = r.items.filter(x => x.status !== 'ok').map(x => x.item.name);
      if (r.missing.length) r.status = 'missing';
      else {
        const t = round(r.items.reduce((a, x) => a + x.points, 0));
        r.total = settings.full ? Math.min(100, t) : t;
        r.grade = (settings.grades.find(g => r.total >= g.min) || settings.grades[settings.grades.length - 1]).name;
      }
    }
    return r;
  });
  const done = rows.filter(r => r.status === 'ok');
  for (const r of done) {
    r.rank = 1 + done.filter(x => x.total > r.total).length;
    r.deptRank = 1 + done.filter(x => key(x.person.dept) === key(r.person.dept) && x.total > r.total).length;
  }
  return rows;
}
function evaluate(s, id) {
  const p = findPeriod(s, id), rows = compute(s, p);
  const prev = s.periods.filter(x => typeOf(x.id) === typeOf(id) && x.id < id).sort((a, b) => a.id < b.id ? 1 : -1)[0];
  if (prev) {
    const old = new Map(compute(s, prev).map(r => [r.person.id, r.total]));
    for (const r of rows) if (r.total != null && old.get(r.person.id) != null) r.change = round(r.total - old.get(r.person.id));
  }
  return { rows, prev: prev ? prev.id : null, forms: (p.rules || s).forms, settings: (p.rules || s).settings };
}
const STATUS = { skip: '不参加', noform: '岗位没有考核表', badform: '考核表有问题' };
const statusText = r => r.status === 'missing' ? '未填：' + r.missing.join('、') : STATUS[r.status] || '';

/* 返回不能确认的原因；空数组表示已锁定 */
function lock(s, id) {
  const p = findPeriod(s, id), rows = compute(s, p);
  const out = checkSettings((p.rules || s).settings);
  if (!rows.some(r => r.status !== 'skip')) out.push('没有参加考核的人员');
  rows.filter(r => r.status !== 'ok' && r.status !== 'skip').forEach(r => out.push(`${r.person.name}：${statusText(r)}`));
  if (out.length) return out;
  if (!p.rules) p.rules = copy({ people: s.people, forms: s.forms, settings: s.settings });
  p.locked = true;
  return [];
}
function unlock(s, id) { findPeriod(s, id).locked = false; }
function useCurrent(s, id) { const p = findPeriod(s, id); if (p.locked) throw new Error('考核期已确认'); delete p.rules; }

function history(s, type) {
  const ps = s.periods.filter(p => typeOf(p.id) === type).sort((a, b) => a.id < b.id ? -1 : 1), map = new Map();
  ps.forEach((p, n) => compute(s, p).forEach(r => {
    const h = map.get(r.person.id) || { totals: ps.map(() => null), grades: ps.map(() => null) };
    Object.assign(h, { id: r.person.id, no: r.person.no, name: r.person.name, dept: r.person.dept, post: r.person.post });
    h.totals[n] = r.total; h.grades[n] = r.grade; map.set(r.person.id, h);
  }));
  return { periods: ps.map(p => p.id), rows: [...map.values()] };
}

/* 导入 */
const ALIAS = { name: ['姓名', '名字', '员工姓名', '员工', '人员'], no: ['工号', '员工编号', '员工工号', '编号'], dept: ['部门', '所属部门', '部门名称'], post: ['岗位', '职位', '职务', '岗位名称'] };
const field = h => Object.keys(ALIAS).find(f => ALIAS[f].includes(key(h)));
const TOTAL = /^(合计|总计|小计|平均|平均值|总和)[:：]?$/;
function* records(tables, issues) {
  let any = false;
  for (const t of tables) {
    if (t.hidden) continue;
    const at = t.grid.slice(0, 20).findIndex(r => r.some(c => ['name', 'no'].includes(field(T.show(c)))));
    if (at < 0) continue;
    const heads = T.headersOf({ ...t, headerRow: at + 1 }), col = {}, other = [];
    heads.forEach((h, c) => { if (h === null) return; const f = field(h); if (f && col[f] === undefined) col[f] = c; else if (!f) other.push([h, c]); });
    any = true;
    for (const n of t.notes) if (n.row > at + 1) issues.push({ source: t.name, row: n.row, column: heads[n.col] || '', value: T.show(n.value), message: n.message });
    for (let r = at + 1; r < t.grid.length; r++) {
      const g = t.grid[r], get = f => col[f] === undefined ? '' : text(g[col[f]]);
      if (g.every(c => text(c) === '')) continue;
      if (TOTAL.test(get('name') || get('no') || text(g[0]))) continue;
      yield { source: t.name, row: r + 1, name: get('name'), no: get('no'), dept: get('dept'), post: get('post'), other, first: r === at + 1,
        cell: c => { const v = g[c]; return t.percent.has(r + ',' + c) && typeof v === 'number' ? +(v * 100).toPrecision(15) : v; } };
    }
  }
  if (!any) throw new Error('没有找到“姓名”或“工号”这一列，请检查表头。');
}
/* 找人：找不到返回 {}，拿不准返回 {why} */
function match(people, r) {
  if (r.no) {
    const p = people.find(x => key(x.no) === key(r.no) && x.no);
    if (p) return r.name && key(p.name) !== key(r.name) ? { why: `工号 ${r.no} 登记的是“${p.name}”，和这行姓名不一致，没有导入` } : { p };
  }
  if (!r.name) return {};
  const same = people.filter(x => key(x.name) === key(r.name) && !(r.no && x.no));
  return same.length > 1 ? { why: '有重名员工，请加上工号，没有导入' } : { p: same[0] };
}
function importPeople(s, tables) {
  const people = copy(s.people), issues = [], touched = new Set();
  let added = 0, updated = 0;
  for (const r of records(tables, issues)) {
    const say = (value, message, column = '姓名') => issues.push({ source: r.source, row: r.row, column, value, message });
    const m = match(people, r);
    if (m.why) { say(r.name, m.why); continue; }
    if (m.p && touched.has(m.p.id)) { say(r.name || r.no, r.no ? '同一个人出现了多次，只用第一行' : '重名或重复的行，只用第一行；如果是两个人，请加上工号'); continue; }
    let p = m.p;
    if (!p) {
      if (!r.name) { say(r.no, '这行没有姓名，没有导入'); continue; }
      p = { id: uid(), no: r.no, name: r.name, dept: r.dept, post: r.post }; people.push(p); added++;
    } else {
      const before = JSON.stringify(p);
      for (const f of ['no', 'dept', 'post']) if (r[f]) p[f] = r[f];
      if (JSON.stringify(p) !== before) updated++;
    }
    touched.add(p.id);
    if (!p.post) say(p.name, '没有岗位，暂时无法对应考核表', '岗位');
  }
  return { people, added, updated, issues };
}
function importActuals(s, id, tables) {
  const p = findPeriod(s, id), changes = [], issues = [], touched = new Set(), badCols = new Set();
  if (p.locked) throw new Error('这个考核期已确认，不能导入。');
  const { people, forms } = p.rules || s, all = new Set(forms.flatMap(f => f.items.map(i => key(i.name))));
  for (const r of records(tables, issues)) {
    const say = (value, message, column = '姓名') => issues.push({ source: r.source, row: r.row, column, value: T.show(value), message });
    for (const [h] of r.other) if (!all.has(key(h)) && !badCols.has(r.source + h)) { badCols.add(r.source + h); say('', '考核表里没有这个指标，这一列没有导入', h); }
    const m = match(people, r);
    if (!m.p) { say(r.name || r.no, m.why || '人员名单里没有这个人，没有导入'); continue; }
    const form = formFor(forms, m.p.post);
    if (!form) { say(m.p.name, `岗位“${m.p.post}”没有考核表，没有导入`); continue; }
    const cells = r.other.map(([h, c]) => ({ h, v: r.cell(c), item: form.items.find(i => key(i.name) === key(h)) })).filter(x => text(x.v) !== '');
    if (cells.some(x => x.item && touched.has(m.p.id + x.item.id))) { say(m.p.name, '同一个人的数据出现了多次，只用第一次的'); continue; }
    for (const { h, v, item } of cells) {
      if (!all.has(key(h))) continue;
      if (!item) { say(v, `“${m.p.post}”没有这个指标，没有导入`, h); continue; }
      const n = parseNum(v);
      if (n === null) { say(v, '认不出是数字，没有导入', h); continue; }
      if (item.mode === 'manual' ? n < 0 || n > 100 : item.better === 'low' && n < 0) { say(v, item.mode === 'manual' ? '手工打分要在 0 到 100 之间，没有导入' : '不能是负数，没有导入', h); continue; }
      if (item.mode === 'auto' && item.target > 0 && n > 0 && (n / item.target > 50 || n / item.target < 0.02)) say(v, `已导入，但和目标 ${item.target} 相差很大，请检查单位`, h);
      const old = (p.values[m.p.id] || {})[item.id];
      touched.add(m.p.id + item.id);
      changes.push({ personId: m.p.id, itemId: item.id, value: n, old: old == null ? null : old });
    }
  }
  return { changes, issues };
}

/* 导出 */
const wide = s => [...String(s)].reduce((a, ch) => a + (ch.charCodeAt(0) > 255 ? 2 : 1), 0);
function sheet(XLSX, wb, name, rows) {
  const ws = XLSX.utils.aoa_to_sheet(rows), w = [];
  rows.forEach(r => { if (r.length > 1) r.forEach((c, i) => { w[i] = Math.max(w[i] || 6, wide(c == null ? '' : c)); }); });
  ws['!cols'] = Array.from(w, x => ({ wch: Math.min(40, (x || 6) + 2) }));
  const base = name.replace(/[\\/?*[\]:']/g, ' ').trim().slice(0, 26) || '员工';
  let n = base;
  for (let k = 2; wb.SheetNames.some(x => x.toLowerCase() === n.toLowerCase()); k++) n = `${base}(${k})`;
  XLSX.utils.book_append_sheet(wb, ws, n);
}
const MODE = i => i.mode === 'manual' ? '手工打分' : i.better === 'low' ? '完成率（越低越好）' : '完成率（越高越好）';
const byRank = (a, b) => (a.rank || 1e9) - (b.rank || 1e9);
function summaryBook(XLSX, s, id) {
  const p = findPeriod(s, id), ev = evaluate(s, id), wb = XLSX.utils.book_new(), rows = ev.rows.slice().sort(byRank);
  sheet(XLSX, wb, '汇总', [['总排名', '部门排名', '工号', '姓名', '部门', '岗位', '总分', '等级', '较上期', '说明'],
    ...rows.map(r => [r.rank, r.deptRank, r.person.no, r.person.name, r.person.dept, r.person.post, r.total, r.grade, r.change, statusText(r)]),
    [], [`${periodName(id)}（${p.locked ? '已确认' : '未确认，结果可能变化'}）`]]);
  sheet(XLSX, wb, '明细', [['工号', '姓名', '部门', '岗位', '指标', '计分方式', '权重%', '目标', '实际或打分', '完成率%', '得分'],
    ...rows.filter(r => r.status !== 'skip').flatMap(r => r.items.map(x => [r.person.no, r.person.name, r.person.dept, r.person.post, x.item.name, MODE(x.item), x.item.weight, x.item.mode === 'auto' ? x.item.target : null, x.value === null ? '未填' : x.value, x.item.mode === 'auto' ? x.rate : null, x.points]))]);
  const h = history(s, typeOf(id));
  sheet(XLSX, wb, '历期对比', [['工号', '姓名', '部门', '岗位', ...h.periods.map(periodName)], ...h.rows.map(r => [r.no, r.name, r.dept, r.post, ...r.totals])]);
  return wb;
}
function slipBook(XLSX, s, id) {
  const wb = XLSX.utils.book_new(), rows = evaluate(s, id).rows.filter(r => r.status === 'ok');
  if (!rows.length) throw new Error('还没有人出成绩，不能导出绩效单。');
  for (const r of rows) sheet(XLSX, wb, r.person.name, [[`${periodName(id)}绩效单`], [], ['姓名', r.person.name, '工号', r.person.no], ['部门', r.person.dept, '岗位', r.person.post],
    ['总分', r.total, '等级', r.grade], [], ['指标', '计分方式', '权重%', '目标', '实际或打分', '完成率%', '得分'],
    ...r.items.map(x => [x.item.name, MODE(x.item), x.item.weight, x.item.mode === 'auto' ? x.item.target : null, x.value, x.item.mode === 'auto' ? x.rate : null, x.points]),
    [], ['员工签字', '', '', '主管签字']]);
  return wb;
}
/* 每个岗位一张表，已有数据带上 */
function templateBook(XLSX, s, id) {
  const wb = XLSX.utils.book_new(), ev = evaluate(s, id);
  for (const f of ev.forms) {
    const rows = ev.rows.filter(r => r.status !== 'skip' && key(r.person.post) === key(f.post));
    if (rows.length && f.items.length) sheet(XLSX, wb, f.post, [['工号', '姓名', '部门', ...f.items.map(i => i.name)], ...rows.map(r => [r.person.no, r.person.name, r.person.dept, ...r.items.map(x => x.value)])]);
  }
  if (!wb.SheetNames.length) throw new Error('还没有可以打分的人，请先设好人员和考核表。');
  return wb;
}

/* 备份 */
const backup = s => JSON.stringify(s);
function restore(json) {
  const need = ok => { if (!ok) throw new Error('这不是有效的绩效备份文件，或文件已损坏。'); };
  const str = v => typeof v === 'string', obj = v => !!v && typeof v === 'object' && !Array.isArray(v), opt = v => v == null || isNum(v);
  const unique = a => new Set(a).size === a.length;
  const rules = r => {
    need(obj(r) && Array.isArray(r.people) && Array.isArray(r.forms) && obj(r.settings));
    need(r.people.every(p => obj(p) && [p.id, p.no, p.name, p.dept, p.post].every(str)) && unique(r.people.map(p => p.id)));
    need(r.forms.every(f => obj(f) && str(f.post) && Array.isArray(f.items) && unique(f.items.map(i => i && i.id)) && f.items.every(i => obj(i) && str(i.id) && str(i.name) && opt(i.weight) && opt(i.target) && ['auto', 'manual'].includes(i.mode) && ['high', 'low'].includes(i.better))));
    need(Array.isArray(r.settings.grades) && r.settings.grades.length && r.settings.grades.every(g => obj(g) && str(g.name)) && !checkSettings(r.settings).length);
  };
  let s; try { s = JSON.parse(json); } catch (e) { need(false); }
  need(obj(s) && s.app === 'perf-review' && s.version === 1 && Array.isArray(s.periods)); rules(s);
  need(unique(s.periods.map(p => p && p.id)));
  for (const p of s.periods) {
    need(obj(p) && str(p.id) && PERIOD.test(p.id) && typeof p.locked === 'boolean' && obj(p.skip) && obj(p.values));
    need(Object.values(p.values).every(v => obj(v) && Object.values(v).every(opt)));
    if (p.rules !== undefined) rules(p.rules); else need(!p.locked);
  }
  return s;
}
const api = { emptyState, uid, parseNum, checkForm, checkSettings, scoreItem, evaluate, statusText, lock, unlock, useCurrent, history, importPeople, importActuals, summaryBook, slipBook, templateBook, backup, restore, periodName, typeOf, formFor, MODE, PERIOD };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.PerfCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
