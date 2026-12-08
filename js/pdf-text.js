/* =========================================================
   PDF 文字层提取
   pdf-text.js — 原生实现：
   1. 解析 PDF 对象与页面资源，建立每个字体的 ToUnicode 映射
   2. 用 DecompressionStream 解压内容流
   3. 解析 Tf / Tj / TJ / Td / Tm 等文字操作符，按字体还原字符
   说明：只处理带文字层的 PDF；扫描件会返回空结果并提示改用图片识别
   ========================================================= */

(function (root) {
  'use strict';

  var ZJ = root.ZJ = root.ZJ || {};

  /* ---------------- 基础编解码 ---------------- */

  function latin1(bytes) {
    var out = '';
    var chunk = 0x8000;
    for (var i = 0; i < bytes.length; i += chunk) {
      out += String.fromCharCode.apply(null, bytes.subarray(i, Math.min(i + chunk, bytes.length)));
    }
    return out;
  }

  function inflate(bytes) {
    return new Promise(function (resolve, reject) {
      try {
        var ds = new DecompressionStream('deflate');
        var stream = new Blob([bytes]).stream().pipeThrough(ds);
        new Response(stream).arrayBuffer().then(function (buffer) {
          resolve(new Uint8Array(buffer));
        }).catch(reject);
      } catch (e) {
        reject(e);
      }
    });
  }

  /* ---------------- 对象解析 ---------------- */

  function parseObjects(bytes) {
    var raw = latin1(bytes);
    var objects = {};
    var re = /(\d+)\s+0\s+obj/g;
    var match;

    while ((match = re.exec(raw))) {
      var num = match[1];
      var start = match.index + match[0].length;
      var end = raw.indexOf('endobj', start);
      if (end === -1) continue;

      var body = raw.slice(start, end);
      var obj = { num: num, body: body, stream: null, dict: '', decoded: undefined };

      var streamMatch = /stream(?:\r\n|\n|\r)/.exec(body);
      if (streamMatch) {
        var dataStart = start + streamMatch.index + streamMatch[0].length;
        var dataEnd = raw.indexOf('endstream', dataStart);

        if (dataEnd !== -1) {
          var trimEnd = dataEnd;
          if (raw.charCodeAt(trimEnd - 1) === 10) trimEnd--;
          if (raw.charCodeAt(trimEnd - 1) === 13) trimEnd--;

          obj.stream = bytes.subarray(dataStart, trimEnd);
          obj.dict = body.slice(0, streamMatch.index);
        }
      }

      objects[num] = obj;
      re.lastIndex = end + 6;
    }

    return { raw: raw, objects: objects };
  }

  async function decodeObject(obj) {
    if (obj.decoded !== undefined) return obj.decoded;
    if (!obj.stream) {
      obj.decoded = '';
      return obj.decoded;
    }

    var dict = obj.dict || '';

    if (/FlateDecode/.test(dict)) {
      try {
        obj.decoded = latin1(await inflate(obj.stream));
      } catch (e) {
        obj.decoded = '';
      }
    } else if (!/\/Filter/.test(dict)) {
      obj.decoded = latin1(obj.stream);
    } else {
      obj.decoded = '';
    }

    return obj.decoded;
  }

  function matchRef(body, key) {
    var escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    var match = new RegExp(escaped + '\\s+(\\d+)\\s+0\\s+R').exec(body);
    return match ? match[1] : null;
  }

  /* ---------------- ToUnicode 映射 ---------------- */

  function hexToChars(hex) {
    hex = String(hex || '').replace(/\s+/g, '');
    var out = '';
    for (var i = 0; i + 4 <= hex.length; i += 4) {
      out += String.fromCharCode(parseInt(hex.slice(i, i + 4), 16));
    }
    return out;
  }

  function buildToUnicodeMap(text) {
    var map = new Map();

    function add(src, dst) {
      if (!src || !dst) return;
      map.set(src.toUpperCase(), hexToChars(dst));
    }

    var bfcharRe = /beginbfchar([\s\S]*?)endbfchar/g;
    var match;
    while ((match = bfcharRe.exec(text))) {
      var pairRe = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g;
      var pair;
      while ((pair = pairRe.exec(match[1]))) {
        add(pair[1], pair[2]);
      }
    }

    var bfrangeRe = /beginbfrange([\s\S]*?)endbfrange/g;
    while ((match = bfrangeRe.exec(text))) {
      var rangeRe = /<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*(?:<([0-9A-Fa-f]+)>|\[([^\]]*)\])/g;
      var range;
      while ((range = rangeRe.exec(match[1]))) {
        var lo = parseInt(range[1], 16);
        var hi = parseInt(range[2], 16);
        var width = range[1].length;

        if (range[3]) {
          var base = parseInt(range[3], 16);
          for (var code = lo; code <= hi; code++) {
            add(code.toString(16).padStart(width, '0'),
              (base + (code - lo)).toString(16).padStart(range[3].length, '0'));
          }
        } else if (range[4]) {
          var items = [];
          var itemRe = /<([0-9A-Fa-f]+)>/g;
          var item;
          while ((item = itemRe.exec(range[4]))) items.push(item[1]);
          for (var k = 0; k < items.length && lo + k <= hi; k++) {
            add((lo + k).toString(16).padStart(width, '0'), items[k]);
          }
        }
      }
    }

    return map;
  }

  function decodeHex(hex, map) {
    hex = String(hex || '').replace(/\s+/g, '');
    if (!hex) return '';
    if (hex.length % 2) hex += '0';

    var out = '';
    var ok = true;
    var i;

    if (hex.length % 4 === 0) {
      for (i = 0; i < hex.length; i += 4) {
        var code4 = hex.slice(i, i + 4).toUpperCase();
        if (map.has(code4)) out += map.get(code4);
        else { ok = false; break; }
      }
      if (ok) return out;
    }

    out = '';
    ok = true;
    for (i = 0; i < hex.length; i += 2) {
      var code2 = hex.slice(i, i + 2).toUpperCase();
      if (map.has(code2)) out += map.get(code2);
      else { ok = false; break; }
    }
    if (ok) return out;

    out = '';
    for (i = 0; i < hex.length; i += 2) {
      out += String.fromCharCode(parseInt(hex.slice(i, i + 2), 16));
    }
    return out;
  }

  /* ---------------- 内容流解析 ---------------- */

  function decodeEscape(ch) {
    switch (ch) {
      case 'n': return '\n';
      case 'r': return '\r';
      case 't': return '\t';
      case 'b': return '\b';
      case 'f': return '\f';
      case '(': return '(';
      case ')': return ')';
      case '\\': return '\\';
      case '\n': return '';
      case '\r': return '';
      default: return ch;
    }
  }

  function tokenize(content) {
    var tokens = [];
    var i = 0;
    var n = content.length;

    while (i < n) {
      var c = content.charAt(i);

      if (c === ' ' || c === '\n' || c === '\r' || c === '\t' || c === '\f' || c === '\v') {
        i++;
        continue;
      }

      if (c === '(') {
        var depth = 1;
        var j = i + 1;
        var out = '';

        while (j < n) {
          var ch = content.charAt(j);

          if (ch === '\\') {
            var next = content.charAt(j + 1);
            if (/[0-7]/.test(next)) {
              var oct = '';
              var k = j + 1;
              while (oct.length < 3 && /[0-7]/.test(content.charAt(k))) {
                oct += content.charAt(k);
                k++;
              }
              out += String.fromCharCode(parseInt(oct, 8));
              j = k;
              continue;
            }
            out += decodeEscape(next);
            j += 2;
            continue;
          }

          if (ch === '(') depth++;
          else if (ch === ')') {
            depth--;
            if (depth === 0) break;
          }

          out += ch;
          j++;
        }

        tokens.push({ t: 'str', v: out });
        i = j + 1;
        continue;
      }

      if (c === '<') {
        // 字典起始 << 不能当成十六进制字符串
        if (content.charAt(i + 1) === '<') {
          i += 2;
          continue;
        }
        var close = content.indexOf('>', i + 1);
        if (close === -1) { i++; continue; }
        tokens.push({ t: 'hex', v: content.slice(i + 1, close) });
        i = close + 1;
        continue;
      }

      if (c === '[') { tokens.push({ t: '[' }); i++; continue; }
      if (c === ']') { tokens.push({ t: ']' }); i++; continue; }

      if (c === '/') {
        var endName = i + 1;
        while (endName < n && !/[\s\[\]<>()\/]/.test(content.charAt(endName))) endName++;
        tokens.push({ t: 'name', v: content.slice(i + 1, endName) });
        i = endName;
        continue;
      }

      if (/[A-Za-z'"]/.test(c)) {
        var endOp = i;
        while (endOp < n && /[A-Za-z'"]/.test(content.charAt(endOp))) endOp++;
        tokens.push({ t: 'op', v: content.slice(i, endOp) });
        i = endOp;
        continue;
      }

      if (/[-+.\d]/.test(c)) {
        var endNum = i;
        while (endNum < n && /[-+.\d]/.test(content.charAt(endNum))) endNum++;
        var num = parseFloat(content.slice(i, endNum));
        if (!isNaN(num)) tokens.push({ t: 'num', v: num });
        i = endNum;
        continue;
      }

      i++;
    }

    return tokens;
  }

  function numsBefore(tokens, index, count) {
    var nums = [];
    var j = index - 1;
    while (j >= 0 && nums.length < count) {
      if (tokens[j].t === 'num') nums.unshift(tokens[j].v);
      else break;
      j--;
    }
    return nums.length === count ? nums : null;
  }

  function fontNameBefore(tokens, index) {
    for (var j = index - 1; j >= 0; j--) {
      if (tokens[j].t === 'name') return tokens[j].v;
      if (tokens[j].t === 'op') return null;
    }
    return null;
  }

  function decodeUtf16Hex(hex) {
    hex = String(hex || '').replace(/\s+/g, '');
    if (hex.slice(0, 4).toUpperCase() === 'FEFF') hex = hex.slice(4);
    if (hex.length % 4) hex = hex.padEnd(Math.ceil(hex.length / 4) * 4, '0');

    var out = '';
    for (var i = 0; i < hex.length; i += 4) {
      out += String.fromCharCode(parseInt(hex.slice(i, i + 4), 16));
    }
    return out;
  }

  function extractFromContent(content, fontMaps) {
    var tokens = tokenize(content);
    var out = '';
    var pending = [];
    var lastY = null;
    var lineY = null;
    var arrayDepth = 0;
    var currentMap = fontMaps.__fallback || new Map();
    var actualText = null;
    var expectActualText = false;

    function flush() {
      if (pending.length) {
        out += pending.join('');
        pending = [];
      }
    }

    function showText() {
      if (actualText !== null) {
        out += actualText;
        actualText = null;
        pending = [];
      } else {
        flush();
      }
    }

    for (var i = 0; i < tokens.length; i++) {
      var token = tokens[i];

      if (token.t === 'str') { pending.push(token.v); continue; }

      if (token.t === 'name') {
        if (token.v === 'ActualText') expectActualText = true;
        continue;
      }

      if (token.t === 'hex') {
        // /ActualText <FEFF...> 是“实际文本”，不是要显示的字形
        if (expectActualText) {
          actualText = decodeUtf16Hex(token.v);
          expectActualText = false;
          continue;
        }
        pending.push(decodeHex(token.v, currentMap));
        continue;
      }
      if (token.t === '[') { arrayDepth++; continue; }
      if (token.t === ']') { arrayDepth = Math.max(0, arrayDepth - 1); continue; }
      if (token.t === 'num') {
        if (arrayDepth > 0 && token.v < -180) pending.push(' ');
        continue;
      }
      if (token.t !== 'op') continue;

      // 跳过内联图片（BI ... ID ... EI），避免把二进制像素当成文字
      if (token.v === 'BI') {
        while (i + 1 < tokens.length) {
          i++;
          if (tokens[i].t === 'op' && tokens[i].v === 'EI') break;
        }
        continue;
      }

      switch (token.v) {
        case 'Tf': {
          var fontName = fontNameBefore(tokens, i);
          if (fontName && fontMaps[fontName]) currentMap = fontMaps[fontName];
          else currentMap = fontMaps.__fallback || new Map();
          break;
        }
        case 'Tj':
          showText();
          break;
        case "'":
        case '"':
          showText();
          out += '\n';
          lineY = null;
          lastY = null;
          break;
        case 'TJ':
          showText();
          break;
        case 'T*':
          flush();
          out += '\n';
          lineY = null;
          lastY = null;
          break;
        case 'Td':
        case 'TD': {
          var nums = numsBefore(tokens, i, 2);
          if (nums) {
            lineY = (lineY === null ? 0 : lineY) + nums[1];
            if (lastY !== null && Math.abs(lineY - lastY) > 2) out += '\n';
            lastY = lineY;
          }
          break;
        }
        case 'Tm': {
          var matrix = numsBefore(tokens, i, 6);
          if (matrix) {
            lineY = matrix[5];
            if (lastY !== null && Math.abs(lineY - lastY) > 2) out += '\n';
            lastY = lineY;
          }
          break;
        }
        case 'BT':
          lineY = null;
          break;
        case 'ET':
          flush();
          actualText = null;
          expectActualText = false;
          break;
        default:
          break;
      }
    }

    flush();
    return out;
  }

  /* ---------------- 页面资源 ---------------- */

  function getPageObjects(objects) {
    var pages = [];

    Object.keys(objects).forEach(function (num) {
      var body = objects[num].body;
      if (/\/Type\s*\/Page(?![s])/.test(body)) pages.push(objects[num]);
    });

    var root = null;
    Object.keys(objects).forEach(function (num) {
      var body = objects[num].body;
      if (/\/Type\s*\/Pages/.test(body) && !/\/Parent/.test(body)) root = objects[num];
    });

    if (root) {
      var kidsMatch = root.body.match(/\/Kids\s*\[([^\]]*)\]/);
      if (kidsMatch) {
        var order = [];
        var refRe = /(\d+)\s+0\s+R/g;
        var ref;
        while ((ref = refRe.exec(kidsMatch[1]))) order.push(ref[1]);

        var byNum = {};
        pages.forEach(function (page) { byNum[page.num] = page; });

        var ordered = order.map(function (num) { return byNum[num]; })
          .filter(Boolean);
        if (ordered.length) return ordered;
      }
    }

    return pages.sort(function (a, b) { return Number(a.num) - Number(b.num); });
  }

  async function buildFontMaps(objects, pageBody) {
    var maps = {};
    var fallback = new Map();

    var resourcesRef = matchRef(pageBody, '/Resources');
    var resourcesBody = resourcesRef && objects[resourcesRef]
      ? objects[resourcesRef].body
      : pageBody;

    var fontRef = matchRef(resourcesBody, '/Font');
    var fontBody = fontRef && objects[fontRef]
      ? objects[fontRef].body
      : resourcesBody;

    var fontRe = /\/([A-Za-z0-9#+._-]+)\s+(\d+)\s+0\s+R/g;
    var match;

    while ((match = fontRe.exec(fontBody))) {
      var fontName = match[1];
      var fontObj = objects[match[2]];
      if (!fontObj) continue;

      var toUnicodeRef = matchRef(fontObj.body, '/ToUnicode');
      if (!toUnicodeRef || !objects[toUnicodeRef]) continue;

      var decoded = await decodeObject(objects[toUnicodeRef]);
      var map = buildToUnicodeMap(decoded);

      maps[fontName] = map;
      map.forEach(function (value, key) {
        if (!fallback.has(key)) fallback.set(key, value);
      });
    }

    maps.__fallback = fallback;
    return maps;
  }

  function getContentRefs(pageBody) {
    var match = pageBody.match(/\/Contents\s*(\[[^\]]*\]|(\d+)\s+0\s+R)/);
    if (!match) return [];

    var refs = [];
    var refRe = /(\d+)\s+0\s+R/g;
    var ref;
    while ((ref = refRe.exec(match[1]))) refs.push(ref[1]);
    return refs;
  }

  /* ---------------- 文本清理与分块 ---------------- */

  function cleanText(text) {
    return String(text || '')
      .replace(/\u0000/g, '')
      .replace(/\r/g, '')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n[ \t]+/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .split('\n')
      .map(function (line) { return line.trim(); })
      .join('\n')
      .trim();
  }

  function joinLines(lines) {
    var out = '';
    lines.forEach(function (line, index) {
      if (index === 0) { out = line; return; }
      var prev = out.slice(-1);
      var next = line.charAt(0);
      var ascii = /[A-Za-z0-9]/;
      out += (ascii.test(prev) && ascii.test(next)) ? ' ' + line : line;
    });
    return out;
  }

  /**
   * PDF 文本转blocks
   * 行尾有句末标点、或本行较短时视为段落结束；短行且无标点视为小标题
   */
  function textToBlocks(text) {
    var lines = String(text || '').split('\n')
      .map(function (line) { return line.trim(); })
      .filter(Boolean);

    var blocks = [];
    var buffer = [];
    var ends = /[。！？；：.!?;:]$/;

    function flush() {
      if (!buffer.length) return;
      var joined = joinLines(buffer);
      if (buffer.length === 1 && joined.length <= 30 && !ends.test(joined)) {
        blocks.push({ type: 'h2', text: joined });
      } else {
        blocks.push({ type: 'p', text: joined });
      }
      buffer = [];
    }

    lines.forEach(function (line) {
      if (/^[·•\-–]\s+/.test(line)) {
        flush();
        blocks.push({ type: 'bullet', text: line.replace(/^[·•\-–]\s+/, '') });
        return;
      }
      if (/^\d+[.、)]\s+/.test(line)) {
        flush();
        blocks.push({ type: 'bullet', text: line.replace(/^\d+[.、)]\s+/, '') });
        return;
      }

      buffer.push(line);
      if (ends.test(line) || line.length < 24) flush();
    });

    flush();
    return blocks;
  }

  /* ---------------- 对外接口 ---------------- */

  async function extractPdfText(buffer) {
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('当前浏览器不支持 PDF 解压，请改用图片识别或手动录入。');
    }

    var bytes = new Uint8Array(buffer);
    var parsed = parseObjects(bytes);
    var objects = parsed.objects;
    var pages = getPageObjects(objects);
    var pageTexts = [];

    for (var i = 0; i < pages.length; i++) {
      var page = pages[i];
      var fontMaps = await buildFontMaps(objects, page.body);
      var refs = getContentRefs(page.body);
      var parts = [];

      for (var j = 0; j < refs.length; j++) {
        var contentObj = objects[refs[j]];
        if (!contentObj) continue;

        var decoded = await decodeObject(contentObj);
        if (decoded) parts.push(extractFromContent(decoded, fontMaps));
      }

      pageTexts.push(parts.join('\n'));
    }

    var text = cleanText(pageTexts.join('\n\n'));

    return {
      text: text,
      charCount: text.replace(/\s/g, '').length,
      blocks: textToBlocks(text)
    };
  }

  ZJ.pdfText = {
    extractPdfText: extractPdfText,
    textToBlocks: textToBlocks
  };
})(typeof window !== 'undefined' ? window : globalThis);
