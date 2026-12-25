# 表格整理工具 Implementation Plan
**Goal:** 离线单文件网页，合并/清洗/汇总/导出表格。 **Spec:** ../specs/2026-12-25-table-tidy-design.md
**Architecture:** src/core.js 纯逻辑（可在 node 测试）；src/app.html 界面；build.js 把 SheetJS 与 core 内嵌成 `表格整理.html`。

## Global Constraints
离线、不上传；原值不丢；认不出就标出，不猜。

## Review Focus（均有测试）
GBK 编码 CSV；表头上方有标题行；合计行导致重复计算；前导零/长编号；混合日期写法与歧义日期。

- [x] Task 1 core：`readFile(XLSX, bytes, name) -> tables`，`process(tables, opts) -> {headers, rows, sheets, summary, issues, stats}`，`toWorkbook(XLSX, result)`；先写 test/core.test.js
- [x] Task 2 界面 + build
- [x] Task 3 用 Playwright 从 file:// 打开，走完 拖入→整理→汇总→下载→方案复用
