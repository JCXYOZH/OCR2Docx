/* =========================================================
   数据层
   store.js — localStorage 读写、文档与分类 CRUD、统计
   所有数据只保存在当前浏览器，不上传服务器
   ========================================================= */

(function (root) {
  'use strict';

  var ZJ = root.ZJ = root.ZJ || {};

  var KEYS = {
    docs: 'zj_docs_v1',
    categories: 'zj_categories_v1',
    draft: 'zj_draft_v1',
    settings: 'zj_settings_v1'
  };

  var DEFAULT_SETTINGS = {
    baseUrl: 'http://localhost:65535',
    apiKey: '',
    model: 'Qwen3.6-35B-A3B'
  };

  var DEFAULT_CATEGORIES = [
    { id: 'cat_course', name: '课程笔记', type: 'course', createdAt: '2026-12-01T00:00:00.000Z' },
    { id: 'cat_topic', name: '读书摘录', type: 'topic', createdAt: '2026-12-01T00:00:00.000Z' },
    { id: 'cat_project', name: '项目资料', type: 'project', createdAt: '2026-12-01T00:00:00.000Z' }
  ];

  function read(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      if (raw == null) return fallback;
      return JSON.parse(raw);
    } catch (e) {
      return fallback;
    }
  }

  function write(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (e) {
      return false;
    }
  }

  function remove(key) {
    try { localStorage.removeItem(key); } catch (e) { /* 忽略隐私模式异常 */ }
  }

  /* ---------------- 分类 ---------------- */

  function ensureCategories() {
    var cats = read(KEYS.categories, null);
    if (!Array.isArray(cats)) {
      cats = DEFAULT_CATEGORIES.map(function (c) {
        return { id: c.id, name: c.name, type: c.type, createdAt: c.createdAt };
      });
      write(KEYS.categories, cats);
    }
    return cats;
  }

  function getCategories() {
    return ensureCategories();
  }

  function getCategory(id) {
    var cats = getCategories();
    for (var i = 0; i < cats.length; i++) {
      if (cats[i].id === id) return cats[i];
    }
    return null;
  }

  function findCategoryByName(name) {
    var key = String(name || '').trim().toLowerCase();
    if (!key) return null;
    return getCategories().filter(function (c) {
      return c.name.trim().toLowerCase() === key;
    })[0] || null;
  }

  function addCategory(data) {
    var cats = getCategories();
    var category = {
      id: ZJ.createId('cat'),
      name: String(data.name || '').trim(),
      type: data.type || 'custom',
      createdAt: new Date().toISOString()
    };
    cats.push(category);
    write(KEYS.categories, cats);
    return category;
  }

  function updateCategory(data) {
    var cats = getCategories();
    for (var i = 0; i < cats.length; i++) {
      if (cats[i].id === data.id) {
        cats[i].name = String(data.name || '').trim();
        cats[i].type = data.type || cats[i].type;
        write(KEYS.categories, cats);
        return cats[i];
      }
    }
    return null;
  }

  function deleteCategory(id) {
    var cats = getCategories().filter(function (c) { return c.id !== id; });
    return write(KEYS.categories, cats);
  }

  function countDocsByCategory(id) {
    return getDocs().filter(function (d) { return d.categoryId === id; }).length;
  }

  /* ---------------- 文档 ---------------- */

  function getDocs() {
    var docs = read(KEYS.docs, []);
    return Array.isArray(docs) ? docs : [];
  }

  function saveDocs(docs) {
    return write(KEYS.docs, docs);
  }

  function getDoc(id) {
    var docs = getDocs();
    for (var i = 0; i < docs.length; i++) {
      if (docs[i].id === id) return docs[i];
    }
    return null;
  }

  /**
   * 新增或更新文档
   * data.id 存在时为更新，其余字段按需覆盖
   */
  function saveDoc(data) {
    var docs = getDocs();
    var now = new Date().toISOString();
    var blocks = (data.blocks || []).map(function (block) {
      return {
        id: block.id || ZJ.createId('blk'),
        type: block.type || 'p',
        text: block.text || ''
      };
    });

    var doc;

    if (data.id) {
      var index = -1;
      for (var i = 0; i < docs.length; i++) {
        if (docs[i].id === data.id) { index = i; break; }
      }
      if (index === -1) return null;

      doc = docs[index];
      ['title', 'categoryId', 'tags', 'summary', 'sourceType', 'sourceName', 'pageCount'].forEach(function (key) {
        if (data[key] !== undefined) doc[key] = data[key];
      });
      if (data.blocks !== undefined) {
        doc.blocks = blocks;
        doc.wordCount = ZJ.blocksChars(blocks);
      }
      doc.updatedAt = now;
      docs[index] = doc;
    } else {
      doc = {
        id: ZJ.createId('doc'),
        title: data.title || '未命名文档',
        categoryId: data.categoryId || '',
        tags: Array.isArray(data.tags) ? data.tags : [],
        summary: data.summary || '',
        blocks: blocks,
        sourceType: data.sourceType || 'manual',
        sourceName: data.sourceName || '',
        pageCount: data.pageCount || 0,
        wordCount: ZJ.blocksChars(blocks),
        createdAt: now,
        updatedAt: now
      };
      docs.unshift(doc);
    }

    saveDocs(docs);
    return doc;
  }

  function deleteDoc(id) {
    var docs = getDocs().filter(function (d) { return d.id !== id; });
    var ok = saveDocs(docs);
    if (ok) clearDraftIfMatch(id);
    return ok;
  }

  /** 同名文档查重（排除当前正在编辑的文档） */
  function findDuplicateTitle(title, excludeId) {
    var key = ZJ.normalizeTitle(title);
    if (!key) return null;
    return getDocs().filter(function (d) {
      return d.id !== excludeId && ZJ.normalizeTitle(d.title) === key;
    })[0] || null;
  }

  /* ---------------- 草稿 ---------------- */

  function getDraft() {
    var draft = read(KEYS.draft, null);
    return draft && typeof draft === 'object' ? draft : null;
  }

  function setDraft(draft) {
    draft.savedAt = Date.now();
    return write(KEYS.draft, draft);
  }

  function clearDraft() {
    remove(KEYS.draft);
  }

  function clearDraftIfMatch(id) {
    var draft = getDraft();
    if (draft && draft.editId === id) clearDraft();
  }

  /* ---------------- 统计 ---------------- */

  function getStats() {
    var docs = getDocs();
    var now = new Date();
    var monthKey = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');

    var wordCount = docs.reduce(function (sum, doc) {
      return sum + (doc.wordCount || 0);
    }, 0);

    return {
      docCount: docs.length,
      wordCount: wordCount,
      categoryCount: getCategories().length,
      monthCount: docs.filter(function (d) {
        return String(d.createdAt || '').indexOf(monthKey) === 0;
      }).length
    };
  }

  /* ---------------- 模型设置 ---------------- */

  function getSettings() {
    var saved = read(KEYS.settings, {});
    return Object.assign({}, DEFAULT_SETTINGS, saved && typeof saved === 'object' ? saved : {});
  }

  function saveSettings(patch) {
    var settings = Object.assign(getSettings(), patch || {});
    write(KEYS.settings, settings);
    return settings;
  }

  /* ---------------- 导出 ---------------- */

  ZJ.store = {
    KEYS: KEYS,
    init: ensureCategories,
    getCategories: getCategories,
    getCategory: getCategory,
    findCategoryByName: findCategoryByName,
    addCategory: addCategory,
    updateCategory: updateCategory,
    deleteCategory: deleteCategory,
    countDocsByCategory: countDocsByCategory,
    getDocs: getDocs,
    getDoc: getDoc,
    saveDoc: saveDoc,
    deleteDoc: deleteDoc,
    findDuplicateTitle: findDuplicateTitle,
    getDraft: getDraft,
    setDraft: setDraft,
    clearDraft: clearDraft,
    getStats: getStats,
    getSettings: getSettings,
    saveSettings: saveSettings
  };
})(window);
