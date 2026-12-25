(function (root) {
'use strict';
const C = typeof module !== 'undefined' && module.exports ? require('./core.js') : root.TableCore;
const key = C.headKey, blank = c => key(c) === '';
const NAME = /^(员工|职工|人员)?(姓名|名字|名称)$|^(员工|职工)$|^name$/;
const INFO = /^(员工|职工|人事)?(工号|编号|部门|班组|岗位|月份)$/;
const TOTAL = /^(合计|总计|小计|总和)[:：]?$/;
const WEEK = /^(星期|周)?[一二三四五六日天]$/;
const DAY = /^(\d{1,2}[月/.-])?(0?[1-9]|[12]\d|3[01])[日号]?(\(?(星期|周)?[一二三四五六日]\)?)?$/;
const FULL = /^(√|✓|✔|☑|出勤|勤|上班|正常|全天|p)$/, HALF = /^(半天|半|出勤半天|0\.5天)$/, NONE = /^(×|✗|✘|x|-+|—+|\/|休|休息|旷工|旷|缺勤|缺卡|事假|病假|年假|请假|假|o|○)$/;

const isDay = c => !blank(c) && (DAY.test(key(c)) || !!C.parseDate(c));
/* 越靠前越可信；“应出勤”“出勤率”“工时”不是实际出勤天数 */
function totalRank(h) {
  h = key(h);
  if (!/出勤/.test(h) || /应|率|缺|未|加班|时|计划|标准/.test(h)) return 0;
  if (/实(际)?出勤/.test(h)) return 3;
  if (/出勤(总)?(天数|日数|合计)/.test(h)) return 2;
  return /^(出勤|总出勤|合计出勤)(\(?天\)?)?$/.test(h) ? 1 : 0;
}
/* 返回列号（从 0 数），找不到是 -1；start 是第一行数据的下标 */
function detect(t, headerRow) {
  const g = t.grid;
  let h = headerRow ? headerRow - 1 : g.slice(0, 15).findIndex(r => r.some(c => NAME.test(key(c))));
  if (h < 0) h = t.headerRow - 1;
  const head = g[h] || [], next = g[h + 1] || [], name = head.findIndex(c => NAME.test(key(c)));
  const sub = name >= 0 && blank(next[name]) ? next : [];
  const daysIn = r => r.flatMap((c, i) => isDay(c) ? [i] : []);
  const a = daysIn(head), b = daysIn(sub);
  let days = b.length > a.length ? b : a;
  if (days.length < 5) days = [];
  let total = -1, best = 0;
  for (const r of [head, sub]) r.forEach((c, i) => { const k = totalRank(c); if (k > best) { best = k; total = i; } });
  const filled = sub.filter(c => !blank(c));
  const isHead = filled.length > 0 && (days === b || sub.some(c => totalRank(c)) || filled.every(c => WEEK.test(key(c))));
  const cols = head.map((c, i) => [C.show(c), blank(sub[i]) || !isHead ? '' : C.show(sub[i])].filter(Boolean).join(' ').trim());
  return { header: h, start: h + (isHead ? 2 : 1), name, total, days, cols, info: head.flatMap((c, i) => i !== name && INFO.test(key(c)) ? [i] : []) };
}
function markOf(c) {
  const times = key(c).match(/\d{1,2}:\d{2}/g);
  return times ? (times.length > 1 ? '打卡时间' : '只有一次打卡') : key(c);
}
function defaultWeight(m) {
  if (FULL.test(m) || m === '打卡时间') return 1;
  if (HALF.test(m)) return 0.5;
  if (NONE.test(m)) return 0;
  const n = C.parseNumber(m);
  return n !== null && n >= 0 && n <= 1 ? n : null;
}
function people(t, l) {
  const out = [];
  for (let r = l.start; r < t.grid.length; r++) {
    const row = t.grid[r], first = row.find(c => !blank(c));
    if (first === undefined || TOTAL.test(key(first)) || TOTAL.test(key(row[l.name]))) continue;
    out.push({ row: r + 1, cells: row, name: C.show(row[l.name]).trim(), info: l.info.map(i => C.show(row[i])) });
  }
  return out;
}
function marks(t, l) {
  const n = new Map();
  for (const p of people(t, l)) for (const i of l.days) if (!blank(p.cells[i])) { const m = markOf(p.cells[i]); n.set(m, (n.get(m) || 0) + 1); }
  return [...n].sort((a, b) => b[1] - a[1]).map(([mark, count]) => { const w = defaultWeight(mark); return { mark, count, weight: w ?? 0, known: w !== null }; });
}
/* l.total >= 0 时看天数列，否则数每日记号 */
function pick(t, l, limit, weights = {}) {
  const low = [], unsure = [];
  let checked = 0;
  for (const p of people(t, l)) {
    const x = { name: p.name, info: p.info, row: p.row };
    const no = (value, why) => unsure.push({ ...x, value, why });
    let days;
    if (l.total >= 0) {
      const c = p.cells[l.total];
      days = blank(c) ? null : C.parseNumber(typeof c === 'string' ? c.replace(/\s*天\s*$/, '') : c);
      if (days === null) { no(C.show(c), blank(c) ? '出勤天数是空的' : '出勤天数不是数字'); continue; }
    } else {
      const ms = l.days.map(i => p.cells[i]).filter(c => !blank(c)).map(markOf);
      if (!ms.length) { no('', '整行没有考勤记号'); continue; }
      days = +ms.reduce((s, m) => s + (Object.hasOwn(weights, m) ? weights[m] : defaultWeight(m) ?? 0), 0).toFixed(4);
    }
    if (!p.name) { no(String(days), '没有姓名'); continue; }
    checked++;
    if (days < limit) low.push({ ...x, days, short: +(limit - days).toFixed(4) });
  }
  return { low, unsure, checked };
}
const api = { detect, marks, pick };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.Attendance = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
