/* ============================================================
 * 乙线 · 自测 / 错题回流 / 举一反三 quiz.js
 * 挂载点：容器上加 data-buddy-quiz
 * 共享字段：薄弱清单只用 knowledge_point / status / wrong_count
 * 判分：答案形如 A-D 走选项，其余走数值（支持 1/4 这类分数）
 * 重复提交：一次提交一个 attemptId，同一 attempt 只记一次错
 * ============================================================ */
(function () {
  const root = document.querySelector("[data-buddy-quiz]");
  if (!root) return;
  root.classList.add("sb-ui");

  const SESSION_KEY = "buddy_quiz_session_v1";
  const ATTEMPT_KEY = "buddy_quiz_attempts_v1";

  let bank = window.BuddyDemoBank || null;
  let view = "setup"; // setup | quiz | weak | variant
  let session = loadSession();

  const scriptUrl = document.currentScript ? document.currentScript.src : "";
  // quiz.js 位于 study-buddy/，题库在 study-buddy/demo/
  const bankUrl = new URL("demo/question-bank.json", scriptUrl).href;

  if (!bank) {
    fetch(bankUrl)
      .then((r) => r.json())
      .then((data) => {
        bank = data;
        render();
      })
      .catch((err) => {
        console.warn("[quiz] 演示题库加载失败，使用空题库", err);
        bank = { banks: {}, variants: {} };
        render();
      });
  }

  /* ---------- 会话缓存：刷新后可继续当前题组 ---------- */
  function loadSession() {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  function saveSession(next) {
    session = next;
    try {
      if (next) localStorage.setItem(SESSION_KEY, JSON.stringify(next));
      else localStorage.removeItem(SESSION_KEY);
    } catch (e) {
      console.warn("[quiz] 会话保存失败：", e.message);
    }
  }

  function attemptUsed(id) {
    try {
      const map = JSON.parse(localStorage.getItem(ATTEMPT_KEY) || "{}");
      return !!map[id];
    } catch (e) {
      return false;
    }
  }

  function markAttempt(id) {
    try {
      const map = JSON.parse(localStorage.getItem(ATTEMPT_KEY) || "{}");
      map[id] = Date.now();
      localStorage.setItem(ATTEMPT_KEY, JSON.stringify(map));
    } catch (e) {
      /* 忽略存储异常，不影响判分 */
    }
  }

  /* ---------- 判分 ---------- */
  function isChoice(answer) {
    return /^[A-Da-d]$/.test(String(answer).trim());
  }

  function normalizeNumber(text) {
    const t = String(text).trim().replace(/\s+/g, "").replace("−", "-");
    if (/^-?\d+(\.\d+)?$/.test(t)) return Number(t);
    const m = t.match(/^(-?\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)$/);
    if (m) return Number(m[1]) / Number(m[2]);
    return NaN;
  }

  function judge(question, userAnswer) {
    const expected = String(question.answer).trim();
    if (isChoice(expected)) {
      return String(userAnswer).trim().toUpperCase() === expected.toUpperCase();
    }
    const a = normalizeNumber(userAnswer);
    const b = normalizeNumber(expected);
    if (Number.isNaN(a) || Number.isNaN(b)) return false;
    return Math.abs(a - b) < 1e-6;
  }

  /* ---------- 薄弱清单写入（唯一写入口） ---------- */
  function recordWrong(knowledgePoint) {
    AppState.update((draft) => {
      draft.weak = draft.weak || [];
      const found = draft.weak.find((w) => w.knowledge_point === knowledgePoint);
      if (found) {
        found.status = "待攻克";
        found.wrong_count = Number(found.wrong_count || 0) + 1;
      } else {
        draft.weak.push({ knowledge_point: knowledgePoint, status: "待攻克", wrong_count: 1 });
      }
    });
    document.dispatchEvent(new CustomEvent("buddy:weak-updated", { detail: { knowledge_point: knowledgePoint } }));
  }

  function markMastered(knowledgePoint) {
    AppState.update((draft) => {
      draft.weak = draft.weak || [];
      const found = draft.weak.find((w) => w.knowledge_point === knowledgePoint);
      if (found) found.status = "已攻克";
    });
    document.dispatchEvent(new CustomEvent("buddy:weak-updated", { detail: { knowledge_point: knowledgePoint, mastered: true } }));
  }

  /* ---------- 取题 ---------- */
  function points() {
    return AppState.get().points || [];
  }

  function demoBankFor(pointName) {
    return (bank && bank.banks && bank.banks[pointName]) || [];
  }

  function demoVariantsFor(pointName) {
    return (bank && bank.variants && bank.variants[pointName]) || [];
  }

  // 有模型接口时走模型，失败或没有就退回演示题组，并标注来源
  async function generateSet(pointName, count) {
    if (typeof window.BuddyAI?.generateQuiz === "function") {
      try {
        const items = await window.BuddyAI.generateQuiz(pointName, count);
        if (Array.isArray(items) && items.length >= Math.min(count, 3)) {
          return { items: items.slice(0, count), source: "模型生成" };
        }
      } catch (e) {
        console.warn("[quiz] 模型出题失败，改用演示题组：", e.message);
      }
    }
    const pool = demoBankFor(pointName);
    return { items: pool.slice(0, count), source: "演示样例" };
  }

  /* ---------- 渲染 ---------- */
  function render() {
    const state = AppState.get();
    root.innerHTML = `
      <div class="sb-head">
        <div>
          <h2 class="sb-title">自测与复练</h2>
          <p class="sb-sub">答错自动进薄弱清单；举一反三 3 题全对才标记已攻克</p>
        </div>
        <div class="sb-tabs">
          <button class="sb-tab ${view !== "weak" ? "is-active" : ""}" data-view="setup">出题</button>
          <button class="sb-tab ${view === "weak" ? "is-active" : ""}" data-view="weak">薄弱清单 ${weakBadge(state)}</button>
        </div>
      </div>
      <div data-body></div>
    `;

    root.querySelectorAll("[data-view]").forEach((el) => {
      el.addEventListener("click", () => {
        view = el.getAttribute("data-view");
        render();
      });
    });

    const body = root.querySelector("[data-body]");
    if (view === "weak") body.innerHTML = weakHtml(state);
    else if (view === "variant") body.innerHTML = variantHtml(state);
    else if (view === "quiz") body.innerHTML = quizHtml(state);
    else body.innerHTML = setupHtml(state);

    bindBody(body);
  }

  function weakBadge(state) {
    const n = (state.weak || []).filter((w) => w.status === "待攻克").length;
    return n ? `<span class="sb-chip sb-chip-danger">${n}</span>` : "";
  }

  function setupHtml(state) {
    const list = points();
    const options = list.map((p) => `<option value="${p.name}">${p.name}</option>`).join("");
    return `
      <div class="sb-grid">
        <section class="sb-card">
          <div class="sb-card-head"><h3>生成模拟卷</h3><span class="sb-chip">${bank ? "演示样例" : "加载中"}</span></div>
          <div class="sb-field">
            <label>知识点</label>
            <select class="sb-select" data-point>${options || '<option value="">暂无知识点</option>'}</select>
          </div>
          <div class="sb-field">
            <label>题量</label>
            <select class="sb-select" data-count>
              <option value="3">3 题（约 5 分钟）</option>
              <option value="5">5 题（约 10 分钟）</option>
            </select>
          </div>
          <button class="sb-btn sb-btn-primary sb-btn-block" data-action="generate">开始自测</button>
          <p class="sb-hint" style="margin-top:10px">题库来自 ${bank ? "演示数据" : "加载中"}；模型接口就绪后自动切换，失败时保留演示题组。</p>
        </section>

        <section class="sb-card">
          <div class="sb-card-head"><h3>这一页解决什么</h3></div>
          <ul class="sb-list">
            <li>提交后才显示答案、解析和讲义出处，避免边做边看答案</li>
            <li>答错只累计一次，重复点提交不会重复计数</li>
            <li>错题进入薄弱清单，首页提醒和计划权重同步变化</li>
            <li>举一反三三题全对，知识点改「已攻克」，计划自动降权</li>
          </ul>
        </section>
      </div>`;
  }

  function quizHtml() {
    if (!session || !session.items || !session.items.length) return '<p class="sb-empty">还没有题目</p>';
    const submitted = session.submitted;
    const cards = session.items.map((item, i) => {
      const q = item.question;
      const result = submitted ? (item.correct ? "is-right" : "is-wrong") : "";
      return `
        <div class="sb-quiz-card ${result}" data-q="${i}">
          <div class="sb-card-head">
            <h3>第 ${i + 1} 题 <span class="sb-chip">${q.knowledge_point}</span></h3>
            ${submitted ? `<span class="sb-chip ${item.correct ? "sb-chip-ok" : "sb-chip-danger"}">${item.correct ? "答对" : "答错"}</span>` : ""}
          </div>
          <p class="sb-stem">${escapeHtml(q.question)}</p>
          ${submitted ? feedbackHtml(q, item) : answerInputHtml(q, i)}
        </div>`;
    });

    const wrongCount = session.items.filter((it) => it.correct === false).length;
    return `
      <div class="sb-card">
        <div class="sb-card-head">
          <h3>${session.point} · ${session.items.length} 题</h3>
          <span class="sb-chip">${session.source}</span>
        </div>
        ${cards.join("")}
        <div class="sb-divider"></div>
        ${
          submitted
            ? `<div class="sb-row">
                 <a class="sb-btn" href="#" data-view="weak">查看薄弱清单</a>
                 <button class="sb-btn sb-btn-primary" data-action="back">再出一套</button>
               </div>
               <p class="sb-hint" style="margin-top:10px">本次答错 ${wrongCount} 题，已写入薄弱清单（同一份答卷只记一次）。</p>`
            : `<button class="sb-btn sb-btn-primary sb-btn-block" data-action="submit">提交并判分</button>`
        }
      </div>`;
  }

  function answerInputHtml(q, i) {
    if (isChoice(q.answer)) {
      return `<div class="sb-options" data-answer="${i}">
        ${["A", "B", "C", "D"]
          .map(
            (k) => `<button class="sb-option" data-key="${k}"><span class="sb-option-key">${k}</span></button>`
          )
          .join("")}
      </div>`;
    }
    return `<div class="sb-input-row">
      <input class="sb-input" data-answer="${i}" type="text" inputmode="decimal" placeholder="填数字，例如 -4" autocomplete="off">
      <span class="sb-hint">支持整数、小数与 1/4 这样的分数</span>
    </div>`;
  }

  function feedbackHtml(q, item) {
    return `
      <div class="sb-answer-box">
        <div><b>正确答案：</b>${escapeHtml(String(q.answer))}</div>
        <div style="margin-top:6px"><b>解析：</b>${escapeHtml(q.explanation || "")}</div>
        <div class="sb-quote" style="margin-top:8px">出处：${escapeHtml(quoteOf(q.knowledge_point))}</div>
        <div class="sb-hint" style="margin-top:6px">你的作答：${escapeHtml(item.input || "未作答")}</div>
      </div>`;
  }

  function quoteOf(pointName) {
    const p = points().find((x) => x.name === pointName);
    return (p && p.source && p.source.quote) || "该知识点暂未有讲义原文，等待甲接入";
  }

  function weakHtml(state) {
    const weak = state.weak || [];
    const pending = weak.filter((w) => w.status === "待攻克");
    const mastered = weak.filter((w) => w.status === "已攻克");
    return `
      <div class="sb-grid">
        <section class="sb-card">
          <div class="sb-card-head"><h3>待攻克</h3><span class="sb-chip sb-chip-danger">${pending.length}</span></div>
          ${pending.length ? pending.map(weakRow).join("") : '<p class="sb-empty">没有待攻克的知识点</p>'}
        </section>
        <section class="sb-card">
          <div class="sb-card-head"><h3>已攻克</h3><span class="sb-chip sb-chip-ok">${mastered.length}</span></div>
          ${mastered.length ? mastered.map(weakRow).join("") : '<p class="sb-empty">还没有攻克记录</p>'}
          <div class="sb-divider"></div>
          <p class="sb-hint">举一反三 3 题全对才会移到这里；计划页会读取同一份状态自动降权。</p>
        </section>
      </div>`;
  }

  function weakRow(w) {
    const isPending = w.status === "待攻克";
    return `
      <div class="sb-weak ${isPending ? "" : "is-ok"}">
        <div class="sb-weak-main">
          <div class="sb-weak-name">${escapeHtml(w.knowledge_point)}</div>
          <div class="sb-hint">累计答错 ${w.wrong_count} 次</div>
        </div>
        ${
          isPending
            ? `<button class="sb-btn sb-btn-sm" data-variant="${escapeAttr(w.knowledge_point)}">举一反三</button>`
            : `<span class="sb-chip sb-chip-ok">已攻克</span>`
        }
      </div>`;
  }

  function variantHtml(state) {
    const v = session && session.variant;
    if (!v) return '<p class="sb-empty">没有可练习的错题</p>';
    const all = v.items.every((it) => it.correct === true);
    const graded = v.submitted;
    return `
      <div class="sb-card">
        <div class="sb-card-head">
          <h3>举一反三 · ${v.point}</h3>
          <span class="sb-chip ${graded && all ? "sb-chip-ok" : "sb-chip-danger"}">${graded ? (all ? "3 / 3 已攻克" : `答对 ${v.items.filter((i) => i.correct).length} / 3 · 仍待攻克`) : "待作答"}</span>
        </div>
        ${v.items
          .map(
            (it, i) => `
          <div class="sb-quiz-card ${graded ? (it.correct ? "is-right" : "is-wrong") : ""}">
            <div class="sb-card-head">
              <h3>${it.question.level || `第 ${i + 1} 题`}</h3>
              ${graded ? `<span class="sb-chip ${it.correct ? "sb-chip-ok" : "sb-chip-danger"}">${it.correct ? "答对" : "答错"}</span>` : ""}
            </div>
            <p class="sb-stem">${escapeHtml(it.question.question)}</p>
            ${graded ? feedbackHtml(it.question, it) : answerInputHtml(it.question, i)}
          </div>`
          )
          .join("")}
        <div class="sb-divider"></div>
        ${
          graded
            ? `<div class="sb-row">
                 <a class="sb-btn" href="#" data-view="weak">回薄弱清单</a>
                 <button class="sb-btn sb-btn-primary" data-action="retry-variant">再练一轮</button>
               </div>
               <p class="sb-hint" style="margin-top:10px">${all ? "三题全对：知识点已标记为已攻克，计划权重回落。" : "未全对：知识点保持待攻克，可再练一轮。"}</p>`
            : `<button class="sb-btn sb-btn-primary sb-btn-block" data-action="submit-variant">提交并判定</button>`
        }
      </div>`;
  }

  /* ---------- 交互 ---------- */
  function bindBody(body) {
    // 答题输入要写到当前视图对应的题组：自测写 session.items，举一反三写 session.variant.items
    const answerTarget = () => (view === "variant" && session && session.variant ? session.variant.items : session.items);

    body.querySelectorAll("[data-view]").forEach((el) => {
      el.addEventListener("click", (e) => {
        e.preventDefault();
        view = el.getAttribute("data-view");
        render();
      });
    });

    body.querySelectorAll("[data-variant]").forEach((el) => {
      el.addEventListener("click", () => openVariant(el.getAttribute("data-variant")));
    });

    const gen = body.querySelector('[data-action="generate"]');
    if (gen) {
      gen.addEventListener("click", async () => {
        const pointName = body.querySelector("[data-point]").value;
        const count = Number(body.querySelector("[data-count]").value);
        if (!pointName) return;
        gen.disabled = true;
        gen.textContent = "出题中…";
        const set = await generateSet(pointName, count);
        if (!set.items.length) {
          gen.disabled = false;
          gen.textContent = "开始自测";
          alert("这个知识点还没有可用题目，等甲提供样例题组后再试。");
          return;
        }
        saveSession({
          point: pointName,
          source: set.source,
          items: set.items.map((q) => ({ question: q, input: "", correct: null })),
          submitted: false,
          attemptId: `quiz-${Date.now()}`,
        });
        view = "quiz";
        render();
      });
    }

    body.querySelectorAll("[data-answer]").forEach((el) => {
      if (el.classList.contains("sb-options")) {
        el.querySelectorAll(".sb-option").forEach((btn) => {
          btn.addEventListener("click", () => {
            el.querySelectorAll(".sb-option").forEach((b) => b.classList.remove("is-picked"));
            btn.classList.add("is-picked");
            answerTarget()[Number(el.getAttribute("data-answer"))].input = btn.getAttribute("data-key");
          });
        });
      } else {
        el.addEventListener("input", () => {
          answerTarget()[Number(el.getAttribute("data-answer"))].input = el.value;
        });
      }
    });

    const submit = body.querySelector('[data-action="submit"]');
    if (submit) {
      submit.addEventListener("click", () => submitQuiz());
    }

    const back = body.querySelector('[data-action="back"]');
    if (back) {
      back.addEventListener("click", () => {
        saveSession(null);
        view = "setup";
        render();
      });
    }

    const submitVariant = body.querySelector('[data-action="submit-variant"]');
    if (submitVariant) submitVariant.addEventListener("click", () => submitVariantSet());

    const retryVariant = body.querySelector('[data-action="retry-variant"]');
    if (retryVariant) {
      retryVariant.addEventListener("click", () => {
        if (session && session.variant) openVariant(session.variant.point);
      });
    }
  }

  function submitQuiz() {
    if (!session || session.submitted) return;
    const items = session.items;
    if (items.some((it) => !String(it.input || "").trim())) {
      alert("还有题目没有作答");
      return;
    }

    items.forEach((it) => {
      it.correct = judge(it.question, it.input);
    });

    // 同一份答卷只记一次错：用 attemptId 去重
    const firstTime = !attemptUsed(session.attemptId);
    if (firstTime) {
      markAttempt(session.attemptId);
      const wrongPoints = [...new Set(items.filter((it) => !it.correct).map((it) => it.question.knowledge_point))];
      wrongPoints.forEach(recordWrong);
    }

    session.submitted = true;
    saveSession(session);
    render();
  }

  function openVariant(pointName) {
    const items = demoVariantsFor(pointName);
    if (!items.length) {
      alert("该知识点暂无演示变式题，等甲提供题组后再试。");
      return;
    }
    saveSession({
      point: pointName,
      source: "演示样例",
      items: session && session.submitted ? session.items : [],
      submitted: true,
      attemptId: session ? session.attemptId : `quiz-${Date.now()}`,
      variant: {
        point: pointName,
        items: items.map((q) => ({ question: q, input: "", correct: null })),
        submitted: false,
      },
    });
    view = "variant";
    render();
  }

  function submitVariantSet() {
    const v = session && session.variant;
    if (!v || v.submitted) return;
    if (v.items.some((it) => !String(it.input || "").trim())) {
      alert("三题都要作答后再提交");
      return;
    }
    v.items.forEach((it) => {
      it.correct = judge(it.question, it.input);
    });
    v.submitted = true;
    if (v.items.every((it) => it.correct)) markMastered(v.point);
    saveSession(session);
    render();
  }

  /* ---------- 供甲调用：从日历/任务直达同一知识点的复练 ---------- */
  window.BuddyQuiz = {
    openVariant(pointName) {
      openVariant(pointName);
    },
    openWeak() {
      view = "weak";
      render();
    },
  };

  document.addEventListener("buddy:open-quiz", (e) => {
    const d = e.detail || {};
    if (d.view === "weak") view = "weak";
    else if (d.knowledgePoint) {
      const items = demoBankFor(d.knowledgePoint);
      if (items.length) {
        saveSession({
          point: d.knowledgePoint,
          source: "演示样例",
          items: items.slice(0, 3).map((q) => ({ question: q, input: "", correct: null })),
          submitted: false,
          attemptId: `quiz-${Date.now()}`,
        });
        view = "quiz";
      }
    }
    render();
  });

  /* ---------- 工具 ---------- */
  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function escapeAttr(s) {
    return escapeHtml(s).replace(/'/g, "&#39;");
  }

  AppState.subscribe(() => {
    // 状态变更时只重绘当前视图，避免打断答题输入
    if (view === "weak" || view === "setup") render();
  });

  render();
})();
