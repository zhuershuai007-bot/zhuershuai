const fs = require('fs'), path = require('path'), at = p => path.join(__dirname, p);
const js = p => fs.readFileSync(at(p), 'utf8').replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
const html = fs.readFileSync(at('src/app.html'), 'utf8')
  .replace('/*XLSX*/', () => js('node_modules/@e965/xlsx/dist/xlsx.full.min.js'))
  .replace('/*CORE*/', () => js('src/core.js'));
fs.writeFileSync(at('表格整理.html'), html);
