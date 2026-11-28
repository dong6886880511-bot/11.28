(function () {
  "use strict";
  const { addDays, minutes, time, parseIcs, parseCsv, mergeEvents } = BuddyCalendar;
  const { flat, group, generate, collisions, split } = BuddyPlan;
  const $ = (id) => document.getElementById(id);
  const key = "buddy_alpha_calendar_v1";
  const demoDate = "2026-12-01";
  const course = "线性代数 · 期中复习";
  const demoPoint = "矩阵初等行变换对行列式的影响";
  const today = new Date().toLocaleDateString("sv-SE");
  let mode = localStorage.getItem(key + "_mode") === "demo" ? "demo" : "live";
  let state = load();
  let week = monday(state.demoDate);
  let preview = null;
  let sourceRequest = 0;

  function monday(date) {
    const weekday = new Date(date + "T00:00:00Z").getUTCDay();
    return addDays(date, -(weekday + 6) % 7);
  }

  function load() {
    const baseline = {
      demoDate: mode === "demo" ? demoDate : today, exam: { subject: course, date: "2026-12-05" },
      availability: { start: 1140, end: 1200 }, calendar: [], tasks: [], points: [], unscheduled: [],
      sourceTitle: ""
    };
    try {
      const saved = JSON.parse(localStorage.getItem(key + "_" + mode));
      return { ...baseline, ...saved, demoDate: baseline.demoDate };
    } catch { return baseline; }
  }

  function withWeakness() {
    const shared = window.AppState?.get();
    const weak = shared?.weak || [];
    if (mode === "demo" && !weak.some((item) => item.knowledge_point === demoPoint)) {
      return { ...state, weak: [...weak, { knowledge_point: demoPoint, status: "待攻克", wrong_count: 1 }] };
    }
    return { ...state, weak };
  }

  function share() {
    // Keep the existing contract. All scheduling metadata stays in this module.
    const tasks = state.tasks.map(({ date, items }) => ({
      date, items: items.map(({ knowledge_point, task, done }) => ({ knowledge_point, task, done }))
    }));
    document.dispatchEvent(new CustomEvent("buddy:alpha-plan", { detail: { tasks, exam: structuredClone(state.exam) } }));
    document.dispatchEvent(new CustomEvent("buddy:alpha-points", { detail: { knowledge_points: structuredClone(state.points) } }));
  }

  function save(next) {
    localStorage.setItem(key + "_" + mode, JSON.stringify(next));
    state = next;
    render();
    share();
  }

  function el(tag, content, className) {
    const node = document.createElement(tag);
    if (content !== undefined) node.textContent = content;
    if (className) node.className = className;
    return node;
  }

  function action(label, callback) {
    const button = el("button", label, "secondary");
    button.type = "button";
    button.addEventListener("click", callback);
    return button;
  }

  function status(id, message) {
    $(id).textContent = message;
    $(id).hidden = !message;
  }

  function showPanel() {
    const requested = location.hash.slice(1);
    const current = ["plan", "organize", "home", "quiz", "focus"].includes(requested) ? requested : "plan";
    document.querySelectorAll("[data-panel]").forEach((node) => { node.hidden = node.id !== current; });
    document.querySelectorAll("nav a").forEach((anchor) => {
      if (anchor.hash === "#" + current) anchor.setAttribute("aria-current", "page");
      else anchor.removeAttribute("aria-current");
    });
  }

  function taskNode(task) {
    const outer = el("div", undefined, "item");
    outer.append(el("h3", time(task.start) + "–" + time(task.end) + " · " + task.knowledge_point));
    outer.append(el("p", task.task + (task.done ? " · 已完成" : "")));
    outer.append(el("p", task.reason, "meta"));
    const point = state.points.find((item) => item.name === task.knowledge_point);
    if (point?.source?.quote) {
      const details = el("details");
      details.append(el("summary", "讲义原文"), el("blockquote", point.source.quote));
      outer.append(details);
    }
    const controls = el("div", undefined, "item-actions");
    if (task.kind === "review" && !task.done) controls.append(action("我只剩 10 分钟", () => openSplit(task, 10)));
    if (task.kind === "practice" && window.AppState) controls.append(action("进入自测", () => {
      document.dispatchEvent(new CustomEvent("buddy:open-quiz", { detail: { view: "quiz", knowledgePoint: task.knowledge_point } }));
    }));
    controls.append(action(task.done ? "取消完成" : "标记完成", () => {
      const next = flat(state).map((item) => item.id === task.id ? { ...item, done: !item.done } : item);
      save({ ...state, tasks: group(next) });
    }));
    outer.append(controls);
    return outer;
  }

  function render() {
    const tasks = flat(state);
    $("plan-mode").textContent = mode === "demo" ? "演示模式 · " + demoDate : "学习计划 · " + state.demoDate;
    $("demo").textContent = mode === "demo" ? "退出演示" : "载入 10 分钟演示";
    $("subject").value = state.exam.subject;
    $("exam").value = state.exam.date;
    $("start").value = time(state.availability.start);
    $("end").value = time(state.availability.end);
    $("week-label").textContent = week + " 至 " + addDays(week, 6);
    status("unscheduled", state.unscheduled.length ? "考前未安排：" + state.unscheduled.map(({ point, minutes }) => point + "（" + minutes + " 分钟）").join("、") : "");
    const warning = collisions(state);
    status("conflicts", warning.length ? warning.map((entry) => entry.task.date + "「" + entry.event.title + "」与复习重叠 " + entry.minutes + " 分钟").join("；") : "");
    $("events").replaceChildren(...state.calendar.map((event) => {
      const item = el("li", event.date + " " + time(event.start) + "–" + time(event.end) + " · " + event.title + " ");
      item.append(action("移除", () => save({ ...state, calendar: state.calendar.filter((other) => other !== event) })));
      return item;
    }));
    const nodes = [];
    for (let offset = 0; offset < 7; offset++) {
      const date = addDays(week, offset);
      const d = el("section", undefined, "day" + (state.demoDate === date ? " today" : ""));
      d.append(el("h3", "周" + "一二三四五六日"[offset] + " · " + date.slice(5) + (date === state.exam.date ? " · 考试" : "")));
      const forDay = tasks.filter((task) => task.date === date);
      for (const event of state.calendar.filter((item) => item.date === date)) d.append(el("p", "固定活动 " + time(event.start) + "–" + time(event.end) + " · " + event.title, "meta"));
      d.append(...forDay.map(taskNode));
      if (!forDay.length) d.append(el("p", "无复习任务", "meta"));
      nodes.push(d);
    }
    $("week").replaceChildren(...nodes);
    const cards = state.points.map((point) => {
      const card = el("article", undefined, "card");
      const list = el("ul", undefined, "items");
      for (const line of point.points) list.append(el("li", line));
      card.append(el("h2", point.name), list, el("blockquote", point.source.quote));
      if (state.sourceTitle) card.append(el("p", state.sourceTitle, "meta"));
      return card;
    });
    $("points").replaceChildren(...cards);
    if (!window.AppState) {
      document.querySelector("[data-buddy-home]").replaceChildren(...tasks.filter((task) => task.date === state.demoDate).map(taskNode));
    }
  }

  function openSplit(task, limit) {
    const dialog = $("split-dialog");
    preview = null;
    $("split-confirm").disabled = true;
    $("split-suggestions").replaceChildren();
    try {
      const proposal = split(state, task.id, limit);
      preview = { id: task.id, limit, snapshot: JSON.stringify(state), tasks: proposal.tasks };
      $("split-reason").textContent = "按当前空档保留阅读，剩余时间移到下一个可用时段。";
      for (const entry of proposal.additions) {
        $("split-suggestions").append(el("li", entry.date + " " + time(entry.start) + "–" + time(entry.end) + " · " + entry.task));
      }
      $("split-confirm").disabled = false;
    } catch (error) { $("split-reason").textContent = error.message; }
    if (!dialog.open) dialog.showModal();
  }

  $("split-cancel").addEventListener("click", () => $("split-dialog").close());
  $("split-dialog").addEventListener("close", () => { preview = null; });
  $("split-confirm").addEventListener("click", () => {
    if (!preview) return;
    if (JSON.stringify(load()) !== preview.snapshot) { status("flash", "日历已经更新，请重新预览改期。"); $("split-dialog").close(); return; }
    const revised = preview.tasks;
    preview = null;
    save({ ...state, tasks: revised });
    $("split-dialog").close();
    status("flash", "复习计划已改期。");
  });

  $("plan-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const start = minutes($("start").value), end = minutes($("end").value);
    const exam = $("exam").value, subject = $("subject").value.trim();
    if (!subject || exam <= state.demoDate || !(start < end)) { status("flash", "请填课程、晚于学习日期的考试日期和有效空闲时段。"); return; }
    if (!state.points.length) { status("flash", "先整理讲义，或载入演示知识点。"); return; }
    const draft = { ...state, exam: { subject, date: exam }, availability: { start, end } };
    const plan = generate({ ...withWeakness(), ...draft });
    save({ ...draft, ...plan });
    week = monday(state.demoDate);
    render();
    status("flash", "已按考试日期、空闲时间和薄弱知识点生成复习任务。");
  });

  $("prev-week").addEventListener("click", () => { week = addDays(week, -7); render(); });
  $("next-week").addEventListener("click", () => { week = addDays(week, 7); render(); });
  $("monday").value = monday(state.demoDate);

  $("import-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const file = $("calendar-file").files[0];
    if (!file) return;
    const importMode = mode;
    try {
      if (file.size > 1024 * 1024) throw new Error("请使用 1 MB 内的日历或课表文件。");
      const text = await file.text();
      if (mode !== importMode) return;
      const parsed = /\.csv$/i.test(file.name) ? parseCsv(text, $("monday").value) : parseIcs(text);
      const merged = mergeEvents(state.calendar, parsed.events);
      const added = merged.length - state.calendar.length;
      save({ ...state, calendar: merged });
      status("flash", "已导入 " + added + " 条新活动。" + (parsed.warnings.length ? " " + parsed.warnings.join(" ") : ""));
      $("calendar-file").value = "";
    } catch (error) { status("flash", error.message); }
  });

  $("demo").addEventListener("click", async () => {
    if (mode === "demo") {
      mode = "live";
      localStorage.setItem(key + "_mode", mode);
      state = load();
      week = monday(state.demoDate);
      $("monday").value = week;
      status("flash", "");
      render();
      share();
      return;
    }
    try {
      const response = await fetch("./demo/alpha-sample.json");
      if (!response.ok) throw new Error("无法读取演示知识点。");
      const points = BuddyOrganize.toPoints(await response.json());
      mode = "demo";
      localStorage.setItem(key + "_mode", mode);
      state = load();
      state = { ...state, points, calendar: [], tasks: [], unscheduled: [], sourceTitle: "自写演示材料" };
      week = monday(demoDate);
      $("monday").value = week;
      const plan = generate(withWeakness());
      save({ ...state, ...plan, tasks: group(flat(plan).filter((task) => task.kind === "review")) });
      status("flash", "演示已开始。下载并导入演示日历，再打开第一条复习任务的「我只剩 10 分钟」。");
    } catch (error) { status("flash", error.message); }
  });

  function options(select, entries, title) {
    select.replaceChildren(new Option(title, ""));
    for (const entry of entries) select.add(new Option(entry.name || entry.title, entry.id));
  }

  async function sources() {
    const token = ++sourceRequest;
    const notebook = $("notebook").value;
    $("extract").disabled = true;
    options($("source"), [], "请选择资料");
    if (!notebook) return;
    try {
      const list = await BuddyOrganize.sources(notebook);
      if (token !== sourceRequest) return;
      options($("source"), list, list.length ? "请选择资料" : "请先在 Open Notebook 上传资料");
      status("source-message", list.length ? "" : "这个笔记本还没有资料。");
    } catch (error) { if (token === sourceRequest) status("source-message", error.message); }
  }

  async function refresh() {
    const chosen = $("notebook").value;
    try {
      const list = await BuddyOrganize.notebooks();
      options($("notebook"), list, list.length ? "请选择笔记本" : "请先在 Open Notebook 新建笔记本");
      $("notebook").value = list.some((item) => item.id === chosen) ? chosen : (list[0]?.id || "");
      await sources();
    } catch (error) { status("source-message", "无法连接本机 Open Notebook。可先用演示模式查看计划。"); }
  }

  $("notebook").addEventListener("change", sources);
  $("source").addEventListener("change", () => { $("extract").disabled = !$("source").value; });
  $("refresh-source").addEventListener("click", refresh);
  $("organize-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const sourceId = $("source").value;
    if (!sourceId) return;
    const requestMode = mode;
    $("extract").disabled = true;
    status("source-message", "DeepSeek 正在整理并核对原文。");
    try {
      const result = await BuddyOrganize.extract(sourceId);
      if (mode !== requestMode) { status("source-message", "模式已切换，请重新生成。"); return; }
      save({ ...state, points: result.points, sourceTitle: result.title || "Open Notebook 资料" });
      status("source-message", "已整理 " + result.points.length + " 个知识点。" + (result.partial ? "本次只分析了资料前 24,000 字符。" : ""));
    } catch (error) { status("source-message", error.message); }
    finally { $("extract").disabled = !$("source").value; }
  });

  document.addEventListener("buddy:reschedule-request", (event) => {
    const name = event.detail?.task?.knowledge_point;
    const task = flat(state).find((item) => item.date === state.demoDate && !item.done && item.kind === "review" && (!name || item.knowledge_point === name));
    location.hash = "plan";
    showPanel();
    if (task) openSplit(task, event.detail?.minutesLeft || 10);
    else status("flash", "今天没有可拆分的复习任务。");
  });
  document.addEventListener("buddy:open-quiz", () => { location.hash = "quiz"; showPanel(); });
  document.addEventListener("buddy:open-focus", () => { location.hash = "focus"; showPanel(); });
  window.addEventListener("hashchange", showPanel);
  showPanel();
  render();
  share();
  refresh();
})();
