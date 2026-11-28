(function (global) {
  "use strict";
  const TEMPLATE_NAME = "study_buddy_knowledge_points_v1";
  const TEMPLATE_PROMPT = [
    "你是学习搭子。将用户提供的讲义原文整理成复习要点。输出且只输出一个 JSON 对象。",
    '{"knowledge_points":[{"name":"知识点名称","points":["要点"],"source":{"quote":"原文逐字引用","page":null}}]}',
    "最多 6 个知识点，每个最多 3 个要点。quote 必须直接来自输入的一段连续原文。不要编造页码或内容。"
  ].join("\n");
  const root = global.location?.hostname === "localhost" ? "localhost" : "127.0.0.1";
  const api = "http://" + root + ":5055/api";

  async function request(path, options = {}) {
    const parameters = { ...options, signal: AbortSignal.timeout(options.method === "POST" ? 55000 : 12000) };
    if (options.body) parameters.headers = { "Content-Type": "application/json" };
    const response = await fetch(api + path, parameters);
    if (!response.ok) throw new Error("Open Notebook 返回 HTTP " + response.status + "。请检查基座和模型设置。");
    return response.json();
  }

  function normalize(text) {
    return text.normalize("NFC").replace(/\s+/g, "");
  }

  function toPoints(output, original = null) {
    const json = typeof output === "string"
      ? JSON.parse(output.trim().replace(/^\x60\x60\x60(?:json)?\s*|\s*\x60\x60\x60$/gi, ""))
      : output;
    if (!Array.isArray(json?.knowledge_points)) throw new Error("返回内容缺少 knowledge_points。");
    const seen = new Set();
    const searchable = original === null ? null : normalize(original);
    const result = [];
    for (const entry of json.knowledge_points.slice(0, 12)) {
      const name = typeof entry?.name === "string" ? entry.name.trim() : "";
      const quote = typeof entry?.source?.quote === "string" ? entry.source.quote.trim() : "";
      const points = Array.isArray(entry?.points) ? entry.points.filter((p) => typeof p === "string" && p.trim()).slice(0, 4) : [];
      if (!name || seen.has(name) || !points.length || !quote) continue;
      if (searchable !== null && (normalize(quote).length < 8 || !searchable.includes(normalize(quote)))) continue;
      seen.add(name);
      result.push({ name, points, source: { quote, page: null } });
    }
    if (!result.length) throw new Error("没有通过原文核对的知识点，请换一份资料或重新生成。");
    return result;
  }

  let activeTemplate;
  async function getTemplate() {
    if (!activeTemplate) {
      activeTemplate = (async () => {
        const templates = await request("/transformations");
        const prior = templates.find((template) => template.name === TEMPLATE_NAME);
        if (prior) return prior;
        return request("/transformations", {
          method: "POST",
          body: JSON.stringify({ name: TEMPLATE_NAME, title: "学习搭子 · 知识点整理", description: "生成带原文依据的复习提纲", prompt: TEMPLATE_PROMPT, apply_default: false })
        });
      })().catch((error) => { activeTemplate = null; throw error; });
    }
    return activeTemplate;
  }

  async function extract(sourceId) {
    const defaults = await request("/models/defaults");
    if (!defaults.default_chat_model) throw new Error("请在 Open Notebook 设置 DeepSeek 默认对话模型。");
    const model = (await request("/models")).find((entry) => entry.id === defaults.default_chat_model);
    if (model?.provider !== "deepseek") throw new Error("请在 Open Notebook 将默认对话模型设为 DeepSeek。");
    const source = await request("/sources/" + encodeURIComponent(sourceId));
    const original = source.full_text?.trim();
    if (!original) throw new Error("资料还没有可读文本。请确认上传后已完成解析。");
    const excerpt = original.slice(0, 24000);
    const transformation = await getTemplate();
    const result = await request("/transformations/execute", {
      method: "POST",
      body: JSON.stringify({ transformation_id: transformation.id, input_text: excerpt, model_id: model.id })
    });
    return { points: toPoints(result.output, excerpt), title: source.title, partial: excerpt.length < original.length };
  }

  global.BuddyOrganize = {
    request, toPoints, extract,
    notebooks: () => request("/notebooks"),
    sources: (notebookId) => request("/sources?notebook_id=" + encodeURIComponent(notebookId))
  };
})(globalThis);
