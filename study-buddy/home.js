/* ============================================================
 * 乙线 · 首页今日任务卡 home.js
 * 挂载点：容器上加 data-buddy-home
 * 只读写全局状态，不直接改 localStorage；状态接口见 preview/state-mock.js
 * 对外事件：
 *   buddy:reschedule-request  交给甲的计划模块做改期预览
 *   buddy:open-quiz           跳到自测页并带入知识点
 * ============================================================ */
(function () {
  const root = document.querySelector("[data-buddy-home]");
  if (!root) return;
  root.classList.add("sb-ui");

  const CN_DAY = 24 * 60 * 60 * 1000;

  function daysBetween(fromStr, toStr) {
    const from = new Date(fromStr + "T00:00:00");
    const to = new Date(toStr + "T00:00:00");
    return Math.max(0, Math.round((to - from) / CN_DAY));
  }

  function todayTotal(state) {
    return (state.focus_records || [])
      .filter((r) => r.date === state.demoDate)
      .reduce((sum, r) => sum + Number(r.minutes || 0), 0);
  }

  function weakPending(state) {
    return (state.weak || []).filter((w) => w.status === "待攻克");
  }

  function tasksOf(state) {
    const group = (state.tasks || []).find((t) => t.date === state.demoDate);
    return group ? group.items : [];
  }

  function findPoint(state, name) {
    return (state.points || []).find((p) => p.name === name) || null;
  }

  // 读取状态后整体重绘（首屏与每次变更都走这里，避免各模块各存一份旧数据）
  function render(state) {
    const days = daysBetween(state.demoDate, state.exam.date);
    const tasks = tasksOf(state);
    const doneCount = tasks.filter((t) => t.done).length;
    const pending = weakPending(state);
    const minutes = todayTotal(state);

    root.innerHTML = `
      <div class="sb-countdown">
        <div class="sb-countdown-left">
          <div class="sb-countdown-num">${days}<small>天</small></div>
          <div>
            <b>距《${state.exam.subject}》考试</b>
            <p>考试日期 ${state.exam.date} · 演示日期 ${state.demoDate}</p>
          </div>
        </div>
        <div class="sb-countdown-mid">今晚只剩 10 分钟：先看原文，练习顺延到明晚</div>
        <div class="sb-countdown-side">今日任务<br><span>${tasks.length} 项 · 已完成 ${doneCount}</span></div>
      </div>

      <div class="sb-head">
        <div>
          <h2 class="sb-title">今天，只做这几件事</h2>
          <p class="sb-sub">勾选完成会写回 done 状态，刷新仍保留；勾选不会把知识点改成已攻克</p>
        </div>
        <button class="sb-btn" data-action="reschedule">我只剩 10 分钟</button>
      </div>

      <div class="sb-grid">
        <section class="sb-card">
          <div class="sb-card-head">
            <h3>今日任务卡 <span class="sb-chip sb-chip-primary">${state.demoDate}</span></h3>
            <span class="sb-muted">已完成 ${doneCount} / ${tasks.length}</span>
          </div>
          <div class="sb-task-list">
            ${tasks.length ? tasks.map(taskHtml).join("") : '<p class="sb-empty">今天没有任务</p>'}
          </div>
          <div class="sb-divider"></div>
          <p class="sb-hint">点任务标题可打开讲义出处；练习类任务会跳到自测页。</p>
        </section>

        <div class="sb-stack">
          <section class="sb-card">
            <div class="sb-card-head">
              <h3>薄弱提醒</h3>
              <span class="sb-chip sb-chip-danger">${pending.length} 个待攻克</span>
            </div>
            <div class="sb-stats">
              <div><div class="sb-stat-num">${pending.length}</div><div class="sb-muted">待攻克知识点</div></div>
              <div><div class="sb-stat-num">${(state.weak || []).length - pending.length}</div><div class="sb-muted">已攻克</div></div>
            </div>
            <div class="sb-divider"></div>
            <div class="sb-chips">
              ${
                pending.length
                  ? pending
                      .map(
                        (w) =>
                          `<span class="sb-chip sb-chip-danger">${w.knowledge_point} · 错 ${w.wrong_count} 次</span>`
                      )
                      .join("")
                  : '<span class="sb-hint">暂无薄弱知识点，去做一套自测试试</span>'
              }
            </div>
            <button class="sb-btn sb-btn-block" data-action="open-weak" style="margin-top:14px">查看薄弱清单</button>
          </section>

          <section class="sb-card">
            <div class="sb-card-head">
              <h3>今日专注</h3>
              <button class="sb-btn sb-btn-sm" data-action="open-focus">去专注</button>
            </div>
            <div class="sb-stats">
              <div><div class="sb-stat-num">${minutes}<span class="sb-unit"> 分钟</span></div><div class="sb-muted">累计专注 · ${(state.focus_records || []).filter((r) => r.date === state.demoDate).length} 段</div></div>
            </div>
            <div class="sb-divider"></div>
            <p class="sb-hint">专注结束会写一条记录（date / minutes / knowledge_point），这里只做汇总展示。</p>
          </section>
        </div>
      </div>
    `;

    root.querySelectorAll("[data-task-index]").forEach((el) => {
      el.addEventListener("click", () => {
        const idx = Number(el.getAttribute("data-task-index"));
        const item = tasksOf(AppState.get())[idx];
        if (item) openSource(item);
      });
    });

    root.querySelectorAll("[data-toggle-index]").forEach((el) => {
      el.addEventListener("click", () => {
        const idx = Number(el.getAttribute("data-toggle-index"));
        AppState.update((draft) => {
          const group = draft.tasks.find((t) => t.date === draft.demoDate);
          if (group && group.items[idx]) group.items[idx].done = !group.items[idx].done;
        });
      });
    });

    root.querySelector('[data-action="reschedule"]').addEventListener("click", () => {
      const item = tasksOf(AppState.get())[0];
      document.dispatchEvent(
        new CustomEvent("buddy:reschedule-request", {
          detail: { task: item || null, minutesLeft: 10 },
        })
      );
      toast("已把「只剩 10 分钟」交给计划模块，等待改期预览");
    });

    root.querySelector('[data-action="open-weak"]').addEventListener("click", () => {
      document.dispatchEvent(new CustomEvent("buddy:open-quiz", { detail: { view: "weak" } }));
    });

    root.querySelector('[data-action="open-focus"]').addEventListener("click", () => {
      document.dispatchEvent(new CustomEvent("buddy:open-focus", {}));
    });
  }

  function taskHtml(item, idx) {
    const isPractice = /练习|自测/.test(item.task);
    return `
      <div class="sb-task ${item.done ? "is-done" : ""}">
        <button class="sb-check" data-toggle-index="${idx}" aria-label="勾选完成">${item.done ? "✓" : ""}</button>
        <div class="sb-task-body">
          <button class="sb-task-name" data-task-index="${idx}">${item.knowledge_point}</button>
          <div class="sb-task-desc">${item.task}</div>
          <div class="sb-chips">
            <span class="sb-chip">${isPractice ? "练习" : "阅读"}</span>
            <span class="sb-chip ${item.done ? "sb-chip-ok" : ""}">${item.done ? "已完成" : "待完成"}</span>
          </div>
        </div>
      </div>`;
  }

  function openSource(item) {
    const state = AppState.get();
    const isPractice = /练习|自测/.test(item.task);
    if (isPractice) {
      document.dispatchEvent(
        new CustomEvent("buddy:open-quiz", { detail: { view: "quiz", knowledgePoint: item.knowledge_point } })
      );
      return;
    }
    const point = findPoint(state, item.knowledge_point);
    const quote = point && point.source && point.source.quote;
    const overlay = document.createElement("div");
    overlay.className = "sb-modal";
    overlay.innerHTML = `
      <div class="sb-modal-card">
        <div class="sb-card-head">
          <h3>${item.knowledge_point}</h3>
          <button class="sb-btn sb-btn-sm" data-close>关闭</button>
        </div>
        <p class="sb-hint">讲义原文（出处待甲接入后可核对页码）</p>
        <blockquote class="sb-quote">${quote || "尚未拿到该知识点的讲义原文，等待 sample-points.json"}</blockquote>
        <div class="sb-divider"></div>
        <p class="sb-hint">${item.task}</p>
      </div>`;
    overlay.addEventListener("click", (e) => {
      if (e.target === overlay || e.target.hasAttribute("data-close")) overlay.remove();
    });
    document.body.appendChild(overlay);
  }

  function toast(text) {
    const el = document.createElement("div");
    el.className = "sb-toast";
    el.textContent = text;
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 2200);
  }

  AppState.subscribe(render);
  render(AppState.get());
})();
