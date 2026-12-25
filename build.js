const fs = require('fs'), path = require('path'), at = p => path.join(__dirname, p);
const js = p => fs.readFileSync(at(p), 'utf8').replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
for (const [page, out] of [['src/app.html', '表格整理.html'], ['src/attendance.html', '考勤筛选.html']]) {
  const html = fs.readFileSync(at(page), 'utf8')
    .replace('/*XLSX*/', () => js('node_modules/@e965/xlsx/dist/xlsx.full.min.js'))
    .replace('/*CORE*/', () => js('src/core.js'))
    .replace('/*ATTENDANCE*/', () => js('src/attendance.js'));
  fs.writeFileSync(at(out), html);
}
