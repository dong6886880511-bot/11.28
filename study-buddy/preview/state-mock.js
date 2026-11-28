/* ============================================================
 * 临时状态层（乙线本地预览用）
 * 甲接管后请用 app-state.js 替换本文件，接口保持一致：
 *   AppState.get()            读取快照（返回副本，不要原地改）
 *   AppState.update(fn)       以最新状态为基准修改后落盘并通知
 *   AppState.subscribe(cb)    订阅变更，cb(snapshot)
 * 共享字段严格按简报：knowledge_points / 今日任务 / 薄弱清单 / 专注记录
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
})(window);
