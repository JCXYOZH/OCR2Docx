/* =========================================================
   detail.js — 文档详情：阅读、导出、复制、删除、智能归类
   ========================================================= */

(function () {
  'use strict';

  var ZJ = window.ZJ;
  var store = ZJ.store;

  var SOURCE_LABELS = {
    image: '图片识别',
    pdf: 'PDF 文档',
    manual: '手动录入'
  };

  var doc = null;
  var els = {};

  document.addEventListener('DOMContentLoaded', init);

  function init() {
    store.init();
    cacheEls();

    var id = new URLSearchParams(window.location.search).get('id');
    doc = id ? store.getDoc(id) : null;

    if (!doc) {
      ZJ.$('#docWrap').hidden = true;
      ZJ.$('#emptyState').hidden = false;
      return;
    }

    bindActions();
    render();
  }

  function cacheEls() {
    els.badges = ZJ.$('#docBadges');
    els.title = ZJ.$('#docTitle');
    els.meta = ZJ.$('#docMeta');
    els.tags = ZJ.$('#docTags');
    els.summary = ZJ.$('#docSummary');
    els.summaryText = ZJ.$('#docSummaryText');
    els.content = ZJ.$('#docContent');
    els.btnEdit = ZJ.$('#btnEdit');
    els.btnExport = ZJ.$('#btnExport');
    els.btnAi = ZJ.$('#btnAi');
    els.btnCopy = ZJ.$('#btnCopy');
    els.btnDelete = ZJ.$('#btnDelete');
    els.infoCategory = ZJ.$('#infoCategory');
    els.infoSource = ZJ.$('#infoSource');
    els.infoPages = ZJ.$('#infoPages');
    els.infoWords = ZJ.$('#infoWords');
    els.infoCreated = ZJ.$('#infoCreated');
    els.infoUpdated = ZJ.$('#infoUpdated');
  }

  function bindActions() {
    els.btnEdit.href = 'convert.html?id=' + encodeURIComponent(doc.id);
    els.btnExport.addEventListener('click', exportDocx);
    els.btnCopy.addEventListener('click', copyAll);
    els.btnDelete.addEventListener('click', removeDoc);
    els.btnAi.addEventListener('click', smartCategorize);
  }

  function render() {
    var category = store.getCategory(doc.categoryId);

    document.title = doc.title + ' · 纸间';

    els.badges.innerHTML =
        ZJ.categoryBadge(category) +
        '<span class="badge" style="--badge:#7a7164;--badge-soft:#efe9de">' +
        ZJ.escapeHtml(SOURCE_LABELS[doc.sourceType] || '手动录入') +
        '</span>';

    els.title.textContent = doc.title;

    els.meta.innerHTML =
        '<span>' + ZJ.formatNumber(doc.wordCount || 0) + ' 字</span>' +
        '<span class="sep">·</span>' +
        '<span>' + (doc.pageCount ? doc.pageCount + ' 页素材' : '手动整理') + '</span>' +
        '<span class="sep">·</span>' +
        '<span>创建于 ' + ZJ.formatDate(doc.createdAt, true) + '</span>' +
        '<span class="sep">·</span>' +
        '<span>更新于 ' + ZJ.timeAgo(doc.updatedAt) + '</span>';

    els.tags.innerHTML = (doc.tags || []).map(function (tag) {
      return '<span class="tag">' + ZJ.escapeHtml(tag) + '</span>';
    }).join('');

    if (doc.summary) {
      els.summary.hidden = false;
      els.summaryText.textContent = doc.summary;
    } else {
      els.summary.hidden = true;
    }

    var html = ZJ.renderBlocksHtml(doc.blocks);
    els.content.innerHTML = html || '<p class="detail-empty">这篇文档还没有正文内容。</p>';

    els.infoCategory.textContent = category ? category.name + '（' + ZJ.typeLabel(category.type) + '）' : '未分类';
    els.infoSource.textContent = (SOURCE_LABELS[doc.sourceType] || '手动录入') +
        (doc.sourceName ? ' · ' + doc.sourceName : '');
    els.infoPages.textContent = doc.pageCount ? doc.pageCount + ' 页' : '—';
    els.infoWords.textContent = ZJ.formatNumber(doc.wordCount || 0) + ' 字';
    els.infoCreated.textContent = ZJ.formatDate(doc.createdAt, true);
    els.infoUpdated.textContent = ZJ.formatDate(doc.updatedAt, true);
  }

  function exportDocx() {
    try {
      var category = store.getCategory(doc.categoryId);
      var blob = ZJ.docx.buildDocx(doc, category);
      ZJ.downloadBlob(blob, ZJ.safeFilename(doc.title) + '.docx');
      ZJ.toast('Word 文档已导出', 'success');
    } catch (e) {
      ZJ.toast('导出失败：' + e.message, 'error');
    }
  }

  function copyAll() {
    var text = ZJ.plainText(doc.blocks);
    if (!text) {
      ZJ.toast('文档还没有正文内容', 'info');
      return;
    }

    ZJ.copyText(text).then(function (ok) {
      ZJ.toast(ok ? '已复制全文' : '复制失败，请手动选择文本', ok ? 'success' : 'error');
    });
  }

  async function removeDoc() {
    var ok = await ZJ.confirm({
      title: '删除文档',
      message: '确定删除「' + doc.title + '」吗？删除后无法恢复。',
      confirmText: '删除'
    });
    if (!ok) return;

    if (store.deleteDoc(doc.id)) {
      ZJ.toast('文档已删除', 'success');
      setTimeout(function () { window.location.href = 'library.html'; }, 600);
    } else {
      ZJ.toast('删除失败，请重试', 'error');
    }
  }

  async function smartCategorize() {
    var text = ZJ.plainText(doc.blocks);
    if (text.length < 10) {
      ZJ.toast('正文内容太短，暂时无法智能归类', 'info');
      return;
    }

    els.btnAi.disabled = true;
    var original = els.btnAi.textContent;
    els.btnAi.textContent = '分析中…';

    try {
      var suggestion = await ZJ.llm.suggestMeta(text);
      showSuggestion(suggestion);
    } catch (e) {
      ZJ.toast(ZJ.llm.friendlyError(e), 'error');
    } finally {
      els.btnAi.disabled = false;
      els.btnAi.textContent = original;
    }
  }

  function showSuggestion(suggestion) {
    var category = store.findCategoryByName(suggestion.categoryName);
    var categoryText = suggestion.categoryName
        ? ZJ.typeLabel(suggestion.categoryType) + ' / ' + suggestion.categoryName +
        (category ? '（已有）' : '（新建）')
        : '保持当前分类';

    var body =
        '<div class="suggest-list">' +
        '<div class="suggest-row"><span>推荐标题</span><b>' + ZJ.escapeHtml(suggestion.title || doc.title) + '</b></div>' +
        '<div class="suggest-row"><span>推荐分类</span><b>' + ZJ.escapeHtml(categoryText) + '</b></div>' +
        '<div class="suggest-row"><span>推荐标签</span><b>' +
        ZJ.escapeHtml(suggestion.tags.length ? suggestion.tags.join('、') : '—') +
        '</b></div>' +
        '<div class="suggest-row"><span>内容摘要</span><b>' +
        ZJ.escapeHtml(suggestion.summary || '—') +
        '</b></div>' +
        '</div>';

    ZJ.modal({
      title: '智能归类建议',
      sub: '由本地模型根据正文内容生成，应用后会更新文档信息。',
      bodyHtml: body,
      confirmText: '应用建议',
      onConfirm: function () {
        applySuggestion(suggestion);
      }
    });
  }

  function applySuggestion(suggestion) {
    var category = store.findCategoryByName(suggestion.categoryName);

    if (!category && suggestion.categoryName) {
      category = store.addCategory({
        name: suggestion.categoryName,
        type: suggestion.categoryType
      });
    }

    var patch = {
      id: doc.id,
      categoryId: category ? category.id : doc.categoryId,
      tags: suggestion.tags,
      summary: suggestion.summary
    };

    if (!doc.title || doc.title === '未命名文档') {
      patch.title = suggestion.title || doc.title;
    }

    var updated = store.saveDoc(patch);

    if (updated) {
      doc = updated;
      render();
      ZJ.toast('已应用智能归类建议', 'success');
    } else {
      ZJ.toast('应用失败，请重试', 'error');
    }
  }
})();
