/* ============================================================
 * 乙线自检脚本：在真实 DOM 上点击真实按钮，断言全局状态
 * 结果写入右下角面板，同时更新 document.title
 * ============================================================ */
(function () {
  const results = [];
  const list = document.getElementById("st-list");
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const $ = (sel, ctx) => (ctx || document).querySelector(sel);
  const $$ = (sel, ctx) => Array.from((ctx || document).querySelectorAll(sel));

  function assert(name, cond, detail) {
    results.push({ name, ok: !!cond, detail: detail || "" });
    renderResults();
    return !!cond;
  }

  function renderResults() {
    const okCount = results.filter((r) => r.ok).length;
    list.innerHTML = results
      .map(
        (r) =>
          `<div class="st-item"><span class="${r.ok ? "st-ok" : "st-fail"}">${r.ok ? "PASS" : "FAIL"}</span><span>${r.name}<br><span class="st-detail">${r.detail}</span></span></div>`
      )
      .join("") +
      `<p style="margin-top:8px"><b>${okCount} / ${results.length} 项通过</b></p>`;
    document.title = `SELFTEST ${okCount}/${results.length}`;
  }

  window.addEventListener("error", (e) => assert("无未捕获异常", false, e.message));
  window.addEventListener("unhandledrejection", (e) => assert("无未处理的 Promise 异常", false, String(e.reason)));

  function click(el) {
    if (!el) throw new Error("找不到要点击的元素");
    el.click();
  }

  function setInput(el, value) {
    el.value = value;
    el.dispatchEvent(new Event("input", { bubbles: true }));
  }

  function answerAll(answerMap) {
    // answerMap: { 题号: "C" 或 "4" }
    Object.keys(answerMap).forEach((idx) => {
      const holder = $(`[data-answer="${idx}"]`);
      const val = answerMap[idx];
      if (!holder) throw new Error(`第 ${idx} 题没有作答区`);
      if (holder.classList.contains("sb-options")) {
        click(holder.querySelector(`[data-key="${val}"]`));
      } else {
        setInput(holder, val);
      }
    });
  }

  function weakOf(name) {
    return (AppState.get().weak || []).find((w) => w.knowledge_point === name);
  }

  async function run() {
    const POINT = "矩阵初等行变换对行列式的影响";
    AppState.resetDemo();
    const pointsData = await fetch("../demo/sample-points.json").then((r) => r.json());
    AppState.update((draft) => {
      draft.points = pointsData.knowledge_points;
    });
    await sleep(400);

    /* 1. 首页渲染 */
    const homeText = $("[data-buddy-home]").textContent;
    assert("首页显示考试倒计时", /距《线性代数/.test(homeText), homeText.slice(0, 40));
    assert("首页显示今日任务", /看讲义原文 10 分钟/.test(homeText), "任务文案存在");
    assert("首页显示薄弱提醒与专注累计", /待攻克知识点/.test(homeText) && /累计专注/.test(homeText), "两个统计块存在");

    /* 2. 勾选任务写回 done，再取消 */
    click($('[data-toggle-index="0"]'));
    await sleep(150);
    assert(
      "勾选任务写回 done=true",
      AppState.get().tasks[0].items[0].done === true,
      "state.tasks[0].items[0].done = true"
    );
    click($('[data-toggle-index="0"]'));
    await sleep(150);
    assert("取消勾选写回 done=false", AppState.get().tasks[0].items[0].done === false, "再点一次恢复 false");
    click($('[data-toggle-index="0"]'));
    await sleep(100);

    /* 3. 首页 → 薄弱清单 */
    click($('[data-action="open-weak"]'));
    await sleep(200);
    assert("首页可跳转到薄弱清单", $('[data-buddy-quiz]').textContent.includes("待攻克"), "自测页切到薄弱视图");

    /* 4. 出题：2 错 1 对 */
    click($('[data-view="setup"]'));
    await sleep(200);
    const pointSel = $("[data-point]");
    pointSel.value = POINT;
    pointSel.dispatchEvent(new Event("change", { bubbles: true }));
    $("[data-count]").value = "3";
    click($('[data-action="generate"]'));
    await sleep(300);
    assert("生成 3 题模拟卷", $$(".sb-quiz-card").length === 3, "题卡数量 3");

    answerAll({ 0: "4", 1: "A", 2: "15" }); // 第 1、2 题错误，第 3 题正确
    click($('[data-action="submit"]'));
    await sleep(300);
    const w1 = weakOf(POINT);
    assert("答错后写入薄弱清单", !!w1 && w1.status === "待攻克" && w1.wrong_count === 1, JSON.stringify(w1));
    assert("提交后显示解析与出处", /正确答案/.test($('[data-buddy-quiz]').textContent) && /出处/.test($('[data-buddy-quiz]').textContent), "解析、出处均出现");
    const attemptCount = Object.keys(JSON.parse(localStorage.getItem("buddy_quiz_attempts_v1") || "{}")).length;
    assert("同一份答卷只记一次错", attemptCount === 1, `attempt 记录数 ${attemptCount}`);

    /* 5. 举一反三：先错 2 题，再全对 */
    click($('[data-view="weak"]'));
    await sleep(200);
    click($("[data-variant]"));
    await sleep(250);
    answerAll({ 0: "6", 1: "A", 2: "-3" }); // 第 2 题错误，答对 2 / 3
    click($('[data-action="submit-variant"]'));
    await sleep(250);
    assert("举一反三 2/3 仍待攻克", weakOf(POINT).status === "待攻克", weakOf(POINT).status);
    assert("2/3 后可以再练一轮", !!$('[data-action="retry-variant"]'), "「再练一轮」按钮存在");

    click($('[data-action="retry-variant"]'));
    await sleep(250);
    answerAll({ 0: "6", 1: "B", 2: "-3" });
    click($('[data-action="submit-variant"]'));
    await sleep(250);
    assert("举一反三 3/3 标记已攻克", weakOf(POINT).status === "已攻克", weakOf(POINT).status);

    /* 6. 专注：暂停不计时、结束只写一条 */
    click($('.pv-nav button[data-page="focus"]'));
    await sleep(250);
    click($('[data-duration="10"]'));
    const bind = $("[data-bind]");
    bind.value = POINT;
    bind.dispatchEvent(new Event("change", { bubbles: true }));
    click($('[data-action="start"]'));
    await sleep(1200);
    click($('[data-action="pause"]'));
    const pausedTime = $("[data-time]").textContent;
    await sleep(900);
    const stillPaused = $("[data-time]").textContent;
    assert("暂停期间倒计时不走", pausedTime === stillPaused, `${pausedTime} → ${stillPaused}`);
    click($('[data-action="resume"]'));
    await sleep(700);
    click($('[data-action="end"]'));
    await sleep(300);
    const recs = AppState.get().focus_records;
    assert("结束只写一条专注记录", recs.length === 1, JSON.stringify(recs));
    assert(
      "专注记录字段合规",
      recs.length === 1 && typeof recs[0].date === "string" && typeof recs[0].minutes === "number" && "knowledge_point" in recs[0],
      JSON.stringify(recs[0])
    );

    /* 7. 刷新后仍保留（读 localStorage 原始内容） */
    const raw = JSON.parse(localStorage.getItem("buddy_app_state_v1"));
    assert(
      "localStorage 持久化薄弱与任务状态",
      raw.weak[0].status === "已攻克" && raw.tasks[0].items[0].done === true && raw.focus_records.length === 1,
      "状态已落盘"
    );

    /* 8. 回到首页看闭环结果 */
    click($('.pv-nav button[data-page="home"]'));
    await sleep(300);
    const finalHome = $("[data-buddy-home]").textContent;
    assert("首页同步显示已攻克与专注时长", /已攻克/.test(finalHome) && /1 分钟|分钟/.test(finalHome), finalHome.replace(/\s+/g, " ").slice(0, 60));

    const pass = results.filter((r) => r.ok).length;
    document.title = `SELFTEST ${pass}/${results.length}`;
    window.__selftestDone = true;
  }

  run().catch((e) => {
    assert("自检流程执行", false, e.message);
    window.__selftestDone = true;
  });
})();
