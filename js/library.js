/* =========================================================
   library.js — 文档库：统计、搜索、筛选、排序、删除与导出
   ========================================================= */

(function () {
  'use strict';

  var ZJ = window.ZJ;
  var store = ZJ.store;

  var ICON_EYE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>';
  var ICON_EDIT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>';
  var ICON_DOWNLOAD = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="M7 10l5 5 5-5"/><path d="M12 15V3"/></svg>';
  var ICON_TRASH = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/></svg>';

  var SORT_LABELS = {
    updated: '按更新时间排序',
    created: '按创建时间排序',
    title: '按标题排序',
    words: '按字数排序'
  };

  var state = {
    query: '',
    type: 'all',
    categoryId: 'all',
    sort: 'updated'
  };

  var els = {};

  document.addEventListener('DOMContentLoaded', init);

  function init() {
    store.init();
    cacheEls();
    bindEvents();

    var params = new URLSearchParams(window.location.search);
    var category = params.get('category');
    if (category && store.getCategory(category)) {
      state.categoryId = category;
    }

    renderStats();
    renderCategoryFilter();
    render();
  }

  function cacheEls() {
    els.searchInput = ZJ.$('#searchInput');
    els.categoryFilter = ZJ.$('#categoryFilter');
    els.sortSelect = ZJ.$('#sortSelect');
    els.typeChips = ZJ.$('#typeChips');
    els.resultCount = ZJ.$('#resultCount');
    els.resultHint = ZJ.$('#resultHint');
    els.docGrid = ZJ.$('#docGrid');
    els.emptyState = ZJ.$('#emptyState');
    els.emptyTitle = ZJ.$('#emptyTitle');
    els.emptyText = ZJ.$('#emptyText');
    els.emptyClear = ZJ.$('#emptyClear');
  }

  function bindEvents() {
    var onSearch = ZJ.debounce(function () {
      state.query = els.searchInput.value;
      render();
    }, 200);

    els.searchInput.addEventListener('input', onSearch);

    els.categoryFilter.addEventListener('change', function () {
      state.categoryId = els.categoryFilter.value;
      state.type = 'all';
      updateChips();
      render();
    });

    els.sortSelect.addEventListener('change', function () {
      state.sort = els.sortSelect.value;
      render();
    });

    els.typeChips.addEventListener('click', function (e) {
      var chip = e.target.closest('[data-type]');
      if (!chip) return;
      state.type = chip.getAttribute('data-type');
      state.categoryId = 'all';
      els.categoryFilter.value = 'all';
      updateChips();
      render();
    });

    els.emptyClear.addEventListener('click', function () {
      state.query = '';
      state.type = 'all';
      state.categoryId = 'all';
      els.searchInput.value = '';
      els.categoryFilter.value = 'all';
      updateChips();
      render();
    });

    els.docGrid.addEventListener('click', async function (e) {
      var btn = e.target.closest('[data-act]');
      if (!btn) return;

      var id = btn.getAttribute('data-id');
      var doc = store.getDoc(id);
      if (!doc) return;

      if (btn.getAttribute('data-act') === 'delete') {
        var ok = await ZJ.confirm({
          title: '删除文档',
          message: '确定删除「' + doc.title + '」吗？删除后无法恢复。',
          confirmText: '删除'
        });
        if (!ok) return;

        if (store.deleteDoc(id)) {
          ZJ.toast('文档已删除', 'success');
          renderStats();
          render();
        } else {
          ZJ.toast('删除失败，请重试', 'error');
        }
        return;
      }

      if (btn.getAttribute('data-act') === 'export') {
        try {
          var blob = ZJ.docx.buildDocx(doc, store.getCategory(doc.categoryId));
          ZJ.downloadBlob(blob, ZJ.safeFilename(doc.title) + '.docx');
          ZJ.toast('Word 文档已导出', 'success');
        } catch (err) {
          ZJ.toast('导出失败：' + err.message, 'error');
        }
      }
    });
  }

  function updateChips() {
    ZJ.$$('.chip', els.typeChips).forEach(function (chip) {
      chip.classList.toggle('is-active', chip.getAttribute('data-type') === state.type);
    });
  }

  function renderStats() {
    var stats = store.getStats();
    ZJ.$$('[data-stat]').forEach(function (el) {
      el.textContent = ZJ.formatNumber(stats[el.getAttribute('data-stat')] || 0);
    });
  }

  function renderCategoryFilter() {
    var categories = store.getCategories();
    var html = '<option value="all">全部分类</option>' + categories.map(function (category) {
      return '<option value="' + category.id + '">' +
          ZJ.escapeHtml(category.name) + ' · ' + ZJ.typeLabel(category.type) +
          '</option>';
    }).join('');

    els.categoryFilter.innerHTML = html;
    els.categoryFilter.value = state.categoryId;
  }

  function getFiltered() {
    var docs = store.getDocs();
    var query = state.query.trim().toLowerCase();

    if (query) {
      docs = docs.filter(function (doc) {
        var haystack = (doc.title + ' ' + (doc.tags || []).join(' ') + ' ' + ZJ.plainText(doc.blocks)).toLowerCase();
        return haystack.indexOf(query) >= 0;
      });
    }

    if (state.categoryId !== 'all') {
      docs = docs.filter(function (doc) { return doc.categoryId === state.categoryId; });
    } else if (state.type !== 'all') {
      var ids = store.getCategories()
          .filter(function (category) { return category.type === state.type; })
          .map(function (category) { return category.id; });
      docs = docs.filter(function (doc) { return ids.indexOf(doc.categoryId) >= 0; });
    }

    var sorters = {
      updated: function (a, b) { return new Date(b.updatedAt) - new Date(a.updatedAt); },
      created: function (a, b) { return new Date(b.createdAt) - new Date(a.createdAt); },
      title: function (a, b) { return a.title.localeCompare(b.title, 'zh-CN'); },
      words: function (a, b) { return (b.wordCount || 0) - (a.wordCount || 0); }
    };

    return docs.slice().sort(sorters[state.sort] || sorters.updated);
  }

  function render() {
    var docs = getFiltered();
    var hasAny = store.getDocs().length > 0;
    var filtered = Boolean(state.query || state.type !== 'all' || state.categoryId !== 'all');

    els.resultCount.textContent = '共 ' + docs.length + ' 篇';
    els.resultHint.textContent = SORT_LABELS[state.sort] || SORT_LABELS.updated;

    if (!docs.length) {
      els.docGrid.innerHTML = '';
      els.emptyState.hidden = false;

      if (!hasAny) {
        els.emptyTitle.textContent = '文档库还是空的';
        els.emptyText.textContent = '上传一张图片或一份 PDF，整理你的第一篇笔记。';
        els.emptyClear.hidden = true;
      } else {
        els.emptyTitle.textContent = '没有找到匹配的文档';
        els.emptyText.textContent = '换个关键词，或清除筛选条件再试试。';
        els.emptyClear.hidden = !filtered;
      }
      return;
    }

    els.emptyState.hidden = true;
    els.docGrid.innerHTML = docs.map(function (doc) {
      var category = store.getCategory(doc.categoryId);
      var text = ZJ.plainText(doc.blocks);
      var tags = (doc.tags || []).map(function (tag) {
        return '<span class="tag">' + ZJ.escapeHtml(tag) + '</span>';
      }).join('');

      return '<article class="doc-card">' +
          '<div class="doc-card-top">' +
          ZJ.categoryBadge(category) +
          '<span class="doc-date">' + ZJ.formatDate(doc.updatedAt) + '</span>' +
          '</div>' +
          '<h3 class="doc-card-title">' +
          '<a href="detail.html?id=' + encodeURIComponent(doc.id) + '">' + ZJ.escapeHtml(doc.title) + '</a>' +
          '</h3>' +
          '<p class="doc-excerpt">' + ZJ.escapeHtml(ZJ.excerpt(text, 100)) + '</p>' +
          '<div class="doc-tags">' + tags + '</div>' +
          '<div class="doc-card-foot">' +
          '<span>' + (doc.wordCount || 0) + ' 字 · ' + ZJ.timeAgo(doc.updatedAt) + '</span>' +
          '<div class="doc-actions">' +
          '<a class="icon-btn" href="detail.html?id=' + encodeURIComponent(doc.id) + '" title="查看" aria-label="查看">' + ICON_EYE + '</a>' +
          '<a class="icon-btn" href="convert.html?id=' + encodeURIComponent(doc.id) + '" title="编辑" aria-label="编辑">' + ICON_EDIT + '</a>' +
          '<button class="icon-btn" type="button" data-act="export" data-id="' + doc.id + '" title="导出 Word" aria-label="导出 Word">' + ICON_DOWNLOAD + '</button>' +
          '<button class="icon-btn danger" type="button" data-act="delete" data-id="' + doc.id + '" title="删除" aria-label="删除">' + ICON_TRASH + '</button>' +
          '</div>' +
          '</div>' +
          '</article>';
    }).join('');
  }
})();
