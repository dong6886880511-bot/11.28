# 甲线 API 与联调

本机免 Docker 基座为 `http://127.0.0.1:8502`，REST 在 `http://127.0.0.1:5055/api`。甲线静态页面运行在 `http://127.0.0.1:8080/`，浏览器从同一台演示机访问两个服务。从仓库根目录用 Python 运行静态页：

python -m http.server 8080 --bind 127.0.0.1 --directory study-buddy

| 路由 | 用途 |
| --- | --- |
| GET /api/notebooks | 查笔记本。 |
| GET /api/sources?notebook_id=… | 列出已添加的资料。 |
| GET /api/sources/{source_id} | 读取资料标题和 full_text。 |
| GET /api/models/defaults，GET /api/models | 确认默认生成模型属于 DeepSeek。 |
| GET /api/transformations，POST /api/transformations | 查找或登记「学习搭子 · 知识点整理」模板。 |
| POST /api/transformations/execute | 使用 transformation_id、input_text 和 DeepSeek 的 model_id 执行模板。output 是 JSON 字符串，甲校验引文与资料原文一致。 |

一次整理最多分析前 24,000 字符。引文定位到实际文本片段，页码字段保留为 null。模板和生成使用基座已有的 DeepSeek 凭据。

## 甲乙边界

- `index.html` 按 `app-state.js → home.js → quiz.js → focus.js` 的顺序引入，并提供 `data-buddy-home`、`data-buddy-quiz`、`data-buddy-focus`。这些脚本由乙维护。甲只调 `AppState.get()` 读取薄弱清单。
- 甲使用单独的 `buddy_alpha_calendar_v1_live`、`buddy_alpha_calendar_v1_demo` 存排程、讲义提纲和活动。乙的原字段保持现有定义。
- 计划更新发送 `buddy:alpha-plan`。detail 为 `{ tasks: [{date, items: [{knowledge_point, task, done}]}], exam: {subject, date} }`。整理更新发送 `buddy:alpha-points`，detail 为 `{ knowledge_points: [{name, points, source: {quote, page}}] }`。乙确认后由乙负责接收并写入共享状态。合并前用日历内任务卡验证改期。
- 甲接收 `buddy:reschedule-request`、`buddy:open-quiz` 和 `buddy:open-focus`。日历里保留稳定任务 ID 和起止分钟，作为甲内部分配时间的依据。

## 演示验收

1. 点「载入 10 分钟演示」，看 12 月 1 日 19:00–19:30 的复习。先下载 `demo/conflict.ics`，在固定活动区导入，同一文件可重复导入核对去重。CSV 样例为 `demo/conflict.csv`，周一选 2026-11-30。
2. 看到「临时班会」重叠 20 分钟。点任务的「我只剩 10 分钟」，预览显示 12 月 1 日 19:20–19:30 回看讲义，12 月 2 日再安排 20 分钟复练。
3. 先取消，确认原任务留下。再次打开并确认，刷新后检查两项新任务仍在、冲突消失，打开今日任务的讲义原文。
4. 退出演示后，可用 Open Notebook 上传的真实资料生成提纲。甲乙均合入 `main` 后，以 `main` 为准检查乙的首页和自测挂载。
