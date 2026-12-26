const fs = require('fs'), path = require('path'), at = p => path.join(__dirname, p);
const js = p => fs.readFileSync(at(p), 'utf8').replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
const PARTS = { '/*XLSX*/': 'node_modules/@e965/xlsx/dist/xlsx.full.min.js', '/*CORE*/': 'src/core.js', '/*PERF*/': 'src/perf-core.js' };
for (const [src, out] of [['src/app.html', '表格整理.html'], ['src/perf.html', '绩效考核.html']]) {
  let html = fs.readFileSync(at(src), 'utf8');
  for (const mark in PARTS) html = html.replace(mark, () => js(PARTS[mark]));
  fs.writeFileSync(at(out), html);
}
