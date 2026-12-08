/* =========================================================
   guide.js — 使用指南：代码块复制
   ========================================================= */

(function () {
  'use strict';

  var ZJ = window.ZJ;

  document.addEventListener('DOMContentLoaded', function () {
    ZJ.$$('.copy-btn').forEach(function (button) {
      button.addEventListener('click', function () {
        var pre = button.closest('pre');
        var code = pre ? pre.querySelector('code') : null;
        var text = code ? code.textContent : '';

        ZJ.copyText(text).then(function (ok) {
          if (ok) {
            ZJ.toast('已复制到剪贴板', 'success');
            button.textContent = '已复制';
            setTimeout(function () { button.textContent = '复制'; }, 1500);
          } else {
            ZJ.toast('复制失败，请手动选择文本', 'error');
          }
        });
      });
    });
  });
})();
