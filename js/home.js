/* =========================================================
   home.js — 首页统计与最近文档
   ========================================================= */

(function () {
  'use strict';

  var ZJ = window.ZJ;

  document.addEventListener('DOMContentLoaded', function () {
    ZJ.store.init();
    renderStats();
    renderRecent();
  });

  function renderStats() {
    var stats = ZJ.store.getStats();
    ZJ.$$('[data-stat]').forEach(function (el) {
      var key = el.getAttribute('data-stat');
      el.textContent = ZJ.formatNumber(stats[key] || 0);
    });
  }

  function renderRecent() {
    var wrap = ZJ.$('#recentList');
    if (!wrap) return;

    var docs = ZJ.store.getDocs().slice().sort(function (a, b) {
      return new Date(b.updatedAt) - new Date(a.updatedAt);
    }).slice(0, 3);

    if (!docs.length) {
      wrap.innerHTML = '<div class="recent-empty">还没有整理过笔记。上传一张图片，开始第一篇吧。</div>';
      return;
    }

    wrap.innerHTML = docs.map(function (doc) {
      var category = ZJ.store.getCategory(doc.categoryId);
      return '' +
        '<article class="recent-card">' +
          '<div class="recent-top">' +
            ZJ.categoryBadge(category) +
            '<span class="recent-date">' + ZJ.formatDate(doc.updatedAt) + '</span>' +
          '</div>' +
          '<h3 class="recent-title">' +
            '<a href="detail.html?id=' + encodeURIComponent(doc.id) + '">' + ZJ.escapeHtml(doc.title) + '</a>' +
          '</h3>' +
          '<p class="recent-meta">' +
            (doc.wordCount || 0) + ' 字 · 更新于 ' + ZJ.timeAgo(doc.updatedAt) +
          '</p>' +
        '</article>';
    }).join('');
  }
})();
