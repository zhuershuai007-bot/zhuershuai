# 绩效考核 Implementation Plan
**Goal:** 离线单文件绩效考核网页。 **Spec:** ../specs/2026-12-26-performance-design.md
**Architecture:** src/perf-core.js 纯逻辑（node 可测），复用 src/core.js 读表；src/perf.html 界面；build.js 同时生成 `表格整理.html` 与 `绩效考核.html`。

## Global Constraints
离线、不上传；漏填不当 0；认不出就标出，不猜；锁定的考核期不受后续改动影响。

## Review Focus（均有测试）
重名员工；Excel 百分数与目标单位不同；越低越好且实际为 0；空白格覆盖已有数据；损坏的备份文件。

- [x] Task 1 core：先写 test/perf-core.test.js。`evaluate(state, periodId)`、`lock/unlock/useCurrent(state, periodId)`、`history(state, type)`、`importPeople(state, tables)`、`importActuals(state, periodId, tables)`、`summaryBook/slipBook/templateBook(XLSX, state, periodId)`、`restore(json)`
- [x] Task 2 界面 + build
- [x] Task 3 Playwright 从 file:// 走完 导入→设指标→打分→确认→导出→刷新→恢复备份
