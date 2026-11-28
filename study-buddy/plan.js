(function (global) {
  "use strict";
  const { addDays, overlap, freeSlots, time } = global.BuddyCalendar;
  const intervals = [1, 2, 4, 7, 15, 30];

  function flat(state) {
    return state.tasks.flatMap(({ date, items }) => items.map((item) => ({ ...item, date })));
  }

  function group(tasks) {
    const days = new Map();
    for (const { date, ...item } of tasks.sort((a, b) => a.date.localeCompare(b.date) || (a.start ?? 0) - (b.start ?? 0))) {
      if (!days.has(date)) days.set(date, []);
      days.get(date).push(item);
    }
    return [...days.entries()].map(([date, items]) => ({ date, items }));
  }

  function weakScore(state, point) {
    const record = state.weak.find((item) => item.knowledge_point === point);
    return record?.status === "待攻克" ? Number(record.wrong_count || 0) + 1 : 0;
  }

  function nextSlot(date, exam, availability, blockers, duration) {
    const limit = addDays(date, 180);
    for (let current = date; current < exam && current <= limit; current = addDays(current, 1)) {
      const open = { date: current, start: availability.start, end: availability.end };
      const match = freeSlots(open, blockers).find((slot) => slot.end - slot.start >= duration);
      if (match) return { ...match, end: match.start + duration };
    }
    return null;
  }

  function createTask(point, description, slot, reason, options = {}) {
    return {
      id: global.crypto.randomUUID(), knowledge_point: point, task: description,
      done: false, ...slot, reason, ...options
    };
  }

  function generate(state) {
    const scheduled = flat(state).filter((task) => task.done || task.locked);
    const prior = scheduled.map((task) => task.knowledge_point);
    const ordered = [...state.points].sort((a, b) => weakScore(state, b.name) - weakScore(state, a.name));
    const unscheduled = [];
    for (const point of ordered) {
      if (prior.includes(point.name)) continue;
      const slot = nextSlot(state.demoDate, state.exam.date, state.availability, [...state.calendar, ...scheduled], 30);
      if (!slot) { unscheduled.push({ point: point.name, minutes: 30 }); continue; }
      const score = weakScore(state, point.name);
      const reason = score ? "自测有错题，优先安排回看原文与练习。" : "按考试日期和空闲时段安排首次复习。";
      scheduled.push(createTask(point.name, "回看原文 10 分钟，练习 20 分钟", slot, reason, { kind: "review" }));
      for (const day of intervals) {
        const due = addDays(slot.date, day);
        if (due >= state.exam.date || due > addDays(state.demoDate, 180)) break;
        const follow = nextSlot(due, state.exam.date, state.availability, [...state.calendar, ...scheduled], 10);
        // Keep the configured review interval. A blocked slot can be revisited in a later refresh.
        if (follow?.date === due) scheduled.push(createTask(point.name, "复练 10 分钟", follow, "首次复习后的第 " + day + " 天。", { kind: "practice" }));
      }
    }
    return { tasks: group(scheduled), unscheduled };
  }

  function collisions(state) {
    return flat(state).filter((task) => !task.done).flatMap((task) => state.calendar
      .map((event) => ({ task, event, minutes: overlap(task, event) }))
      .filter((entry) => entry.minutes > 0));
  }

  function split(state, id, minutesLeft) {
    const tasks = flat(state);
    const original = tasks.find((item) => item.id === id && !item.done);
    if (!original || original.kind !== "review") throw new Error("选一条未完成、包含阅读和练习的任务。");
    if (original.date >= state.exam.date) throw new Error("这条任务已到考试截止日。");
    const remainingTasks = tasks.filter((item) => item.id !== id);
    const blockers = [...state.calendar, ...remainingTasks];
    const duration = original.end - original.start;
    if (!Number.isInteger(minutesLeft) || minutesLeft < 1 || minutesLeft >= duration) throw new Error("剩余分钟数需要小于原任务时长。");
    const free = freeSlots(original, blockers);
    const cap = Math.min(minutesLeft, 10);
    const openNow = free.find((slot) => slot.end - slot.start >= cap) ||
      free.sort((a, b) => (b.end - b.start) - (a.end - a.start))[0];
    const readMinutes = openNow ? Math.min(minutesLeft, openNow.end - openNow.start, 10) : 0;
    const next = nextSlot(addDays(original.date, 1), state.exam.date, state.availability, blockers, duration - readMinutes);
    if (!next) throw new Error("考试前还缺 " + (duration - readMinutes) + " 分钟连续空档。可先调整可用时段。");
    const reason = "保留当前能完成的阅读，其余时间移到最近的空档。";
    const additions = [];
    if (readMinutes) {
      const read = { date: openNow.date, start: openNow.start, end: openNow.start + readMinutes };
      additions.push(createTask(original.knowledge_point, "回看讲义原文 " + readMinutes + " 分钟（" + time(read.start) + "–" + time(read.end) + "）",
        read, reason, { locked: true, kind: "reading" }));
    }
    const left = duration - readMinutes;
    const moved = readMinutes === 10 ? "复练 " : "回看剩余内容并复练 ";
    additions.push(createTask(original.knowledge_point, moved + left + " 分钟", next, reason, { locked: true, kind: "practice" }));
    return { additions, tasks: group([...remainingTasks, ...additions]) };
  }

  global.BuddyPlan = { flat, group, weakScore, generate, collisions, split };
})(globalThis);
