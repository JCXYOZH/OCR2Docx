/* =========================================================
   convert.js — 转换工作台
   流程：上传素材 → 识别 / 提取 → 校对编辑 → 归类保存 / 导出
   ========================================================= */

(function () {
  'use strict';

  var ZJ = window.ZJ;
  var store = ZJ.store;

  var TYPE_OPTIONS = [
    { value: 'h1', label: '标题' },
    { value: 'h2', label: '小标题' },
    { value: 'h3', label: '次标题' },
    { value: 'p', label: '正文' },
    { value: 'bullet', label: '要点' },
    { value: 'quote', label: '引用' }
  ];

  var ICON_UP = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 15l-6-6-6 6"/></svg>';
  var ICON_DOWN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>';
  var ICON_TRASH = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/></svg>';
  var ICON_PDF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M8 13h8M8 17h5"/></svg>';

  var state = {
    editId: null,
    blocks: [],
    tags: [],
    files: [],
    summary: '',
    busy: false,
    saving: false,
    autosaveEnabled: true
  };

  var els = {};

  document.addEventListener('DOMContentLoaded', init);

  function init() {
    store.init();
    cacheEls();
    bindEvents();
    renderCategoryOptions();
    loadInitialData();
    renderTags();
    renderBlocks();
    renderPreview();
    updateWordCount();
    renderFiles();
  }

  function cacheEls() {
    els.dropzone = ZJ.$('#dropzone');
    els.fileInput = ZJ.$('#fileInput');
    els.fileList = ZJ.$('#fileList');
    els.uploadCount = ZJ.$('#uploadCount');
    els.btnOcrAll = ZJ.$('#btnOcrAll');
    els.title = ZJ.$('#docTitle');
    els.titleHint = ZJ.$('#titleHint');
    els.category = ZJ.$('#categorySelect');
    els.categoryHint = ZJ.$('#categoryHint');
    els.newCategory = ZJ.$('#newCategory');
    els.newCatName = ZJ.$('#newCatName');
    els.newCatType = ZJ.$('#newCatType');
    els.btnAddCategory = ZJ.$('#btnAddCategory');
    els.btnCancelCategory = ZJ.$('#btnCancelCategory');
    els.tagField = ZJ.$('#tagField');
    els.tagChips = ZJ.$('#tagChips');
    els.tagInput = ZJ.$('#tagInput');
    els.blockList = ZJ.$('#blockList');
    els.btnAddBlock = ZJ.$('#btnAddBlock');
    els.preview = ZJ.$('#previewPaper');
    els.wordCount = ZJ.$('#wordCount');
    els.draftHint = ZJ.$('#draftHint');
    els.btnClear = ZJ.$('#btnClear');
    els.btnExport = ZJ.$('#btnExport');
    els.btnSave = ZJ.$('#btnSave');
    els.btnSettings = ZJ.$('#btnSettings');
    els.btnSample = ZJ.$('#btnSample');
    els.editorCard = ZJ.$('#editorCard');
  }

  function bindEvents() {
    // 上传交互
    els.dropzone.addEventListener('click', function () { els.fileInput.click(); });
    els.dropzone.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        els.fileInput.click();
      }
    });
    els.fileInput.addEventListener('change', function () {
      handleFiles(els.fileInput.files);
      els.fileInput.value = '';
    });

    ['dragenter', 'dragover'].forEach(function (name) {
      els.dropzone.addEventListener(name, function (e) {
        e.preventDefault();
        e.stopPropagation();
        els.dropzone.classList.add('is-over');
      });
    });
    ['dragleave', 'drop'].forEach(function (name) {
      els.dropzone.addEventListener(name, function (e) {
        e.preventDefault();
        e.stopPropagation();
        els.dropzone.classList.remove('is-over');
      });
    });
    els.dropzone.addEventListener('drop', function (e) {
      if (e.dataTransfer && e.dataTransfer.files.length) handleFiles(e.dataTransfer.files);
    });

    document.addEventListener('dragover', function (e) { e.preventDefault(); });
    document.addEventListener('drop', function (e) { e.preventDefault(); });

    document.addEventListener('paste', function (e) {
      if (!e.clipboardData) return;
      var files = [];
      for (var i = 0; i < e.clipboardData.items.length; i++) {
        var item = e.clipboardData.items[i];
        if (item.kind === 'file') {
          var file = item.getAsFile();
          if (file) files.push(file);
        }
      }
      if (files.length) {
        e.preventDefault();
        handleFiles(files);
      }
    });

    els.fileList.addEventListener('click', onFileAction);
    els.btnOcrAll.addEventListener('click', ocrAll);

    // 文档信息
    els.title.addEventListener('input', function () {
      clearErrors();
      autosave();
    });

    els.category.addEventListener('change', function () {
      toggleNewCategory();
      clearErrors();
      autosave();
    });

    els.btnAddCategory.addEventListener('click', addCategory);
    els.btnCancelCategory.addEventListener('click', function () {
      var first = store.getCategories()[0];
      if (first) els.category.value = first.id;
      els.newCategory.hidden = true;
    });

    // 标签
    els.tagField.addEventListener('click', function (e) {
      if (!e.target.closest('button')) els.tagInput.focus();
    });
    els.tagInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        addTag();
      } else if (e.key === 'Backspace' && !els.tagInput.value && state.tags.length) {
        removeTag(state.tags.length - 1);
      }
    });
    els.tagChips.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-tag-index]');
      if (!btn) return;
      removeTag(Number(btn.getAttribute('data-tag-index')));
    });

    // 文本块
    els.blockList.addEventListener('input', function (e) {
      if (!e.target.matches('[data-role="text"]')) return;
      var block = findBlock(e.target.closest('.block'));
      if (!block) return;
      block.text = e.target.value;
      autoGrow(e.target);
      renderPreview();
      updateWordCount();
      autosave();
    });

    els.blockList.addEventListener('change', function (e) {
      if (!e.target.matches('[data-role="type"]')) return;
      var block = findBlock(e.target.closest('.block'));
      if (!block) return;
      block.type = e.target.value;
      renderPreview();
      autosave();
    });

    els.blockList.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-act]');
      if (!btn) return;
      var row = e.target.closest('.block');
      var index = state.blocks.findIndex(function (b) { return b.id === row.getAttribute('data-id'); });
      if (index < 0) return;

      var act = btn.getAttribute('data-act');
      if (act === 'up') moveBlock(index, -1);
      else if (act === 'down') moveBlock(index, 1);
      else if (act === 'delete') deleteBlock(index);
    });

    ZJ.$$('.block-toolbar [data-add]').forEach(function (btn) {
      btn.addEventListener('click', function () { addBlock(btn.getAttribute('data-add')); });
    });
    els.btnAddBlock.addEventListener('click', function () { addBlock('p'); });

    // 底部操作
    els.btnClear.addEventListener('click', clearEditor);
    els.btnExport.addEventListener('click', exportDocx);
    els.btnSave.addEventListener('click', saveDoc);

    // 顶部操作
    els.btnSettings.addEventListener('click', openSettings);
    els.btnSample.addEventListener('click', loadSample);
  }

  /* ---------------- 初始化数据 ---------------- */

  function loadInitialData() {
    var params = new URLSearchParams(window.location.search);
    var id = params.get('id');

    if (id) {
      var doc = store.getDoc(id);
      if (doc) {
        state.editId = doc.id;
        state.blocks = (doc.blocks || []).map(function (block) {
          return { id: block.id || ZJ.createId('blk'), type: block.type || 'p', text: block.text || '' };
        });
        state.tags = (doc.tags || []).slice();
        state.summary = doc.summary || '';
        els.title.value = doc.title;
        if (doc.categoryId) els.category.value = doc.categoryId;
        ZJ.toast('正在编辑：' + doc.title, 'info');
      } else {
        ZJ.toast('文档不存在，已切换为新建模式', 'error');
      }
    } else {
      var draft = store.getDraft();
      var draftHasContent = draft && (
          (draft.title && draft.title.trim()) ||
          (draft.tags && draft.tags.length) ||
          (draft.blocks && draft.blocks.some(function (block) {
            return block.text && block.text.trim();
          }))
      );

      if (draft && !draftHasContent) {
        store.clearDraft();
      } else if (draft) {
        if (draft.editId) {
          var draftDoc = store.getDoc(draft.editId);
          if (draftDoc) {
            state.editId = draftDoc.id;
            state.summary = draftDoc.summary || '';
          }
        }
        if (draft.blocks && draft.blocks.length) {
          state.blocks = draft.blocks.map(function (block) {
            return { id: block.id || ZJ.createId('blk'), type: block.type || 'p', text: block.text || '' };
          });
        }
        if (draft.tags) state.tags = draft.tags.slice();
        els.title.value = draft.title || '';
        if (draft.categoryId) els.category.value = draft.categoryId;
        ZJ.toast('已恢复上次未保存的草稿', 'info');
      }
    }

    if (!state.blocks.length) state.blocks = [newBlock('p', '')];
    toggleNewCategory();
  }

  /* ---------------- 分类 ---------------- */

  function renderCategoryOptions(selectedId) {
    var categories = store.getCategories();
    var current = selectedId || els.category.value;

    var html = categories.map(function (category) {
      return '<option value="' + category.id + '">' +
          ZJ.escapeHtml(category.name) + ' · ' + ZJ.typeLabel(category.type) +
          '</option>';
    }).join('');

    html += '<option value="__new__">＋ 新建分类…</option>';
    els.category.innerHTML = html;

    if (current && categories.some(function (c) { return c.id === current; })) {
      els.category.value = current;
    } else if (categories.length) {
      els.category.value = categories[0].id;
    }
  }

  function toggleNewCategory() {
    var isNew = els.category.value === '__new__';
    els.newCategory.hidden = !isNew;
    if (isNew) els.newCatName.focus();
  }

  function addCategory() {
    var name = els.newCatName.value.trim();
    var type = els.newCatType.value;

    if (name.length < 2) {
      ZJ.toast('分类名称至少 2 个字符', 'error');
      return;
    }
    if (name.length > 12) {
      ZJ.toast('分类名称不超过 12 个字符', 'error');
      return;
    }
    if (store.findCategoryByName(name)) {
      ZJ.toast('已有同名分类，请直接选择它', 'error');
      return;
    }

    var category = store.addCategory({ name: name, type: type });
    els.newCatName.value = '';
    renderCategoryOptions(category.id);
    els.newCategory.hidden = true;
    ZJ.toast('分类「' + category.name + '」已创建', 'success');
    autosave();
  }

  /* ---------------- 标签 ---------------- */

  function renderTags() {
    els.tagChips.innerHTML = state.tags.map(function (tag, index) {
      return '<span class="tag-chip">' + ZJ.escapeHtml(tag) +
          '<button type="button" data-tag-index="' + index + '" aria-label="删除标签 ' + ZJ.escapeHtml(tag) + '">' +
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>' +
          '</button>' +
          '</span>';
    }).join('');
  }

  function addTag() {
    var value = els.tagInput.value.trim().replace(/[，,]/g, '');
    if (!value) return;

    if (value.length > 12) {
      ZJ.toast('单个标签不超过 12 个字', 'error');
      return;
    }
    if (state.tags.length >= 5) {
      ZJ.toast('最多添加 5 个标签', 'error');
      return;
    }
    if (state.tags.indexOf(value) >= 0) {
      ZJ.toast('标签已存在', 'info');
      return;
    }

    state.tags.push(value);
    els.tagInput.value = '';
    renderTags();
    autosave();
  }

  function removeTag(index) {
    state.tags.splice(index, 1);
    renderTags();
    autosave();
  }

  /* ---------------- 文件上传 ---------------- */

  function handleFiles(fileList) {
    var files = Array.prototype.slice.call(fileList || []);
    if (!files.length) return;

    var added = 0;

    files.forEach(function (file) {
      if (state.files.length >= 10) {
        ZJ.toast('一次最多添加 10 个文件', 'error');
        return;
      }

      var kind = (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) ? 'pdf'
          : ((file.type.indexOf('image/') === 0 || /\.(jpe?g|png|webp|gif|bmp)$/i.test(file.name)) ? 'image' : '');

      if (!kind) {
        ZJ.toast('不支持的文件格式：' + file.name, 'error');
        return;
      }
      if (file.size > 15 * 1024 * 1024) {
        ZJ.toast(file.name + ' 超过 15MB', 'error');
        return;
      }

      var duplicate = state.files.some(function (item) {
        return item.name === file.name && item.size === file.size;
      });
      if (duplicate) {
        ZJ.toast(file.name + ' 已在列表中', 'info');
        return;
      }

      var item = {
        id: ZJ.createId('file'),
        file: file,
        name: file.name,
        size: file.size,
        kind: kind,
        status: 'pending',
        dataUrl: '',
        text: '',
        charCount: 0,
        blocks: 0
      };

      state.files.push(item);
      added++;

      if (kind === 'image') prepareImage(item);
      else preparePdf(item);
    });

    renderFiles();
    if (added) ZJ.toast('已添加 ' + added + ' 个文件', 'success');
  }

  function compressImage(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file);
      var image = new Image();

      image.onload = function () {
        try {
          var maxSide = 1600;
          var width = image.width;
          var height = image.height;
          var scale = Math.min(1, maxSide / Math.max(width, height));
          var targetWidth = Math.max(1, Math.round(width * scale));
          var targetHeight = Math.max(1, Math.round(height * scale));

          var canvas = document.createElement('canvas');
          canvas.width = targetWidth;
          canvas.height = targetHeight;

          var ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, targetWidth, targetHeight);
          ctx.drawImage(image, 0, 0, targetWidth, targetHeight);

          URL.revokeObjectURL(url);
          resolve(canvas.toDataURL('image/jpeg', 0.86));
        } catch (e) {
          URL.revokeObjectURL(url);
          reject(e);
        }
      };

      image.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error('图片读取失败'));
      };

      image.src = url;
    });
  }

  async function prepareImage(item) {
    try {
      item.dataUrl = await compressImage(item.file);
      item.status = 'pending';
    } catch (e) {
      item.status = 'error';
    }
    renderFiles();
  }

  async function preparePdf(item) {
    item.status = 'working';
    renderFiles();

    try {
      var buffer = await item.file.arrayBuffer();
      var result = await ZJ.pdfText.extractPdfText(buffer);

      item.text = result.text;
      item.charCount = result.charCount;
      item.blocks = result.blocks.length;
      item.status = result.charCount > 10 ? 'ready' : 'empty';

      if (item.status === 'empty') {
        ZJ.toast(item.name + ' 未检测到文字层，可能是扫描件，请改用图片识别', 'info');
      }
    } catch (e) {
      item.status = 'error';
      ZJ.toast(item.name + '：' + (e.message || 'PDF 解析失败'), 'error');
    }

    renderFiles();
  }

  function formatSize(bytes) {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return Math.round(bytes / 1024) + ' KB';
    return (bytes / 1024 / 1024).toFixed(1) + ' MB';
  }

  function statusText(item) {
    if (item.kind === 'pdf') {
      switch (item.status) {
        case 'working': return '解析中…';
        case 'ready': return '文字层 ' + item.charCount + ' 字';
        case 'done': return '已插入 ' + item.blocks + ' 块';
        case 'empty': return '无文字层';
        default: return '解析失败';
      }
    }

    switch (item.status) {
      case 'working': return '识别中…';
      case 'done': return '已识别 ' + item.blocks + ' 块';
      case 'error': return '识别失败';
      default: return '待识别';
    }
  }

  function renderFiles() {
    els.uploadCount.textContent = state.files.length + ' 个文件';

    if (!state.files.length) {
      els.fileList.innerHTML = '';
      return;
    }

    els.fileList.innerHTML = state.files.map(function (item) {
      var thumb = item.kind === 'image'
          ? (item.dataUrl ? '<img src="' + item.dataUrl + '" alt="">' : '')
          : ICON_PDF;

      var action = '';
      if (item.kind === 'image') {
        action = '<button class="btn btn-soft btn-sm" type="button" data-act="ocr"' +
            (item.status === 'working' ? ' disabled' : '') + '>' +
            (item.status === 'done' ? '重新识别' : '识别') +
            '</button>';
      } else {
        var canInsert = item.status === 'ready' || item.status === 'done';
        action = '<button class="btn btn-soft btn-sm" type="button" data-act="insert"' +
            (canInsert ? '' : ' disabled') + '>插入文字</button>';
      }

      action += '<button class="icon-btn danger" type="button" data-act="remove" title="移除" aria-label="移除">' +
          ICON_TRASH + '</button>';

      return '<div class="file-item" data-id="' + item.id + '">' +
          '<div class="file-thumb' + (item.kind === 'pdf' ? ' pdf' : '') + '">' + thumb + '</div>' +
          '<div class="file-info">' +
          '<p class="file-name">' + ZJ.escapeHtml(item.name) + '</p>' +
          '<p class="file-meta">' + formatSize(item.size) + ' · ' + (item.kind === 'pdf' ? 'PDF 文档' : '图片') + '</p>' +
          '</div>' +
          '<span class="file-status ' + item.status + '">' + statusText(item) + '</span>' +
          '<div class="file-actions">' + action + '</div>' +
          '</div>';
    }).join('');
  }

  function onFileAction(e) {
    var btn = e.target.closest('[data-act]');
    if (!btn) return;

    var row = e.target.closest('[data-id]');
    var item = state.files.filter(function (f) { return f.id === row.getAttribute('data-id'); })[0];
    if (!item) return;

    var act = btn.getAttribute('data-act');

    if (act === 'remove') {
      state.files = state.files.filter(function (f) { return f.id !== item.id; });
      renderFiles();
      return;
    }

    if (act === 'ocr') {
      ocrItem(item);
      return;
    }

    if (act === 'insert') {
      insertPdfText(item);
    }
  }

  /* ---------------- 识别与提取 ---------------- */

  /** 追加文本块：若编辑器只有一个空段落，则先移除它 */
  function appendBlocks(blocks) {
    if (state.blocks.length === 1 && !state.blocks[0].text) {
      state.blocks = [];
    }

    blocks.forEach(function (block) {
      state.blocks.push({ id: ZJ.createId('blk'), type: block.type, text: block.text });
    });

    renderBlocks();
    renderPreview();
    updateWordCount();
    autosave();
  }

  async function ocrItem(item) {
    if (state.busy) return;
    if (!item.dataUrl) {
      ZJ.toast('图片尚未准备好，请稍候', 'error');
      return;
    }

    state.busy = true;
    item.status = 'working';
    setOcrBusy(true);
    renderFiles();

    try {
      var markdown = await ZJ.llm.ocrImage(item.dataUrl);
      var blocks = ZJ.markdownToBlocks(markdown);

      if (!blocks.length) throw new Error('没有识别到文字');

      item.status = 'done';
      item.blocks = blocks.length;

      appendBlocks(blocks);
      ZJ.toast('识别完成，新增 ' + blocks.length + ' 个文本块', 'success');

      if (window.innerWidth < 980) {
        els.editorCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    } catch (e) {
      item.status = 'error';
      ZJ.toast(ZJ.llm.friendlyError(e), 'error');
    }

    state.busy = false;
    setOcrBusy(false);
    renderFiles();
  }

  async function ocrAll() {
    if (state.busy) return;

    var targets = state.files.filter(function (item) {
      return item.kind === 'image' && item.dataUrl &&
          item.status !== 'done' && item.status !== 'working';
    });

    if (!targets.length) {
      ZJ.toast('没有待识别的图片', 'info');
      return;
    }

    for (var i = 0; i < targets.length; i++) {
      await ocrItem(targets[i]);
    }
  }

  function setOcrBusy(busy) {
    els.btnOcrAll.disabled = busy;
    els.btnOcrAll.textContent = busy ? '识别中…' : '识别全部图片';
  }

  function insertPdfText(item) {
    if (item.status === 'working') {
      ZJ.toast('PDF 还在解析中，请稍候', 'info');
      return;
    }
    if (item.charCount < 10) {
      ZJ.toast('该 PDF 没有可提取的文字层，请将页面导出为图片后上传', 'error');
      return;
    }

    var blocks = ZJ.pdfText.textToBlocks(item.text);
    if (!blocks.length) {
      ZJ.toast('没有可插入的文字', 'error');
      return;
    }

    item.status = 'done';
    item.blocks = blocks.length;

    appendBlocks(blocks);
    ZJ.toast('已插入 ' + blocks.length + ' 个文本块', 'success');
  }

  /* ---------------- 编辑器 ---------------- */

  function newBlock(type, text) {
    return { id: ZJ.createId('blk'), type: type || 'p', text: text || '' };
  }

  function findBlock(row) {
    if (!row) return null;
    var id = row.getAttribute('data-id');
    return state.blocks.filter(function (b) { return b.id === id; })[0] || null;
  }

  function autoGrow(textarea) {
    textarea.style.height = 'auto';
    textarea.style.height = Math.max(26, textarea.scrollHeight) + 'px';
  }

  function renderBlocks() {
    if (!state.blocks.length) state.blocks = [newBlock('p', '')];

    els.blockList.innerHTML = state.blocks.map(function (block, index) {
      var options = TYPE_OPTIONS.map(function (option) {
        return '<option value="' + option.value + '"' +
            (block.type === option.value ? ' selected' : '') + '>' + option.label + '</option>';
      }).join('');

      return '<div class="block" data-id="' + block.id + '">' +
          '<div class="block-head">' +
          '<select class="block-type" data-role="type" aria-label="文本块类型">' + options + '</select>' +
          '<div class="block-actions">' +
          '<button type="button" class="icon-btn" data-act="up" title="上移" aria-label="上移"' +
          (index === 0 ? ' disabled' : '') + '>' + ICON_UP + '</button>' +
          '<button type="button" class="icon-btn" data-act="down" title="下移" aria-label="下移"' +
          (index === state.blocks.length - 1 ? ' disabled' : '') + '>' + ICON_DOWN + '</button>' +
          '<button type="button" class="icon-btn danger" data-act="delete" title="删除" aria-label="删除">' +
          ICON_TRASH + '</button>' +
          '</div>' +
          '</div>' +
          '<textarea class="block-text" data-role="text" rows="1" placeholder="输入内容…">' +
          ZJ.escapeHtml(block.text) +
          '</textarea>' +
          '</div>';
    }).join('');

    ZJ.$$('.block-text', els.blockList).forEach(autoGrow);
  }

  function focusBlock(id) {
    var textarea = els.blockList.querySelector('[data-id="' + id + '"] .block-text');
    if (!textarea) return;
    textarea.focus();
    var length = textarea.value.length;
    try { textarea.setSelectionRange(length, length); } catch (e) { /* 忽略 */ }
  }

  function addBlock(type, text) {
    var block = newBlock(type, text);
    state.blocks.push(block);
    renderBlocks();
    renderPreview();
    updateWordCount();
    autosave();
    focusBlock(block.id);
  }

  function moveBlock(index, delta) {
    var target = index + delta;
    if (target < 0 || target >= state.blocks.length) return;

    var temp = state.blocks[index];
    state.blocks[index] = state.blocks[target];
    state.blocks[target] = temp;

    var movedId = state.blocks[target].id;
    renderBlocks();
    renderPreview();
    autosave();
    focusBlock(movedId);
  }

  function deleteBlock(index) {
    if (state.blocks.length === 1) {
      state.blocks[0].text = '';
      state.blocks[0].type = 'p';
      renderBlocks();
      renderPreview();
      updateWordCount();
      autosave();
      return;
    }

    state.blocks.splice(index, 1);
    renderBlocks();
    renderPreview();
    updateWordCount();
    autosave();
  }

  function renderPreview() {
    var html = ZJ.renderBlocksHtml(state.blocks);
    els.preview.innerHTML = html || '<p class="preview-empty">在左侧输入内容，这里会实时显示排版效果。</p>';
  }

  function updateWordCount() {
    var chars = ZJ.blocksChars(state.blocks);
    els.wordCount.textContent = chars
        ? ZJ.formatNumber(chars) + ' 字 · 约 ' + Math.max(1, Math.ceil(chars / 400)) + ' 分钟'
        : '0 字';
  }

  /* ---------------- 草稿自动保存 ---------------- */

  var autosave = ZJ.debounce(function () {
    if (!state.autosaveEnabled) return;

    var draft = {
      editId: state.editId,
      title: els.title.value,
      categoryId: els.category.value === '__new__' ? '' : els.category.value,
      tags: state.tags.slice(),
      blocks: state.blocks.map(function (block) {
        return { id: block.id, type: block.type, text: block.text };
      })
    };

    if (store.setDraft(draft)) {
      els.draftHint.textContent = '草稿已自动保存 ' +
          new Date().toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
    }
  }, 600);

  /* ---------------- 校验与保存 ---------------- */

  function collect() {
    return {
      title: els.title.value.trim(),
      categoryId: els.category.value === '__new__' ? '' : els.category.value,
      tags: state.tags.slice(),
      blocks: state.blocks.map(function (block) {
        return { id: block.id, type: block.type, text: String(block.text || '').trim() };
      }).filter(function (block) { return block.text; })
    };
  }

  function validate(data) {
    var errors = {};

    if (data.title.length < 2) errors.title = '标题至少 2 个字符';
    else if (data.title.length > 50) errors.title = '标题不超过 50 个字符';

    if (!data.categoryId) errors.category = '请选择一个分类';
    if (!data.blocks.length) errors.blocks = '请至少填写一段正文内容';
    if (data.tags.length > 5) errors.tags = '最多添加 5 个标签';

    return { ok: Object.keys(errors).length === 0, errors: errors };
  }

  function showErrors(errors) {
    if (errors.title) {
      els.title.classList.add('is-invalid');
      els.titleHint.textContent = errors.title;
      els.titleHint.classList.add('is-error');
    }
    if (errors.category) {
      els.category.classList.add('is-invalid');
      els.categoryHint.textContent = errors.category;
      els.categoryHint.classList.add('is-error');
    }
    if (errors.blocks) {
      ZJ.toast(errors.blocks, 'error');
    }
  }

  function clearErrors() {
    els.title.classList.remove('is-invalid');
    els.titleHint.textContent = '2–50 个字符，保存前会自动查重';
    els.titleHint.classList.remove('is-error');

    els.category.classList.remove('is-invalid');
    els.categoryHint.textContent = '按课程、主题或项目归档';
    els.categoryHint.classList.remove('is-error');
  }

  function saveDoc() {
    if (state.saving) return;

    var data = collect();
    var result = validate(data);

    if (!result.ok) {
      showErrors(result.errors);
      if (result.errors.title) els.title.focus();
      else if (result.errors.category) els.category.focus();
      return;
    }

    var duplicate = store.findDuplicateTitle(data.title, state.editId);
    if (duplicate) {
      showErrors({ title: '已存在同名文档：' + duplicate.title });
      ZJ.toast('文档库中已有同名文档，请修改标题后再保存', 'error');
      els.title.focus();
      return;
    }

    state.saving = true;

    var sourceFile = state.files[0];

    var doc = store.saveDoc({
      id: state.editId || undefined,
      title: data.title,
      categoryId: data.categoryId,
      tags: data.tags,
      blocks: data.blocks,
      summary: state.summary,
      sourceType: sourceFile ? sourceFile.kind : undefined,
      sourceName: state.files.map(function (f) { return f.name; }).join('、') || undefined,
      pageCount: state.files.length || undefined
    });

    if (!doc) {
      state.saving = false;
      ZJ.toast('保存失败，请重试', 'error');
      return;
    }

    state.autosaveEnabled = false;
    store.clearDraft();
    state.editId = doc.id;
    els.draftHint.textContent = '已保存到文档库';
    ZJ.toast('已保存到文档库', 'success');

    setTimeout(function () {
      window.location.href = 'detail.html?id=' + encodeURIComponent(doc.id);
    }, 700);
  }

  function exportDocx() {
    var data = collect();
    var result = validate(data);

    if (!result.ok) {
      showErrors(result.errors);
      ZJ.toast('请先补全标题、分类和正文', 'error');
      return;
    }

    try {
      var category = store.getCategory(data.categoryId);
      var blob = ZJ.docx.buildDocx({
        title: data.title,
        tags: data.tags,
        summary: state.summary,
        blocks: data.blocks
      }, category);

      ZJ.downloadBlob(blob, ZJ.safeFilename(data.title) + '.docx');
      ZJ.toast('Word 文档已导出', 'success');
    } catch (e) {
      ZJ.toast('导出失败：' + e.message, 'error');
    }
  }

  async function clearEditor() {
    var hasContent = state.blocks.some(function (b) { return b.text; }) || els.title.value || state.tags.length;
    if (!hasContent) {
      ZJ.toast('当前已是空白文档', 'info');
      return;
    }

    var ok = await ZJ.confirm({
      title: '清空编辑器',
      message: '确定清空当前编辑内容吗？未保存的草稿也会被删除。',
      confirmText: '清空'
    });
    if (!ok) return;

    state.blocks = [newBlock('p', '')];
    state.tags = [];
    state.summary = '';
    state.autosaveEnabled = true;
    els.title.value = '';

    var first = store.getCategories()[0];
    if (first) els.category.value = first.id;

    renderTags();
    renderBlocks();
    renderPreview();
    updateWordCount();
    store.clearDraft();
    els.draftHint.textContent = '草稿会自动保存在本机浏览器';
    ZJ.toast('已清空', 'success');
  }

  /* ---------------- 示例 ---------------- */

  async function loadSample() {
    var hasContent = state.blocks.some(function (b) { return b.text; }) || els.title.value;
    if (hasContent) {
      var ok = await ZJ.confirm({
        title: '载入示例笔记',
        message: '载入示例会替换当前编辑内容，继续吗？',
        confirmText: '载入',
        danger: false
      });
      if (!ok) return;
    }

    var categories = store.getCategories();
    var course = categories.filter(function (c) { return c.type === 'course'; })[0] || categories[0];

    els.title.value = '高等数学 · 第 3 章 定积分';
    if (course) els.category.value = course.id;
    els.newCategory.hidden = true;

    state.tags = ['高数', '期中复习'];
    state.summary = '';
    state.autosaveEnabled = true;
    state.blocks = [
      { type: 'h1', text: '第 3 章 定积分' },
      { type: 'h2', text: '3.1 定积分的概念' },
      { type: 'p', text: '定积分是函数在区间上“和的极限”，几何上表示曲线与 x 轴围成的面积。' },
      { type: 'bullet', text: '分割：把区间 [a, b] 分成 n 个小区间。' },
      { type: 'bullet', text: '近似：在每个小区间上取一点，用矩形面积近似曲边梯形面积。' },
      { type: 'bullet', text: '求和：把所有矩形面积相加，得到黎曼和。' },
      { type: 'bullet', text: '取极限：当分割无限加细时，黎曼和的极限就是定积分。' },
      { type: 'h2', text: '3.2 牛顿—莱布尼茨公式' },
      { type: 'p', text: '若 F(x) 是 f(x) 的一个原函数，则 ∫[a,b] f(x)dx = F(b) − F(a)。' },
      { type: 'quote', text: '复习提示：先确认被积函数在区间上连续，再检查原函数是否求对。' }
    ].map(function (block) {
      return { id: ZJ.createId('blk'), type: block.type, text: block.text };
    });

    renderTags();
    renderBlocks();
    renderPreview();
    updateWordCount();
    store.clearDraft();
    els.draftHint.textContent = '草稿会自动保存在本机浏览器';
    ZJ.toast('已载入示例笔记', 'success');
  }

  /* ---------------- 模型设置 ---------------- */

  function openSettings() {
    var settings = store.getSettings();

    var body =
        '<div class="modal-form">' +
        '<div class="field">' +
        '<label class="label" for="setBase">服务地址</label>' +
        '<input class="input" id="setBase" value="' + ZJ.escapeHtml(settings.baseUrl) + '" placeholder="http://localhost:65535">' +
        '<p class="hint">llama-server 的监听地址，默认 http://localhost:65535</p>' +
        '</div>' +
        '<div class="field">' +
        '<label class="label" for="setKey">API Key</label>' +
        '<input class="input" id="setKey" type="password" value="' + ZJ.escapeHtml(settings.apiKey) + '" placeholder="填写启动参数 --api-key 的值" autocomplete="off">' +
        '<p class="hint">只保存在本机浏览器，不会上传</p>' +
        '</div>' +
        '<div class="field">' +
        '<label class="label" for="setModel">模型名称</label>' +
        '<input class="input" id="setModel" value="' + ZJ.escapeHtml(settings.model) + '" placeholder="Qwen3.6-35B-A3B">' +
        '</div>' +
        '<div class="field">' +
        '<button class="btn btn-ghost btn-sm" id="btnTestConn" type="button">测试连接</button>' +
        '<p class="hint" id="connStatus">尚未测试</p>' +
        '</div>' +
        '</div>';

    var modal = ZJ.modal({
      title: '本地模型设置',
      sub: '用于图片识别与智能归类，配置只保存在本机浏览器。',
      bodyHtml: body,
      confirmText: '保存设置',
      onConfirm: function (bodyEl) {
        var baseUrl = bodyEl.querySelector('#setBase').value.trim();
        var apiKey = bodyEl.querySelector('#setKey').value.trim();
        var model = bodyEl.querySelector('#setModel').value.trim();

        if (!baseUrl) {
          ZJ.toast('请填写服务地址', 'error');
          return false;
        }

        store.saveSettings({ baseUrl: baseUrl, apiKey: apiKey, model: model });
        ZJ.toast('模型设置已保存', 'success');
      }
    });

    var testBtn = modal.el.querySelector('#btnTestConn');
    var status = modal.el.querySelector('#connStatus');

    testBtn.addEventListener('click', async function () {
      var baseUrl = modal.el.querySelector('#setBase').value.trim();
      var apiKey = modal.el.querySelector('#setKey').value.trim();

      testBtn.disabled = true;
      status.textContent = '正在连接…';
      status.classList.remove('is-error');

      try {
        var models = await ZJ.llm.testConnection({ baseUrl: baseUrl, apiKey: apiKey });
        status.textContent = '连接成功' + (models.length ? '：' + models.slice(0, 3).join('、') : '');
      } catch (e) {
        status.textContent = ZJ.llm.friendlyError(e);
        status.classList.add('is-error');
      } finally {
        testBtn.disabled = false;
      }
    });
  }
})();
