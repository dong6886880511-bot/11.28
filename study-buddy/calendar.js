(function (global) {
  "use strict";
  function addDays(date, count) {
    const day = new Date(date + "T00:00:00Z");
    day.setUTCDate(day.getUTCDate() + count);
    return day.toISOString().slice(0, 10);
  }

  function dateIsValid(date) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
    try { return addDays(date, 0) === date; } catch { return false; }
  }

  function minutes(value) {
    const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value || "");
    return match ? Number(match[1]) * 60 + Number(match[2]) : NaN;
  }

  function time(value) {
    const part = String(Math.floor(value / 60)).padStart(2, "0");
    return part + ":" + String(value % 60).padStart(2, "0");
  }

  function overlap(a, b) {
    if (a.date !== b.date) return 0;
    return Math.max(0, Math.min(a.end, b.end) - Math.max(a.start, b.start));
  }

  function freeSlots(slot, blockers) {
    let start = slot.start;
    const result = [];
    for (const event of blockers.filter((item) => overlap(slot, item)).sort((a, b) => a.start - b.start)) {
      if (start < event.start) result.push({ ...slot, start, end: event.start });
      start = Math.max(start, event.end);
    }
    if (start < slot.end) result.push({ ...slot, start });
    return result;
  }

  function csvRows(text) {
    const rows = [];
    let row = [], field = "", quoted = false;
    text = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
    for (let i = 0; i < text.length; i++) {
      const character = text[i];
      if (character === '"' && quoted && text[i + 1] === '"') { field += '"'; i++; }
      else if (character === '"') quoted = !quoted;
      else if (!quoted && (character === "," || character === "\n")) {
        row.push(field.trim());
        field = "";
        if (character === "\n") { if (row.some(Boolean)) rows.push(row); row = []; }
      } else field += character;
    }
    if (quoted) throw new Error("CSV 有未闭合的引号。");
    row.push(field.trim());
    if (row.some(Boolean)) rows.push(row);
    return rows;
  }

  function parseCsv(text, monday) {
    if (!dateIsValid(monday) || new Date(monday + "T00:00:00Z").getUTCDay() !== 1) {
      throw new Error("请为课表选择对应周的周一日期。");
    }
    const [header = [], ...rows] = csvRows(text);
    const columns = ["星期", "开始时间", "结束时间", "课程"].map((field) => header.indexOf(field));
    if (columns.includes(-1)) throw new Error("CSV 需要包含星期、开始时间、结束时间和课程。");
    const events = [], warnings = [];
    rows.forEach((row, index) => {
      const [weekday, startTime, endTime, title] = columns.map((column) => row[column]);
      const label = (weekday || "").replace(/^(星期|周)/, "");
      const offset = /^[1-7]$/.test(label) ? Number(label) - 1 : /^[一二三四五六日天]$/.test(label) ? "一二三四五六日".indexOf(label === "天" ? "日" : label) : -1;
      const start = minutes(startTime), end = minutes(endTime);
      if (!label || offset < 0 || !title || !(start < end)) { warnings.push("第 " + (index + 2) + " 行缺少有效日期、时段或课程。"); return; }
      events.push({ date: addDays(monday, offset), title, start, end });
    });
    return { events, warnings };
  }

  function parseIcsTime(value, zone) {
    const match = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/.exec(value || "");
    if (!match || (zone && zone !== "Asia/Shanghai" && zone !== "UTC")) throw new Error("日期格式或时区不受支持。");
    const [, year, month, day, hour, minute, second, utc] = match;
    let date = year + "-" + month + "-" + day;
    let parsed = hour ? minutes(hour + ":" + minute) : 0;
    if (!dateIsValid(date) || !Number.isFinite(parsed) || Number(second) > 59) throw new Error("日期或时间无效。");
    if (utc || zone === "UTC") { parsed += 480; if (parsed >= 1440) { date = addDays(date, 1); parsed -= 1440; } }
    return { date, minutes: parsed };
  }

  function parseIcs(text) {
    const events = [], warnings = [];
    const lines = text.replace(/\r\n?/g, "\n").replace(/\n[ \t]/g, "").split("\n");
    let entry = null;
    for (const line of lines) {
      if (line === "BEGIN:VEVENT") { entry = {}; continue; }
      if (!entry) continue;
      if (line === "END:VEVENT") {
        const title = (entry.SUMMARY?.value || "日历活动").replace(/\\[nN]/g, " ").replace(/\\([,;\\])/g, "$1");
        try {
          if (entry.RRULE || entry.RDATE || entry.DURATION) throw new Error("此版导入有明确起止的单次活动。");
          const start = parseIcsTime(entry.DTSTART?.value, entry.DTSTART?.zone);
          const end = parseIcsTime(entry.DTEND?.value, entry.DTEND?.zone);
          if (end.date < start.date || (end.date === start.date && end.minutes <= start.minutes) || end.date > addDays(start.date, 31)) {
            throw new Error("活动时长无效或超过 31 天。");
          }
          for (let date = start.date; date <= end.date; date = addDays(date, 1)) {
            const startMinute = date === start.date ? start.minutes : 0;
            const endMinute = date === end.date ? end.minutes : 1440;
            if (startMinute < endMinute) events.push({ date, start: startMinute, end: endMinute, title });
          }
        } catch (error) { warnings.push(title + "：" + error.message); }
        entry = null;
        continue;
      }
      const index = line.indexOf(":");
      if (index < 1) continue;
      const [property, ...params] = line.slice(0, index).split(";");
      if (["SUMMARY", "DTSTART", "DTEND", "RRULE", "RDATE", "DURATION"].includes(property)) {
        const zone = params.find((item) => item.startsWith("TZID="))?.slice(5);
        entry[property] = { value: line.slice(index + 1), zone };
      }
    }
    return { events, warnings };
  }

  function mergeEvents(existing, events) {
    const key = (item) => JSON.stringify([item.date, item.start, item.end, item.title]);
    const map = new Map(existing.map((item) => [key(item), item]));
    for (const event of events) map.set(key(event), event);
    return [...map.values()].sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);
  }

  global.BuddyCalendar = { addDays, dateIsValid, minutes, time, overlap, freeSlots, parseCsv, parseIcs, mergeEvents };
})(globalThis);
