/* ============================================================
 * 学习搭子 · 全局状态层（乙线转正版，2026-11-28）
 * 由乙维护；甲按本结构只读对接，改字段需先在共享 Issue 确认
 *
 * 接口：
 *   AppState.get()            读取快照（副本，不要原地改）
 *   AppState.update(fn)       以最新状态为基准修改后落盘并通知
 *   AppState.subscribe(cb)    订阅变更
 *   AppState.resetDemo()      重置演示数据（联调/彩排用）
 *
 * 字段只用简报定版结构：
 *   points         knowledge_points：[{name, points[], source:{quote, page}}]
 *   tasks          今日任务：[{date, items:[{knowledge_point, task, done}]}]
 *   weak           薄弱清单：[{knowledge_point, status, wrong_count}]
 *   focus_records  专注记录：[{date, minutes, knowledge_point}]
 * 另含演示所需的 demoDate / exam（页面倒计时与日期展示）
 * ============================================================ */
(function (global) {
  const STORAGE_KEY = "buddy_app_state_v1";
  const DEMO_DATE = "2026-12-01";

  // 演示状态：12-01 晚被活动挤占后，只剩 10 分钟阅读，练习顺延到 12-02
  function seedState() {
    return {
      demoDate: DEMO_DATE,
      exam: { subject: "线性代数 · 期中复习", date: "2026-12-05" },
      points: [],
      tasks: [
        {
          date: "2026-12-01",
          items: [
            {
              knowledge_point: "矩阵初等行变换对行列式的影响",
              task: "看讲义原文 10 分钟（19:20–19:30）",
              done: false,
            },
          ],
        },
        {
          date: "2026-12-02",
          items: [
            {
              knowledge_point: "矩阵初等行变换对行列式的影响",
              task: "练习 3 题：交换两行后的行列式（20 分钟）",
              done: false,
            },
          ],
        },
      ],
      weak: [],
      focus_records: [],
    };
  }

  function clone(v) {
    return JSON.parse(JSON.stringify(v));
  }

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return seedState();
      const data = JSON.parse(raw);
      // 演示日期固定，避免电脑日期变化影响演示
      data.demoDate = DEMO_DATE;
      return data;
    } catch (e) {
      return seedState();
    }
  }

  let state = load();
  const listeners = [];

  function persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      console.warn("[AppState] 保存失败：", e.message);
    }
  }

  persist();

  global.AppState = {
    get() {
      return clone(state);
    },
    update(mutator) {
      const draft = clone(state); // 以最新状态为基准，不缓存旧对象覆盖
      mutator(draft);
      state = draft;
      persist();
      const snap = clone(state);
      listeners.forEach((cb) => {
        try {
          cb(snap);
        } catch (e) {
          console.error("[AppState] 订阅回调异常：", e);
        }
      });
      return snap;
    },
    subscribe(cb) {
      listeners.push(cb);
      return () => {
        const i = listeners.indexOf(cb);
        if (i >= 0) listeners.splice(i, 1);
      };
    },
    resetDemo() {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem("buddy_quiz_attempts_v1");
      localStorage.removeItem("buddy_focus_runtime_v1");
      state = seedState();
      persist();
      const snap = clone(state);
      listeners.forEach((cb) => cb(snap));
    },
    demoDate: DEMO_DATE,
  };

  // 加载乙线面板样式（方格卡片布局），路径相对 app-state.js 解析
  (function ensureBuddyUI() {
    if (document.getElementById("buddy-ui-css")) return;
    const own = [...document.scripts].find((s) => /app-state\.js/.test(s.src));
    const link = document.createElement("link");
    link.id = "buddy-ui-css";
    link.rel = "stylesheet";
    link.href = own ? new URL("buddy-ui.css", own.src).href : "buddy-ui.css";
    document.head.append(link);
  })();

  // 接收甲线排程：沿用现有 tasks/exam 字段，保留本机已勾选的完成状态
  document.addEventListener("buddy:alpha-plan", (event) => {
    const detail = event.detail || {};
    if (!Array.isArray(detail.tasks)) return;
    global.AppState.update((draft) => {
      // 甲线页面初始化时会带着空排程广播一次，不覆盖已有任务
      if (detail.tasks.length === 0 && (draft.tasks || []).length > 0) return;
      const doneMap = new Map();
      // 同一天可能有同知识点的多项任务，用「日期＋知识点＋任务文案」区分
      const taskKey = (date, item) => date + "|" + item.knowledge_point + "|" + item.task;
      (draft.tasks || []).forEach((day) => {
        (day.items || []).forEach((item) => {
          doneMap.set(taskKey(day.date, item), !!item.done);
        });
      });
      draft.tasks = detail.tasks.map((day) => ({
        date: day.date,
        items: (day.items || []).map((item) => ({
          knowledge_point: item.knowledge_point,
          task: item.task,
          // 本机已勾选的不被再次同步覆盖
          done: doneMap.get(taskKey(day.date, item)) || !!item.done,
        })),
      }));
      if (detail.exam && detail.exam.date) {
        draft.exam = {
          subject: detail.exam.subject || draft.exam.subject,
          date: detail.exam.date,
        };
      }
    });
  });

  // 接收甲线提纲：写入 points，供自测与错题卡读取出处
  document.addEventListener("buddy:alpha-points", (event) => {
    const list = event.detail && event.detail.knowledge_points;
    if (!Array.isArray(list)) return;
    global.AppState.update((draft) => {
      // 同理：甲线初始化时会广播空提纲，不覆盖已同步的内容
      if (list.length === 0 && (draft.points || []).length > 0) return;
      draft.points = list.map((p) => {
        const item = { name: p.name, points: [...(p.points || [])] };
        if (p.source) item.source = { ...p.source };
        return item;
      });
    });
  });
})(window);
