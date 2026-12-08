/* =========================================================
   Word 导出
   docx.js — 不依赖任何第三方库，手写 ZIP（存储方式）与 OOXML
   生成标准 .docx，可被 Word / WPS 正常打开和编辑
   ========================================================= */

(function (root) {
  'use strict';

  var ZJ = root.ZJ = root.ZJ || {};

  /* ---------------- CRC32 ---------------- */

  var CRC_TABLE = (function () {
    var table = new Uint32Array(256);
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) {
        c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
      }
      table[n] = c >>> 0;
    }
    return table;
  })();

  function crc32(bytes) {
    var crc = 0xFFFFFFFF;
    for (var i = 0; i < bytes.length; i++) {
      crc = CRC_TABLE[(crc ^ bytes[i]) & 0xFF] ^ (crc >>> 8);
    }
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }

  /* ---------------- ZIP（Store 方式，不压缩） ---------------- */

  function encodeText(text) {
    return new TextEncoder().encode(text);
  }

  /**
   * 生成 ZIP 文件
   * entries: [{ name: 'word/document.xml', data: Uint8Array }]
   */
  function createZip(entries) {
    var now = new Date();
    var dosTime = ((now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1)) & 0xFFFF;
    var dosDate = (((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()) & 0xFFFF;

    var localChunks = [];
    var centralEntries = [];
    var offset = 0;

    entries.forEach(function (entry) {
      var nameBytes = encodeText(entry.name);
      var data = entry.data;
      var crc = crc32(data);

      var local = new Uint8Array(30 + nameBytes.length);
      var lv = new DataView(local.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true);          // version needed
      lv.setUint16(6, 0x0800, true);      // UTF-8 文件名
      lv.setUint16(8, 0, true);           // store
      lv.setUint16(10, dosTime, true);
      lv.setUint16(12, dosDate, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, data.length, true);
      lv.setUint32(22, data.length, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      local.set(nameBytes, 30);

      localChunks.push(local, data);
      centralEntries.push({
        nameBytes: nameBytes,
        crc: crc,
        size: data.length,
        offset: offset
      });
      offset += local.length + data.length;
    });

    var centralChunks = [];
    var centralSize = 0;

    centralEntries.forEach(function (entry) {
      var record = new Uint8Array(46 + entry.nameBytes.length);
      var cv = new DataView(record.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);          // version made by
      cv.setUint16(6, 20, true);          // version needed
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, dosTime, true);
      cv.setUint16(14, dosDate, true);
      cv.setUint32(16, entry.crc, true);
      cv.setUint32(20, entry.size, true);
      cv.setUint32(24, entry.size, true);
      cv.setUint16(28, entry.nameBytes.length, true);
      cv.setUint16(30, 0, true);          // extra length
      cv.setUint16(32, 0, true);          // comment length
      cv.setUint16(34, 0, true);          // disk start
      cv.setUint16(36, 0, true);          // internal attrs
      cv.setUint32(38, 0, true);          // external attrs
      cv.setUint32(42, entry.offset, true);
      record.set(entry.nameBytes, 46);

      centralChunks.push(record);
      centralSize += record.length;
    });

    var end = new Uint8Array(22);
    var ev = new DataView(end.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, centralEntries.length, true);
    ev.setUint16(10, centralEntries.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    var total = offset + centralSize + 22;
    var output = new Uint8Array(total);
    var position = 0;

    localChunks.forEach(function (chunk) {
      output.set(chunk, position);
      position += chunk.length;
    });
    centralChunks.forEach(function (chunk) {
      output.set(chunk, position);
      position += chunk.length;
    });
    output.set(end, position);

    return output;
  }

  /* ---------------- XML 工具 ---------------- */

  function xmlEscape(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  function run(text, options) {
    options = options || {};
    var rPr = '';

    if (options.bold) rPr += '<w:b/><w:bCs/>';
    if (options.italic) rPr += '<w:i/><w:iCs/>';
    if (options.color) rPr += '<w:color w:val="' + options.color + '"/>';
    if (options.size) {
      rPr += '<w:sz w:val="' + options.size + '"/><w:szCs w:val="' + options.size + '"/>';
    }
    if (options.font) {
      rPr += '<w:rFonts w:eastAsia="' + options.font + '"/>';
    }

    var content = '';
    String(text == null ? '' : text).split(/\r?\n/).forEach(function (line, index) {
      if (index > 0) content += '<w:br/>';
      content += '<w:t xml:space="preserve">' + xmlEscape(line) + '</w:t>';
    });

    return '<w:r>' + (rPr ? '<w:rPr>' + rPr + '</w:rPr>' : '') + content + '</w:r>';
  }

  function paragraph(text, style, options) {
    options = options || {};
    var pPr = '';

    if (style) pPr += '<w:pStyle w:val="' + style + '"/>';
    if (options.indent != null) {
      pPr += '<w:ind w:left="' + options.indent + '" w:hanging="' + (options.hanging || 0) + '"/>';
    }
    if (options.align) pPr += '<w:jc w:val="' + options.align + '"/>';
    if (options.spacing) {
      pPr += '<w:spacing w:before="' + options.spacing[0] + '" w:after="' + options.spacing[1] + '"/>';
    }

    return '<w:p>' + (pPr ? '<w:pPr>' + pPr + '</w:pPr>' : '') + run(text, options) + '</w:p>';
  }

  /* ---------------- OOXML 片段 ---------------- */

  function contentTypesXml() {
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
        '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
        '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' +
        '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>' +
      '</Types>';
  }

  function rootRelsXml() {
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
        '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>' +
        '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>' +
      '</Relationships>';
  }

  function documentRelsXml() {
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
      '</Relationships>';
  }

  function stylesXml() {
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
      '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
        '<w:docDefaults>' +
          '<w:rPrDefault><w:rPr>' +
            '<w:rFonts w:ascii="Calibri" w:eastAsia="宋体" w:hAnsi="Calibri" w:cs="Calibri"/>' +
            '<w:sz w:val="22"/><w:szCs w:val="22"/>' +
            '<w:lang w:val="en-US" w:eastAsia="zh-CN" w:bidi="ar-SA"/>' +
          '</w:rPr></w:rPrDefault>' +
          '<w:pPrDefault><w:pPr>' +
            '<w:spacing w:after="120" w:line="360" w:lineRule="auto"/>' +
          '</w:pPr></w:pPrDefault>' +
        '</w:docDefaults>' +
        '<w:style w:type="paragraph" w:default="1" w:styleId="Normal">' +
          '<w:name w:val="Normal"/><w:qFormat/>' +
        '</w:style>' +
        '<w:style w:type="paragraph" w:styleId="Title">' +
          '<w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>' +
          '<w:pPr><w:spacing w:before="0" w:after="240"/><w:jc w:val="left"/></w:pPr>' +
          '<w:rPr><w:rFonts w:eastAsia="黑体"/><w:b/><w:sz w:val="40"/><w:szCs w:val="40"/></w:rPr>' +
        '</w:style>' +
        '<w:style w:type="paragraph" w:styleId="Heading1">' +
          '<w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>' +
          '<w:pPr><w:keepNext/><w:spacing w:before="280" w:after="140"/><w:outlineLvl w:val="0"/></w:pPr>' +
          '<w:rPr><w:rFonts w:eastAsia="黑体"/><w:b/><w:color w:val="1E1B16"/><w:sz w:val="32"/><w:szCs w:val="32"/></w:rPr>' +
        '</w:style>' +
        '<w:style w:type="paragraph" w:styleId="Heading2">' +
          '<w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>' +
          '<w:pPr><w:keepNext/><w:spacing w:before="240" w:after="120"/><w:outlineLvl w:val="1"/></w:pPr>' +
          '<w:rPr><w:rFonts w:eastAsia="黑体"/><w:b/><w:color w:val="1E1B16"/><w:sz w:val="28"/><w:szCs w:val="28"/></w:rPr>' +
        '</w:style>' +
        '<w:style w:type="paragraph" w:styleId="Heading3">' +
          '<w:name w:val="heading 3"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>' +
          '<w:pPr><w:keepNext/><w:spacing w:before="200" w:after="100"/><w:outlineLvl w:val="2"/></w:pPr>' +
          '<w:rPr><w:rFonts w:eastAsia="黑体"/><w:b/><w:color w:val="3D382F"/><w:sz w:val="24"/><w:szCs w:val="24"/></w:rPr>' +
        '</w:style>' +
        '<w:style w:type="paragraph" w:styleId="Quote">' +
          '<w:name w:val="Quote"/><w:basedOn w:val="Normal"/>' +
          '<w:pPr>' +
            '<w:pBdr><w:left w:val="single" w:sz="18" w:space="12" w:color="B23A2E"/></w:pBdr>' +
            '<w:ind w:left="420"/>' +
            '<w:spacing w:before="120" w:after="180"/>' +
          '</w:pPr>' +
          '<w:rPr><w:i/><w:color w:val="6B6459"/></w:rPr>' +
        '</w:style>' +
      '</w:styles>';
  }

  function documentXml(bodyXml) {
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ' +
        'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
        '<w:body>' + bodyXml +
          '<w:sectPr>' +
            '<w:pgSz w:w="11906" w:h="16838"/>' +
            '<w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" ' +
              'w:header="851" w:footer="992" w:gutter="0"/>' +
            '<w:cols w:space="425"/>' +
            '<w:docGrid w:type="lines" w:linePitch="312"/>' +
          '</w:sectPr>' +
        '</w:body>' +
      '</w:document>';
  }

  function coreXml(title, now) {
    var created = now.toISOString().replace(/\.\d{3}Z$/, 'Z');
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
      '<cp:coreProperties ' +
        'xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" ' +
        'xmlns:dc="http://purl.org/dc/elements/1.1/" ' +
        'xmlns:dcterms="http://purl.org/dc/terms/" ' +
        'xmlns:dcmitype="http://purl.org/dc/dcmitype/" ' +
        'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
        '<dc:title>' + xmlEscape(title) + '</dc:title>' +
        '<dc:creator>纸间笔记</dc:creator>' +
        '<cp:lastModifiedBy>纸间笔记</cp:lastModifiedBy>' +
        '<dcterms:created xsi:type="dcterms:W3CDTF">' + created + '</dcterms:created>' +
        '<dcterms:modified xsi:type="dcterms:W3CDTF">' + created + '</dcterms:modified>' +
      '</cp:coreProperties>';
  }

  function appXml() {
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
      '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" ' +
        'xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">' +
        '<Application>纸间笔记</Application>' +
        '<DocSecurity>0</DocSecurity>' +
        '<ScaleCrop>false</ScaleCrop>' +
        '<Company>Web 前端开发课程作品</Company>' +
        '<LinksUpToDate>false</LinksUpToDate>' +
        '<SharedDoc>false</SharedDoc>' +
        '<HyperlinksChanged>false</HyperlinksChanged>' +
        '<AppVersion>16.0000</AppVersion>' +
      '</Properties>';
  }

  /* ---------------- 文档构建 ---------------- */

  function buildBody(doc, categoryName) {
    var parts = [];
    var title = doc.title || '未命名文档';

    parts.push(paragraph(title, 'Title'));

    var info = '分类：' + (categoryName || '未分类');
    if (doc.tags && doc.tags.length) {
      info += '　标签：' + doc.tags.join('、');
    }
    info += '　导出时间：' + ZJ.formatDate(new Date().toISOString(), true);
    parts.push(paragraph(info, null, {
      size: 18,
      color: '8A8175',
      spacing: [0, 260]
    }));

    if (doc.summary) {
      parts.push(paragraph(doc.summary, 'Quote'));
    }

    (doc.blocks || []).forEach(function (block) {
      if (!block || !block.text) return;
      var text = block.text;

      switch (block.type) {
        case 'h1':
          parts.push(paragraph(text, 'Heading1'));
          break;
        case 'h2':
          parts.push(paragraph(text, 'Heading2'));
          break;
        case 'h3':
          parts.push(paragraph(text, 'Heading3'));
          break;
        case 'bullet':
          parts.push(paragraph('• ' + text, null, { indent: 420, hanging: 210 }));
          break;
        case 'quote':
          parts.push(paragraph(text, 'Quote'));
          break;
        default:
          parts.push(paragraph(text));
      }
    });

    return parts.join('');
  }

  function buildDocxBytes(doc, category) {
    var now = new Date();
    var categoryName = category ? category.name : '未分类';

    var entries = [
      { name: '[Content_Types].xml', data: encodeText(contentTypesXml()) },
      { name: '_rels/.rels', data: encodeText(rootRelsXml()) },
      { name: 'docProps/core.xml', data: encodeText(coreXml(doc.title || '未命名文档', now)) },
      { name: 'docProps/app.xml', data: encodeText(appXml()) },
      { name: 'word/document.xml', data: encodeText(documentXml(buildBody(doc, categoryName))) },
      { name: 'word/_rels/document.xml.rels', data: encodeText(documentRelsXml()) },
      { name: 'word/styles.xml', data: encodeText(stylesXml()) }
    ];

    return createZip(entries);
  }

  function buildDocx(doc, category) {
    var bytes = buildDocxBytes(doc, category);
    return new Blob([bytes], {
      type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    });
  }

  ZJ.docx = {
    buildDocx: buildDocx,
    buildDocxBytes: buildDocxBytes,
    createZip: createZip,
    crc32: crc32
  };
})(typeof window !== 'undefined' ? window : globalThis);
