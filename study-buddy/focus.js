/* ============================================================
 * 乙线 · 专注计时 focus.js
 * 挂载点：容器上加 data-buddy-focus
 * 计时依据「开始时刻 + 累计时长」计算，刷新或切页后按时间戳恢复
 * 暂停期间不计入；结束只写一条专注记录，字段：date / minutes / knowledge_point
 * ============================================================ */
(function () {
  const root = document.querySelector("[data-buddy-focus]");
  if (!root) return;
  root.classList.add("sb-ui");

  const RUNTIME_KEY = "buddy_focus_runtime_v1";
  const DURATIONS = [10, 25, 45];
  const RADIUS = 104;
  const CIRC = 2 * Math.PI * RADIUS;

  let runtime = loadRuntime() || {
    status: "idle", // idle | running | paused
    durationMs: 25 * 60 * 1000,
    accumulatedMs: 0,
    startedAt: null,
    knowledge_point: "",
  };

  let ticker = null;

  function loadRuntime() {
    try {
      const raw = localStorage.getItem(RUNTIME_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  function saveRuntime() {
    try {
      localStorage.setItem(RUNTIME_KEY, JSON.stringify(runtime));
    } catch (e) {
      console.warn("[focus] 计时状态保存失败：", e.message);
    }
  }

  function clearRuntime() {
    runtime = {
      status: "idle",
      durationMs: runtime.durationMs,
      accumulatedMs: 0,
      startedAt: null,
      knowledge_point: runtime.knowledge_point || "",
    };
    try {
      localStorage.removeItem(RUNTIME_KEY);
    } catch (e) {
      /* 忽略 */
    }
  }

  function elapsedMs() {
    if (runtime.status === "running" && runtime.startedAt) {
      return runtime.accumulatedMs + (Date.now() - runtime.startedAt);
    }
    return runtime.accumulatedMs;
  }

  function remainingMs() {
    return Math.max(0, runtime.durationMs - elapsedMs());
  }

  function fmt(ms) {
    const total = Math.round(ms / 1000);
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }

  /* ---------- 首屏 ---------- */
  function render() {
    root.innerHTML = `
      <div class="sb-head">
        <div>
          <h2 class="sb-title">专注计时</h2>
          <p class="sb-sub">可绑定知识点；暂停不计时，刷新或切页后按时间戳继续</p>
        </div>
        <span class="sb-chip" data-today-total></span>
      </div>

      <div class="sb-grid">
        <section class="sb-card">
          <div class="sb-card-head"><h3>番茄钟</h3><span class="sb-muted" data-status></span></div>
          <div class="sb-timer">
            <svg width="236" height="236" viewBox="0 0 236 236" fill="none">
              <circle cx="118" cy="118" r="${RADIUS}" stroke="#eef1f8" stroke-width="14"></circle>
              <circle data-ring cx="118" cy="118" r="${RADIUS}" stroke="#0b6b6f" stroke-width="14"
                      stroke-linecap="round" stroke-dasharray="${CIRC.toFixed(2)}" stroke-dashoffset="0"></circle>
            </svg>
            <div class="sb-timer-center">
              <div class="sb-timer-time" data-time>25:00</div>
              <div class="sb-hint" data-timer-label>待开始</div>
            </div>
          </div>

          <div class="sb-durations">
            ${DURATIONS.map(
              (d) => `<button class="sb-duration" data-duration="${d}">${d} 分钟</button>`
            ).join("")}
          </div>

          <div class="sb-row sb-row-center">
            <button class="sb-btn sb-btn-primary" data-action="start">开始</button>
            <button class="sb-btn" data-action="pause">暂停</button>
            <button class="sb-btn" data-action="resume">恢复</button>
            <button class="sb-btn" data-action="end">结束</button>
          </div>

          <div class="sb-divider"></div>
          <div class="sb-field">
            <label>绑定知识点</label>
            <select class="sb-select" data-bind></select>
          </div>
          <p class="sb-hint" style="margin-top:8px">结束后写入一条记录：date / minutes / knowledge_point。</p>
        </section>

        <div class="sb-stack">
          <section class="sb-card">
            <div class="sb-card-head"><h3>今日专注记录</h3><span class="sb-muted" data-demo-date></span></div>
            <div data-log></div>
          </section>
          <section class="sb-card">
            <div class="sb-card-head"><h3>与任务的联动</h3></div>
            <p class="sb-hint">专注完成后回到首页勾选任务；勾选与专注是两条独立记录，互不覆盖。</p>
          </section>
        </div>
      </div>
    `;

    bind();
    refreshBinding();
    updateTimerUI();
    updateLog();
  }

  function bind() {
    root.querySelectorAll("[data-duration]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (runtime.status !== "idle") {
          alert("计时进行中，先结束或恢复后结束再换时长");
          return;
        }
        runtime.durationMs = Number(btn.getAttribute("data-duration")) * 60 * 1000;
        runtime.accumulatedMs = 0;
        saveRuntime();
        updateTimerUI();
      });
    });

    root.querySelector('[data-action="start"]').addEventListener("click", () => {
      if (runtime.status === "running") return;
      if (runtime.status === "paused") return startOrResume();
      runtime.status = "running";
      runtime.startedAt = Date.now();
      runtime.accumulatedMs = 0;
      saveRuntime();
      startTicker();
      updateTimerUI();
    });

    root.querySelector('[data-action="pause"]').addEventListener("click", () => {
      if (runtime.status !== "running") return;
      runtime.accumulatedMs += Date.now() - runtime.startedAt;
      runtime.startedAt = null;
      runtime.status = "paused";
      saveRuntime();
      stopTicker();
      updateTimerUI();
    });

    root.querySelector('[data-action="resume"]').addEventListener("click", () => {
      if (runtime.status !== "paused") return;
      startOrResume();
    });

    root.querySelector('[data-action="end"]').addEventListener("click", () => finish(false));

    const bindSelect = root.querySelector("[data-bind]");
    bindSelect.addEventListener("change", () => {
      runtime.knowledge_point = bindSelect.value;
      saveRuntime();
    });
  }

  function startOrResume() {
    runtime.status = "running";
    runtime.startedAt = Date.now();
    saveRuntime();
    startTicker();
    updateTimerUI();
  }

  function startTicker() {
    stopTicker();
    ticker = setInterval(() => {
      updateTimerUI();
      if (runtime.status === "running" && remainingMs() <= 0) finish(true);
    }, 500);
  }

  function stopTicker() {
    if (ticker) {
      clearInterval(ticker);
      ticker = null;
    }
  }

  /* ---------- 结束：只写一条记录 ---------- */
  function finish(auto) {
    if (runtime.status === "idle") return;
    const used = elapsedMs();
    runtime.accumulatedMs = used;
    runtime.startedAt = null;
    runtime.status = "idle";
    stopTicker();

    if (used >= 1000) {
      const minutes = Math.max(1, Math.round(used / 60000));
      const record = {
        date: AppState.get().demoDate,
        minutes,
        knowledge_point: runtime.knowledge_point || "",
      };
      AppState.update((draft) => {
        draft.focus_records = draft.focus_records || [];
        draft.focus_records.push(record);
      });
    }

    clearRuntime();
    saveRuntime();
    updateTimerUI();
    updateLog();
    if (auto) alert("这一轮专注已经到时间，记录已保存");
  }

  /* ---------- 视图刷新 ---------- */
  function updateTimerUI() {
    const left = remainingMs();
    const ratio = runtime.durationMs ? left / runtime.durationMs : 1;
    const ring = root.querySelector("[data-ring]");
    if (ring) ring.setAttribute("stroke-dashoffset", (CIRC * (1 - ratio)).toFixed(2));

    const time = root.querySelector("[data-time]");
    if (time) time.textContent = fmt(left);

    const statusEl = root.querySelector("[data-status]");
    if (statusEl) {
      const map = { idle: "待开始", running: "专注中", paused: "已暂停" };
      statusEl.textContent = map[runtime.status];
    }

    const label = root.querySelector("[data-timer-label]");
    if (label) {
      label.textContent =
        runtime.status === "paused"
          ? "暂停中，暂停时长不计入"
          : runtime.status === "running"
          ? "专注中 · 切页不会中断"
          : `共 ${Math.round(runtime.durationMs / 60000)} 分钟`;
    }

    root.querySelectorAll("[data-duration]").forEach((btn) => {
      btn.classList.toggle("is-active", Number(btn.getAttribute("data-duration")) * 60000 === runtime.durationMs);
    });

    // 按钮只在当前状态可用：待开始→开始；计时中→暂停/结束；暂停→恢复/结束
    const setDisabled = (action, disabled) => {
      const btn = root.querySelector(`[data-action="${action}"]`);
      if (btn) btn.disabled = disabled;
    };
    setDisabled("start", runtime.status !== "idle");
    setDisabled("pause", runtime.status !== "running");
    setDisabled("resume", runtime.status !== "paused");
    setDisabled("end", runtime.status === "idle");

    const totalEl = root.querySelector("[data-today-total]");
    if (totalEl) {
      const state = AppState.get();
      const total = (state.focus_records || [])
        .filter((r) => r.date === state.demoDate)
        .reduce((sum, r) => sum + Number(r.minutes || 0), 0);
      totalEl.textContent = `今日已专注 ${total} 分钟`;
    }
  }

  function updateLog() {
    const state = AppState.get();
    const log = root.querySelector("[data-log]");
    const dateEl = root.querySelector("[data-demo-date]");
    if (dateEl) dateEl.textContent = state.demoDate;
    if (!log) return;
    const records = (state.focus_records || []).filter((r) => r.date === state.demoDate);
    log.innerHTML = records.length
      ? records
          .map(
            (r) => `<div class="sb-log">
              <span class="sb-log-dot"></span>
              <div class="sb-log-main">${r.knowledge_point || "未绑定知识点"}</div>
              <span class="sb-log-min">${r.minutes} 分钟</span>
            </div>`
          )
          .join("")
      : '<p class="sb-empty">今天还没有专注记录</p>';
  }

  // 知识点下拉与预览数据同步；不覆盖用户已选中的值
  function refreshBinding() {
    const select = root.querySelector("[data-bind]");
    if (!select) return;
    const state = AppState.get();
    const names = [...new Set((state.points || []).map((p) => p.name))];
    if (!names.length) (state.tasks || []).forEach((t) => (t.items || []).forEach((i) => names.push(i.knowledge_point)));
    const uniq = [...new Set(names)];
    select.innerHTML =
      '<option value="">不绑定</option>' +
      uniq.map((n) => `<option value="${n}" ${n === runtime.knowledge_point ? "selected" : ""}>${n}</option>`).join("");
    runtime.knowledge_point = select.value;
  }

  /* ---------- 启动 ---------- */
  render();

  // 状态变化时同步记录与绑定项；计时中的倒计时由 ticker 负责，不打断
  AppState.subscribe(() => {
    updateTimerUI();
    updateLog();
    refreshBinding();
  });

  // 页面重新可见时校准一次，避免后台标签页计时停止造成偏差
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) updateTimerUI();
  });

  // 刷新后若仍在计时，继续走
  if (runtime.status === "running") startTicker();
})();
