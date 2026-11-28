/* ============================================================
 * 预览壳脚本（乙线自用，甲接入正式骨架后不需要本文件）
 * 职责：装载样例知识点、切页、接住首页发出的改期请求
 * ============================================================ */
(function () {
  const panels = document.querySelectorAll("[data-page-panel]");
  const navBtns = document.querySelectorAll(".pv-nav button");

  function go(page) {
    panels.forEach((p) => p.classList.toggle("is-active", p.getAttribute("data-page-panel") === page));
    navBtns.forEach((b) => b.classList.toggle("is-active", b.getAttribute("data-page") === page));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  navBtns.forEach((b) => b.addEventListener("click", () => go(b.getAttribute("data-page"))));

  document.addEventListener("buddy:open-quiz", () => go("quiz"));
  document.addEventListener("buddy:open-focus", () => go("focus"));

  document.addEventListener("buddy:reschedule-request", (e) => {
    const d = e.detail || {};
    const slot = document.querySelector("[data-reschedule-result]");
    if (slot) {
      slot.innerHTML = ` <b>已收到改期请求</b>：剩余 ${d.minutesLeft} 分钟，任务「${d.task ? d.task.knowledge_point : "无"}」。`;
    }
    go("home");
  });

  // 装载样例知识点（甲接入后由 app-state.js 提供同一字段）
  function loadPoints() {
    return fetch("../demo/sample-points.json")
      .then((r) => r.json())
      .then((data) => {
        AppState.update((draft) => {
          draft.points = data.knowledge_points || [];
        });
      })
      .catch((err) => console.warn("[preview] 样例知识点加载失败：", err));
  }

  loadPoints();

  document.querySelector("[data-reset]").addEventListener("click", () => {
    AppState.resetDemo();
    loadPoints();
    alert("演示数据已重置");
    go("home");
  });
})();
