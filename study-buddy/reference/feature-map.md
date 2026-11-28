# Feature Map · AI 学习搭子

> 沟通时只用「中文名 / 英文标识」，不再用「左边那个按钮」这类描述。
> 状态：静态页完成 = 只有界面与示例数据；已接通 = 逻辑、持久化可用。

## 页面

| 中文名 | 英文标识 | 路由 | 状态 |
| --- | --- | --- | --- |
| 首页（今日任务卡） | TodayHome | /index.html | 静态页完成（待逻辑） |
| 整理页 | OrganizePage | /organize.html | 静态页完成（待逻辑） |
| 计划页 | PlanPage | /plan.html | 静态页完成（待逻辑） |
| 自测页 | QuizPage | /quiz.html | 静态页完成（待逻辑） |
| 专注页 | FocusPage | /focus.html | 静态页完成（待逻辑） |

## 首页 · TodayHome 组件

| 中文名 | 英文标识 | 状态 |
| --- | --- | --- |
| 考试倒计时条 | ExamCountdown | 静态页完成 |
| 今日任务卡 | TodayTaskCard | 静态页完成 |
| 任务条目（可勾选） | TodayTaskItem | 静态页完成 |
| 薄弱提醒卡 | WeakReminder | 静态页完成 |
| 今日专注卡 | FocusSummary | 静态页完成 |
| 闭环示意条 | LoopStrip | 静态页完成 |

## 整理页 · OrganizePage 组件

| 中文名 | 英文标识 | 状态 |
| --- | --- | --- |
| 输入方式切换 | SourceTabs | 静态页完成 |
| 笔记文本输入 | NoteTextInput | 静态页完成 |
| 文件上传区 | MaterialUpload | 静态页完成 |
| 拍照识别区 | PhotoOcrZone | 静态页完成 |
| 整理按钮 | OrganizeButton | 静态页完成 |
| 知识点分组输出 | KnowledgeGroup | 静态页完成 |

## 计划页 · PlanPage 组件

| 中文名 | 英文标识 | 状态 |
| --- | --- | --- |
| 冲突提醒条 | ConflictBar | 静态页完成 |
| 考试日期设置 | ExamDateForm | 静态页完成 |
| 日历导入 | CalendarImport | 静态页完成 |
| 阶段复习计划 | StageTimeline | 静态页完成 |
| 阶段知识点标签 | StageChip | 静态页完成 |

## 自测页 · QuizPage 组件

| 中文名 | 英文标识 | 状态 |
| --- | --- | --- |
| 薄弱清单 | WeakList | 静态页完成 |
| 薄弱条目 | WeakListItem | 静态页完成 |
| 模拟卷题目卡 | QuizCard | 静态页完成 |
| 选项列表 | QuizOption | 静态页完成 |
| 答案与解析 | QuizAnswer | 静态页完成 |
| 举一反三组 | VariantGroup | 静态页完成 |
| 变式题卡 | VariantCard | 静态页完成 |

## 专注页 · FocusPage 组件

| 中文名 | 英文标识 | 状态 |
| --- | --- | --- |
| 番茄钟表盘 | TimerDial | 静态页完成 |
| 时长选择 | DurationPicker | 静态页完成 |
| 绑定知识点 | FocusBind | 静态页完成 |
| 控制按钮组 | TimerControls | 静态页完成 |
| 今日专注记录 | FocusLog | 静态页完成 |

## 接口（定版，字段不得自行更改，变更需两人确认）

见项目简报「数据接口」一节，本文件不重复定义；涉及以下结构时严格按简报字段名：
`knowledge_points`、`exam_date` + `stages`、`events`、`conflicts`、`date` + `items`、题目结构、薄弱清单条目、专注记录。
