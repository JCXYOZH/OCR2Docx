/* =========================================================
   本地大模型接入
   llm.js — 通过 OpenAI 兼容接口调用 llama-server
   默认地址：http://localhost:65535  密钥：sk-*******
   能力：图片 OCR、智能归类（标题 / 分类 / 标签 / 摘要）
   ========================================================= */

(function (root) {
  'use strict';

  var ZJ = root.ZJ = root.ZJ || {};
  var store = ZJ.store;

  var OCR_PROMPT = [
    '你是专业的中文笔记 OCR 引擎。请识别图片中的全部文字，要求：',
    '1. 严格按原文输出，手写与印刷体都要尽力识别，不要翻译、不要改写、不要补充原文没有的内容；',
    '2. 保留原有的标题、段落、列表结构：标题用 # 或 ## 标记，列表用 - 标记，引用用 > 标记；',
    '3. 公式、符号、英文单词保持原样；无法确认的字用 □ 代替；',
    '4. 只输出识别到的文字，不要输出“识别结果”之类的说明。'
  ].join('\n');

  function getSettings() {
    return store.getSettings();
  }

  function baseUrlOf(settings) {
    return String((settings && settings.baseUrl) || '').replace(/\/+$/, '');
  }

  function baseUrl() {
    return baseUrlOf(getSettings());
  }

  function friendlyError(error) {
    var message = String((error && error.message) || error || '');
    var lower = message.toLowerCase();

    if (/image|vision|multimodal|mmproj|picture|视觉|图片/.test(lower) && !/无法连接/.test(message)) {
      return '当前模型不支持图片识别。请改用手动录入，或更换支持视觉的本地模型。';
    }
    if (/401|unauthorized|api.?key|密钥/.test(lower)) {
      return 'API Key 校验失败，请检查「模型设置」中的密钥。';
    }
    if (/timeout|超时|aborted/.test(lower)) {
      return '请求超时，请确认本地模型仍在运行，或稍后重试。';
    }
    if (/failed to fetch|networkerror|load failed/i.test(lower)) {
      return '无法连接本地模型服务，请先运行 start-qwen3.6.bat，并检查服务地址与端口。';
    }
    if (/json|unexpected token|parse/i.test(lower)) {
      return '模型返回的内容不是有效 JSON，请重试或更换模型。';
    }
    return message || '操作失败，请稍后重试。';
  }

  async function request(path, options) {
    options = options || {};
    var settings = Object.assign(getSettings(), options.settings || {});
    var controller = new AbortController();
    var timer = setTimeout(function () { controller.abort(); }, options.timeout || 60000);

    try {
      var response = await fetch(baseUrlOf(settings) + path, {
        method: options.method || 'GET',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ' + (settings.apiKey || '')
        },
        body: options.body,
        signal: controller.signal
      });

      var raw = await response.text();
      var data = null;
      try { data = JSON.parse(raw); } catch (e) { /* 非 JSON 响应 */ }

      if (!response.ok) {
        var message = (data && data.error && (data.error.message || data.error)) || raw.slice(0, 200) || ('HTTP ' + response.status);
        var error = new Error(typeof message === 'string' ? message : JSON.stringify(message));
        error.status = response.status;
        throw error;
      }

      return data;
    } catch (e) {
      if (e.name === 'AbortError') {
        throw new Error('请求超时，请确认本地模型仍在运行。');
      }
      if (e instanceof TypeError) {
        throw new Error('无法连接本地模型服务，请先运行 start-qwen3.6.bat，并检查服务地址与端口。');
      }
      throw e;
    } finally {
      clearTimeout(timer);
    }
  }

  async function chat(messages, options) {
    options = options || {};
    var settings = getSettings();

    var data = await request('/v1/chat/completions', {
      method: 'POST',
      timeout: options.timeout || 60000,
      body: JSON.stringify({
        model: settings.model,
        messages: messages,
        temperature: options.temperature == null ? 0.2 : options.temperature,
        max_tokens: options.maxTokens || 2048,
        stream: false
      })
    });

    var content = data &&
      data.choices &&
      data.choices[0] &&
      data.choices[0].message &&
      data.choices[0].message.content;

    if (typeof content !== 'string') {
      throw new Error('模型没有返回文本内容。');
    }

    return content.trim();
  }

  /** 测试连接：读取 /v1/models，可传入临时配置 */
  async function testConnection(override) {
    var data = await request('/v1/models', { timeout: 15000, settings: override || {} });
    var list = (data && data.data) || [];
    return list.map(function (item) { return item.id; }).filter(Boolean);
  }

  /** 图片 OCR：把图片转为 Markdown 结构文本 */
  async function ocrImage(dataUrl) {
    var content = await chat([{
      role: 'user',
      content: [
        { type: 'text', text: OCR_PROMPT },
        { type: 'image_url', image_url: { url: dataUrl } }
      ]
    }], {
      temperature: 0.1,
      maxTokens: 4096,
      timeout: 180000
    });

    return content;
  }

  function parseJsonObject(text) {
    var source = String(text || '').trim();
    source = source.replace(/^```(?:json)?/i, '').replace(/```$/i, '').trim();

    var start = source.indexOf('{');
    var end = source.lastIndexOf('}');
    if (start >= 0 && end > start) source = source.slice(start, end + 1);

    var parsed = JSON.parse(source);

    return {
      title: String(parsed.title || '').trim().slice(0, 50),
      categoryName: String(parsed.categoryName || '').trim().slice(0, 20),
      categoryType: ['course', 'topic', 'project', 'custom'].indexOf(parsed.categoryType) >= 0
        ? parsed.categoryType
        : 'custom',
      tags: Array.isArray(parsed.tags)
        ? parsed.tags.map(function (tag) { return String(tag).trim().slice(0, 12); }).filter(Boolean).slice(0, 5)
        : [],
      summary: String(parsed.summary || '').trim().slice(0, 200)
    };
  }

  /** 智能归类：推荐标题、分类、标签与摘要 */
  async function suggestMeta(text) {
    var categories = ZJ.store.getCategories();
    var categoryText = categories.map(function (category) {
      return ZJ.typeLabel(category.type) + ' / ' + category.name;
    }).join('、') || '暂无';

    var prompt = [
      '你是笔记整理助手。请阅读下面的笔记内容，为它推荐归档信息。',
      '',
      '现有分类：' + categoryText,
      '',
      '要求：',
      '1. 分类优先从现有分类中选择；只有全部不合适时才新建；',
      '2. 标签 2 到 4 个，每个不超过 8 个字；',
      '3. 摘要不超过 60 个字，概括核心内容；',
      '4. 只输出一个 JSON 对象，不要输出 Markdown 代码块或任何解释。',
      '',
      'JSON 字段：',
      '{"title":"文档标题（20字以内）","categoryName":"分类名称","categoryType":"course|topic|project|custom","tags":["标签1","标签2"],"summary":"内容摘要"}',
      '',
      '笔记内容：',
      String(text || '').slice(0, 3000)
    ].join('\n');

    var content = await chat([{ role: 'user', content: prompt }], {
      temperature: 0.2,
      maxTokens: 1024,
      timeout: 90000
    });

    return parseJsonObject(content);
  }

  ZJ.llm = {
    getSettings: getSettings,
    baseUrl: baseUrl,
    chat: chat,
    testConnection: testConnection,
    ocrImage: ocrImage,
    suggestMeta: suggestMeta,
    friendlyError: friendlyError
  };
})(window);
