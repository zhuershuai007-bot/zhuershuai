(function (root) {
'use strict';
const SPACE = /[ \t\u00a0\u3000\u200b\ufeff]+/g;
const TOTAL = /^(合计|总计|小计|总和|合计金额|total|subtotal|grandtotal)[:：]?$/i;
const ID_HEADER = /号|编码|代码|条码|电话|手机|身份证|邮编|卡|(^|[^a-z])(id|sku|code)([^a-z]|$)/i;
const pad = n => String(n).padStart(2, '0');
const blank = c => c == null || (typeof c === 'string' && c.replace(SPACE, '').trim() === '');
const isDate = c => c != null && typeof c === 'object';
const show = c => c == null ? '' : isDate(c) ? c.date + (c.time ? ' ' + c.time : '') : String(c);
const clean = s => s.replace(SPACE, ' ').trim();
const headKey = s => show(s).normalize('NFKC').replace(/\s|\u200b|\ufeff/g, '').toLowerCase();
const colLetter = n => { let s = ''; for (n++; n; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + (n - 1) % 26) + s; return s; };

function makeDate(y, m, d, t) {
  y = +y; m = +m; d = +d;
  const x = new Date(Date.UTC(y, m - 1, d));
  if (y < 1900 || y > 2199 || x.getUTCMonth() !== m - 1 || x.getUTCDate() !== d) return null;
  let time = '';
  if (t) {
    const p = t.split(':').map(Number);
    if (p[0] > 23 || p[1] > 59 || (p[2] || 0) > 59) return null;
    time = [p[0], p[1], p[2] || 0].map(pad).join(':');
  }
  return { date: `${y}-${pad(m)}-${pad(d)}`, time };
}
const TIME = '(?:[ T]*(\\d{1,2}:\\d{1,2}(?::\\d{1,2})?)(?:\\.\\d+)?)?$';
const YMD = new RegExp('^(\\d{4})\\s*[-/.年]\\s*(\\d{1,2})\\s*[-/.月]\\s*(\\d{1,2})(?:\\s*日|(?=[ T]|$))' + TIME);
const XXY = new RegExp('^(\\d{1,2})[-/.](\\d{1,2})[-/.](\\d{4})(?=[ T]|$)' + TIME);
/* 只返回确定的日期；日/月分不清时返回 null */
function parseDate(v) {
  if (isDate(v)) return v;
  if (v == null) return null;
  const s = clean(String(v).normalize('NFKC'));
  let m = YMD.exec(s);
  if (m) return makeDate(m[1], m[2], m[3], m[4]);
  if ((m = /^((?:19|20)\d{2})(\d{2})(\d{2})$/.exec(s))) return makeDate(m[1], m[2], m[3]);
  if ((m = XXY.exec(s))) {
    const a = +m[1], b = +m[2];
    if (a > 12 && b <= 12) return makeDate(m[3], b, a, m[4]);
    if (b > 12 || a === b) return makeDate(m[3], a, b, m[4]);
  }
  return null;
}
function parseNumber(v) {
  if (typeof v === 'number') return v;
  if (typeof v !== 'string') return null;
  let s = v.normalize('NFKC').replace(/[\s\u200b\ufeff]/g, ''), neg = false;
  const p = /^\(([^-+].*)\)$/.exec(s);
  if (p) { neg = true; s = p[1]; }
  s = s.replace(/^([-+]?)[¥￥]/, '$1').replace(/元$/, '');
  if (!/^[-+]?(\d+|\d{1,3}(,\d{3})+)(\.\d+)?$/.test(s)) return null;
  s = s.replace(/,/g, '');
  const digits = s.replace(/^[-+]/, '');
  if (/^0\d/.test(digits) || digits.replace('.', '').replace(/^0+/, '').length > 15) return null;
  return neg ? -s : +s;
}

function guessHeader(grid) {
  const top = grid.slice(0, 15), fill = r => r.filter(c => !blank(c)).length;
  const max = Math.max(0, ...top.map(fill));
  const i = top.findIndex(r => fill(r) >= Math.max(1, max * 0.6));
  return i < 0 ? 1 : i + 1;
}
function decode(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch (e) { return new TextDecoder('gb18030').decode(bytes); }
}
/* 读取文件，每个有内容的工作表返回一张表；grid 与原表行号一一对应 */
function readFile(XLSX, bytes, name) {
  const binary = (bytes[0] === 0x50 && bytes[1] === 0x4b) || (bytes[0] === 0xd0 && bytes[1] === 0xcf);
  const o = { cellNF: true, cellFormula: true, cellHTML: false, raw: !binary };
  const wb = binary ? XLSX.read(bytes, { ...o, type: 'array' }) : XLSX.read(decode(bytes), { ...o, type: 'string' });
  const props = (wb.Workbook && wb.Workbook.WBProps) || {}, meta = (wb.Workbook && wb.Workbook.Sheets) || [];
  const out = [];
  wb.SheetNames.forEach((sn, si) => {
    const ws = wb.Sheets[sn];
    if (!ws || !ws['!ref']) return;
    const cells = [], notes = [], formats = {}, percent = new Set();
    let maxR = -1, maxC = -1;
    for (const a in ws) {
      if (a[0] === '!') continue;
      const c = ws[a], p = XLSX.utils.decode_cell(a);
      let v = c.v;
      if (c.t === 'e') {
        v = c.w || '#错误';
        notes.push({ type: '公式错误', row: p.r + 1, col: p.c, value: v, message: '原表里这格就是错误值' });
      } else if (v === undefined) {
        if (c.f) notes.push({ type: '公式没有结果', row: p.r + 1, col: p.c, value: '=' + c.f, message: '请用 Excel 打开原文件并保存一次再导入' });
        continue;
      } else if (c.t === 'b') v = v ? '是' : '否';
      else if (c.t === 'n' && c.z && XLSX.SSF.is_date(c.z)) {
        const d = v >= 1 || props.date1904 ? XLSX.SSF.parse_date_code(v, { date1904: !!props.date1904 }) : null;
        const made = d && makeDate(d.y, d.m, d.d, d.H || d.M || d.S ? `${d.H}:${d.M}:${d.S}` : '');
        v = made || c.w || XLSX.SSF.format(c.z, v);
      } else if (c.t === 'n' && c.z && /%/.test(c.z)) { formats[p.c] = c.z; percent.add(p.r + ',' + p.c); }
      if (blank(v)) continue;
      cells.push([p.r, p.c, v]);
      if (p.r > maxR) maxR = p.r;
      if (p.c > maxC) maxC = p.c;
    }
    if (!cells.length) return;
    const grid = Array.from({ length: maxR + 1 }, () => new Array(maxC + 1).fill(null));
    for (const [r, c, v] of cells) grid[r][c] = v;
    out.push({ name: binary && wb.SheetNames.length > 1 ? `${name} / ${sn}` : name, grid, notes, formats, percent,
      merges: (ws['!merges'] || []).map(m => ({ s: m.s.r, e: m.e.r })),
      hidden: !!(meta[si] && meta[si].Hidden), headerRow: guessHeader(grid) });
  });
  return out;
}

function headersOf(t) {
  const seen = new Set(), row = t.grid[t.headerRow - 1] || [];
  return row.map((h, c) => {
    if (blank(h)) {
      let used = false;
      for (let r = t.headerRow; r < t.grid.length && !used; r++) used = !blank(t.grid[r][c]);
      if (!used) return null;
    }
    const base = blank(h) ? '未命名列' + colLetter(c) : clean(show(h).replace(/[\r\n]+/g, ''));
    let s = base;
    for (let n = 2; seen.has(headKey(s)); n++) s = `${base}(${n})`;
    seen.add(headKey(s));
    return s;
  });
}
const dateShape = s => typeof s === 'string' && XXY.test(clean(s.normalize('NFKC')));

function guessType(header, cells) {
  let n = 0, d = 0, num = 0, id = 0;
  for (const c of cells) {
    if (blank(c)) continue;
    n++;
    const compact = typeof c === 'number' || /^\s*\d{8}\s*$/.test(show(c));
    if (isDate(c) || dateShape(c) || ((!compact || /日期|date/i.test(header)) && parseDate(c))) d++;
    if (parseNumber(c) !== null) num++;
    else if (typeof c === 'string' && /^\d+$/.test(clean(c))) id++;
  }
  if (!n) return 'text';
  if (d / n >= 0.5) return 'date';
  if (num / n >= 0.5 && !id && !ID_HEADER.test(header)) return 'number';
  return 'text';
}

function process(tables, opts) {
  const issues = [], headers = [], index = new Map(), formats = {};
  const stats = { input: 0, empty: 0, dup: 0, totals: 0 };
  const add = (type, source, row, column, value, message) => issues.push({ type, source, row, column, value: show(value), message });
  let recs = [];
  const maps = tables.map((t, ti) => {
    const map = headersOf(t).map((h, c) => {
      if (h === null) return -1;
      const k = headKey(h);
      if (!index.has(k)) { index.set(k, headers.length); headers.push(h); }
      const i = index.get(k);
      if (t.formats[c] && !formats[headers[i]]) formats[headers[i]] = t.formats[c];
      return i;
    });
    const above = t.grid.slice(0, t.headerRow - 1).flat().filter(c => !blank(c));
    if (above.length) add('表头上方内容', t.name, 1, '', above.slice(0, 3).map(show).join(' '), `第 ${t.headerRow} 行被当作表头，上方内容不会进入结果`);
    if (t.merges.some(m => m.e >= t.headerRow && m.e > m.s))
      add('合并单元格', t.name, '', '', '', '数据里有上下合并的单元格，只有第一行有值，其余行是空的');
    for (const n of t.notes) if (n.row > t.headerRow) add(n.type, t.name, n.row, map[n.col] >= 0 ? headers[map[n.col]] : colLetter(n.col) + ' 列', n.value, n.message);
    for (let r = t.headerRow; r < t.grid.length; r++) recs.push({ ti, row: r + 1, src: t.grid[r], map });
    return map;
  });
  stats.input = recs.length;
  for (const r of recs) {
    r.cells = new Array(headers.length).fill(null);
    r.src.forEach((c, i) => { if (r.map[i] >= 0 && c != null) r.cells[r.map[i]] = opts.trim && typeof c === 'string' ? clean(c) : c; });
  }
  if (opts.merge && tables.length > 1) tables.forEach((t, ti) => {
    const have = new Set(maps[ti]);
    headers.forEach((h, i) => { if (!have.has(i)) add('列对不上', t.name, '', h, '', '这个文件没有这一列，结果里留空'); });
  });
  if (opts.dropEmpty) recs = recs.filter(r => !r.cells.every(blank) || (stats.empty++, false));
  recs = recs.filter(r => {
    const first = r.cells.find(c => !blank(c));
    if (typeof first !== 'string' || !TOTAL.test(first.replace(/\s/g, ''))) return true;
    stats.totals++;
    add(opts.dropTotals ? '已排除合计行' : '疑似合计行', tables[r.ti].name, r.row, '',
      r.cells.filter(c => !blank(c)).slice(0, 4).map(show).join(' | '),
      opts.dropTotals ? '没有放进结果' : '会让汇总重复计算，可勾选“排除合计行”');
    return !opts.dropTotals;
  });

  const types = {};
  headers.forEach((h, i) => {
    const type = types[h] = (opts.types && opts.types[h]) || guessType(h, recs.map(r => r.cells[i]));
    if (!opts.normalize || type === 'text') return;
    for (const r of recs) {
      const c = r.cells[i];
      if (blank(c)) continue;
      const v = type === 'date' ? parseDate(c) : parseNumber(c);
      if (v !== null) r.cells[i] = v;
      else if (type === 'date') add('认不出的日期', tables[r.ti].name, r.row, h, c, dateShape(c) ? '分不清月和日，保留原样' : '保留原样');
      else add('认不出的数字', tables[r.ti].name, r.row, h, c, '保留原样');
    }
  });

  if (opts.dedupe) {
    const seen = new Map();
    recs = recs.filter(r => {
      if (r.cells.every(blank)) return true;
      const k = (opts.merge ? '' : r.ti) + JSON.stringify(r.cells);
      const f = seen.get(k);
      if (!f) { seen.set(k, r); return true; }
      stats.dup++;
      add('已删重复行', tables[r.ti].name, r.row, '', r.cells.filter(c => !blank(c)).slice(0, 4).map(show).join(' | '), `与 ${tables[f.ti].name} 第 ${f.row} 行完全相同`);
      return false;
    });
  }

  let summary = null;
  const s = opts.summary;
  if (s && s.group && tables.length) {
    const find = h => {
      const i = index.get(headKey(h));
      if (i === undefined) add('找不到列', '', '', h, '', '汇总用到的列在当前表格里不存在');
      return i;
    };
    const g = find(s.group), sums = (s.sums || []).map(find).filter(i => i !== undefined);
    if (g !== undefined) {
      const dated = types[headers[g]] === 'date', month = s.byMonth && dated, groups = new Map();
      const total = { n: 0, v: sums.map(() => 0) };
      for (const r of recs) {
        if (r.cells.every(blank)) continue;
        const c = r.cells[g], d = dated ? parseDate(c) : null;
        const k = blank(c) ? '（空白）' : d ? (month ? d.date.slice(0, 7) : d.date) : clean(show(c));
        if (!groups.has(k)) groups.set(k, { n: 0, v: sums.map(() => 0), blank: blank(c) });
        const x = groups.get(k);
        x.n++; total.n++;
        sums.forEach((i, j) => {
          const v = parseNumber(r.cells[i]);
          if (v !== null) { x.v[j] += v; total.v[j] += v; }
          else if (!blank(r.cells[i])) add('没算进合计', tables[r.ti].name, r.row, headers[i], r.cells[i], '不是数字，汇总时跳过了');
        });
      }
      const line = (k, x) => [k, x.n, ...x.v.map(n => +n.toPrecision(14))];
      const list = [...groups].sort((a, b) => a[1].blank - b[1].blank || a[0].localeCompare(b[0], 'zh-CN', { numeric: true }));
      summary = { headers: [headers[g] + (month ? '（月）' : ''), '行数', ...sums.map(i => headers[i] + ' 合计')],
        rows: [...list.map(([k, x]) => line(k, x)), line('总计', total)] };
    }
  }

  const src = opts.source && tables.length ? ['来源', '原行号'] : [];
  const row = (r, idx) => [...idx.map(i => r.cells[i]), ...(src.length ? [tables[r.ti].name, r.row] : [])];
  const all = headers.map((_, i) => i), rows = recs.map(r => row(r, all));
  const sheets = opts.merge || tables.length < 2 ? [{ name: '整理结果', headers: [...headers, ...src], rows }]
    : tables.map((t, ti) => {
      const own = all.filter(i => maps[ti].includes(i));
      return { name: t.name, headers: [...own.map(i => headers[i]), ...src], rows: recs.filter(r => r.ti === ti).map(r => row(r, own)) };
    });
  return { headers: [...headers, ...src], columns: headers, rows, sheets, summary, issues, stats, types, formats };
}

function toWorkbook(XLSX, res) {
  const wb = XLSX.utils.book_new(), used = new Set();
  const width = s => [...String(s)].reduce((a, ch) => a + (ch.charCodeAt(0) > 255 ? 2 : 1), 0);
  const put = (name, headers, rows) => {
    const base = name.replace(/\.(xlsx|xlsm|xls|csv|txt)(?= |$)/gi, '').replace(/[\\/?*[\]:']/g, ' ').trim() || '表';
    let n = base.slice(0, 31);
    for (let i = 2; used.has(n.toLowerCase()); i++) n = base.slice(0, 26) + `(${i})`;
    used.add(n.toLowerCase());
    const ws = {}, widths = headers.map(width);
    const set = (r, c, cell) => { ws[XLSX.utils.encode_cell({ r, c })] = cell; };
    headers.forEach((h, c) => set(0, c, { t: 's', v: h }));
    rows.forEach((row, r) => row.forEach((v, c) => {
      if (v == null || v === '') return;
      if (r < 500) widths[c] = Math.max(widths[c], width(show(v)));
      if (typeof v === 'number') set(r + 1, c, res.formats[headers[c]] ? { t: 'n', v, z: res.formats[headers[c]] } : { t: 'n', v });
      else if (isDate(v) && v.date >= '1900-03-01') {
        const serial = (Date.parse(v.date + 'T' + (v.time || '00:00:00') + 'Z') - Date.UTC(1899, 11, 30)) / 864e5;
        set(r + 1, c, { t: 'n', v: serial, z: v.time ? 'yyyy-mm-dd hh:mm:ss' : 'yyyy-mm-dd' });
      } else set(r + 1, c, { t: 's', v: show(v) });
    }));
    ws['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: rows.length, c: Math.max(0, headers.length - 1) } });
    ws['!cols'] = widths.map(w => ({ wch: Math.min(40, w + 2) }));
    XLSX.utils.book_append_sheet(wb, ws, n);
  };
  res.sheets.forEach(s => put(s.name, s.headers, s.rows));
  if (res.summary) put('分类汇总', res.summary.headers, res.summary.rows);
  if (res.issues.length) put('提醒', ['类型', '文件', '原行号', '列', '原内容', '说明'],
    res.issues.map(i => [i.type, i.source, i.row, i.column, i.value, i.message]));
  return wb;
}
const api = { readFile, process, toWorkbook, parseDate, parseNumber, show, headKey, headersOf };
if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.TableCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
