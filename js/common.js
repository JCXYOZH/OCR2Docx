/* =========================================================
   公共脚本
   common.js — 工具函数、Toast、弹窗、导航、通用渲染
   ========================================================= */

(function (root) {
  'use strict';

  var ZJ = root.ZJ = root.ZJ || {};

  /* ---------------- 基础工具 ---------------- */

  ZJ.$ = function (selector, scope) {
    return (scope || document).querySelector(selector);
  };

  ZJ.$$ = function (selector, scope) {
    return Array.prototype.slice.call((scope || document).querySelectorAll(selector));
  };

  /** 生成带前缀的唯一 ID：时间戳 + 随机串 */
  ZJ.createId = function (prefix) {
    return (prefix || 'id') + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  };

  /** HTML 转义，防止用户内容破坏页面结构 */
  ZJ.escapeHtml = function (value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  };

  /** 防抖：延迟执行高频事件（搜索、自动保存） */
  ZJ.debounce = function (fn, wait) {
    var timer = null;
    return function () {
      var args = arguments, ctx = this;
      clearTimeout(timer);
      timer = setTimeout(function () { fn.apply(ctx, args); }, wait || 200);
    };
  };

  /** 格式化日期：2026-12-06 或 2026-12-06 14:30 */
  ZJ.formatDate = function (iso, withTime) {
    if (!iso) return '—';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '—';
    var p = function (n) { return String(n).padStart(2, '0'); };
    var s = d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
    return withTime ? s + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()) : s;
  };

  /** 相对时间：刚刚 / 3 分钟前 / 2 小时前 / 昨天 / 12-06 */
  ZJ.timeAgo = function (iso) {
    if (!iso) return '—';
    var d = new Date(iso);
    if (isNaN(d.getTime())) return '—';
    var diff = Date.now() - d.getTime();
    if (diff < 0) diff = 0;
    var min = Math.floor(diff / 60000);
    if (min < 1) return '刚刚';
    if (min < 60) return min + ' 分钟前';
    var hour = Math.floor(min / 60);
    if (hour < 24) return hour + ' 小时前';
    if (hour < 48) return '昨天';
    var day = Math.floor(hour / 24);
    if (day < 7) return day + ' 天前';
    return ZJ.formatDate(iso);
  };

  /** 数字千分位 */
  ZJ.formatNumber = function (n) {
    var num = Number(n) || 0;
    return num.toLocaleString('zh-CN');
  };

  /** 统计字符数（不含空白） */
  ZJ.countChars = function (text) {
    return String(text || '').replace(/\s/g, '').length;
  };

  /** 统计一组文本块的总字数 */
  ZJ.blocksChars = function (blocks) {
    return (blocks || []).reduce(function (sum, block) {
      return sum + ZJ.countChars(block && block.text);
    }, 0);
  };

  /** 文本块转纯文本（用于搜索、复制、AI 归类） */
  ZJ.plainText = function (blocks) {
    return (blocks || []).map(function (b) { return (b && b.text) || ''; }).join('\n').trim();
  };

  /** 生成摘要：取前 N 个字符 */
  ZJ.excerpt = function (text, max) {
    var s = String(text || '').replace(/\s+/g, ' ').trim();
    if (s.length <= (max || 90)) return s;
    return s.slice(0, max || 90) + '…';
  };

  /** 标题归一化：去空格、转小写，用于查重 */
  ZJ.normalizeTitle = function (title) {
    return String(title || '').trim().toLowerCase().replace(/\s+/g, '');
  };

  /** 文件名安全化 */
  ZJ.safeFilename = function (name) {
    var s = String(name || '').replace(/[\\/:*?"<>|]/g, '_').trim();
    return s.slice(0, 80) || '未命名文档';
  };

  /** 下载 Blob */
  ZJ.downloadBlob = function (blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
  };

  /** 复制文本：优先剪贴板 API，失败时降级 execCommand */
  ZJ.copyText = function (text) {
    return new Promise(function (resolve) {
      if (navigator.clipboard && window.isSecureContext) {
        navigator.clipboard.writeText(text).then(function () { resolve(true); }).catch(function () { resolve(fallbackCopy(text)); });
      } else {
        resolve(fallbackCopy(text));
      }
    });
  };

  function fallbackCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (e) {
      return false;
    }
  }

  /* ---------------- 分类类型 ---------------- */

  ZJ.categoryTypes = {
    course: { label: '课程', color: '#2f6b5b', soft: '#e3efea' },
    topic: { label: '主题', color: '#a16207', soft: '#f7ecd5' },
    project: { label: '项目', color: '#35566b', soft: '#e4edf2' },
    custom: { label: '自定义', color: '#7a7164', soft: '#efe9de' }
  };

  ZJ.typeLabel = function (type) {
    return (ZJ.categoryTypes[type] || ZJ.categoryTypes.custom).label;
  };

  /** 分类徽标 HTML */
  ZJ.categoryBadge = function (category) {
    if (!category) {
      return '<span class="badge" style="--badge:#7a7164;--badge-soft:#efe9de">未分类</span>';
    }
    var t = ZJ.categoryTypes[category.type] || ZJ.categoryTypes.custom;
    return '<span class="badge" style="--badge:' + t.color + ';--badge-soft:' + t.soft + '">' +
        '<i class="dot"></i>' + ZJ.escapeHtml(category.name) + '</span>';
  };

  /* ---------------- Markdown / 文本块解析 ---------------- */

  /** 行内标记清理：去掉 **加粗**、`代码` 等标记 */
  function cleanInline(text) {
    return String(text || '')
        .replace(/\*\*([^*]+)\*\*/g, '$1')
        .replace(/__([^_]+)__/g, '$1')
        .replace(/`([^`]+)`/g, '$1')
        .trim();
  }

  /** 智能拼接：英文单词之间补空格，中文直接相连 */
  function smartJoin(parts) {
    var out = '';
    parts.forEach(function (part, index) {
      if (index === 0) { out = part; return; }
      var prev = out.slice(-1);
      var next = part.charAt(0);
      var ascii = /[A-Za-z0-9]/;
      out += (ascii.test(prev) && ascii.test(next)) ? ' ' + part : part;
    });
    return out;
  }

  /**
   * Markdown 转 blocks
   * 支持标题（# / ## / ###）、要点（- / * / 1.）、引用（>）和普通段落
   */
  ZJ.markdownToBlocks = function (markdown) {
    var blocks = [];
    var buffer = [];

    function flush() {
      if (buffer.length) {
        var text = smartJoin(buffer).trim();
        if (text) blocks.push({ type: 'p', text: text });
        buffer = [];
      }
    }

    String(markdown || '').split(/\r?\n/).forEach(function (line) {
      var t = line.trim();
      if (!t) { flush(); return; }

      var heading = t.match(/^(#{1,3})\s+(.+)$/);
      if (heading) {
        flush();
        blocks.push({ type: 'h' + heading[1].length, text: cleanInline(heading[2]) });
        return;
      }

      var bullet = t.match(/^(?:[-*+]|\d+[.、)])\s+(.+)$/);
      if (bullet) {
        flush();
        blocks.push({ type: 'bullet', text: cleanInline(bullet[1]) });
        return;
      }

      var quote = t.match(/^>\s?(.*)$/);
      if (quote) {
        flush();
        blocks.push({ type: 'quote', text: cleanInline(quote[1]) });
        return;
      }

      buffer.push(cleanInline(t));
    });

    flush();
    return blocks.filter(function (b) { return b.text; });
  };

  /**
   * 通用文本块渲染（预览、详情共用）
   * 连续要点合并为一个列表，保证排版自然
   */
  ZJ.renderBlocksHtml = function (blocks) {
    var html = '';
    var inList = false;

    (blocks || []).forEach(function (block) {
      if (!block || !block.text) return;
      var text = ZJ.escapeHtml(block.text).replace(/\r?\n/g, '<br>');

      if (block.type === 'bullet') {
        if (!inList) { html += '<ul>'; inList = true; }
        html += '<li>' + text + '</li>';
        return;
      }

      if (inList) { html += '</ul>'; inList = false; }

      switch (block.type) {
        case 'h1': html += '<h1>' + text + '</h1>'; break;
        case 'h2': html += '<h2>' + text + '</h2>'; break;
        case 'h3': html += '<h3>' + text + '</h3>'; break;
        case 'quote': html += '<blockquote>' + text + '</blockquote>'; break;
        default: html += '<p>' + text + '</p>';
      }
    });

    if (inList) html += '</ul>';
    return html;
  };

  /* ---------------- 图标 ---------------- */

  var ICONS = {
    success: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"/></svg>',
    error: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 8v4M12 16h.01"/></svg>',
    info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg>'
  };

  /* ---------------- Toast ---------------- */

  ZJ.toast = function (message, type) {
    var wrap = ZJ.$('.toast-wrap');
    if (!wrap) {
      wrap = document.createElement('div');
      wrap.className = 'toast-wrap';
      document.body.appendChild(wrap);
    }

    // 最多同时显示 3 条，避免堆叠
    while (wrap.children.length >= 3) wrap.firstElementChild.remove();

    var el = document.createElement('div');
    el.className = 'toast ' + (type || 'success');
    el.setAttribute('role', 'status');
    el.innerHTML = (ICONS[type] || ICONS.success) + '<span>' + ZJ.escapeHtml(message) + '</span>';
    wrap.appendChild(el);

    setTimeout(function () {
      el.style.transition = 'opacity .2s, transform .2s';
      el.style.opacity = '0';
      el.style.transform = 'translateY(6px)';
      setTimeout(function () { el.remove(); }, 220);
    }, 3200);
  };

  /* ---------------- 弹窗 ---------------- */

  /**
   * 通用弹窗
   * opts: { title, sub, bodyHtml, confirmText, cancelText, danger, onConfirm }
   * onConfirm(bodyEl, close) 返回 false 时不关闭弹窗（用于表单校验）
   */
  ZJ.modal = function (opts) {
    opts = opts || {};
    var overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.innerHTML =
        '<div class="modal" role="dialog" aria-modal="true" aria-labelledby="zjModalTitle"' +
        (opts.sub ? ' aria-describedby="zjModalSub"' : '') + '>' +
        '<div class="modal-head">' +
        '<div class="modal-heading">' +
        '<h3 id="zjModalTitle">' + ZJ.escapeHtml(opts.title || '提示') + '</h3>' +
        (opts.sub ? '<p class="modal-sub" id="zjModalSub">' + ZJ.escapeHtml(opts.sub) + '</p>' : '') +
        '</div>' +
        '<button type="button" class="modal-close" data-modal-close aria-label="关闭弹窗">' +
        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">' +
        '<path d="M6 6l12 12M18 6L6 18"/>' +
        '</svg>' +
        '</button>' +
        '</div>' +
        (opts.bodyHtml ? '<div class="modal-body">' + opts.bodyHtml + '</div>' : '') +
        '<div class="modal-actions">' +
        '<button type="button" class="btn btn-ghost" data-modal-cancel>' + ZJ.escapeHtml(opts.cancelText || '取消') + '</button>' +
        '<button type="button" class="btn ' + (opts.danger ? 'btn-danger' : 'btn-primary') + '" data-modal-ok>' +
        ZJ.escapeHtml(opts.confirmText || '确定') +
        '</button>' +
        '</div>' +
        '</div>';

    document.body.appendChild(overlay);
    document.body.style.overflow = 'hidden';

    function close() {
      document.body.style.overflow = '';
      overlay.remove();
      document.removeEventListener('keydown', onKeydown);
      if (typeof opts.onClose === 'function') opts.onClose();
    }

    function onKeydown(e) {
      if (e.key === 'Escape') close();
    }

    document.addEventListener('keydown', onKeydown);
    overlay.addEventListener('click', function (e) {
      if (e.target === overlay) close();
    });
    overlay.querySelector('[data-modal-close]').addEventListener('click', close);
    overlay.querySelector('[data-modal-cancel]').addEventListener('click', close);
    overlay.querySelector('[data-modal-ok]').addEventListener('click', function () {
      var result;
      if (typeof opts.onConfirm === 'function') {
        result = opts.onConfirm(overlay.querySelector('.modal-body'), close);
      }
      if (result === false) return;
      close();
    });

    var focusable = overlay.querySelector('input, select, textarea') ||
        overlay.querySelector('[data-modal-ok]');
    if (focusable) setTimeout(function () { focusable.focus(); }, 40);

    return { el: overlay, close: close };
  };

  /**
   * 自定义确认框：替代原生 confirm，返回 Promise<boolean>
   * ZJ.confirm({ title, message, confirmText, danger })
   */
  ZJ.confirm = function (options) {
    return new Promise(function (resolve) {
      var opts = typeof options === 'string' ? { message: options } : (options || {});
      var settled = false;

      ZJ.modal({
        title: opts.title || '请确认',
        sub: opts.sub || '',
        bodyHtml:
            '<div class="confirm-body">' +
            '<span class="confirm-mark">' +
            '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round">' +
            '<circle cx="12" cy="12" r="9"/>' +
            '<path d="M12 8v5M12 16.5h.01"/>' +
            '</svg>' +
            '</span>' +
            '<p class="confirm-text">' + ZJ.escapeHtml(opts.message || '') + '</p>' +
            '</div>',
        confirmText: opts.confirmText || '确定',
        cancelText: opts.cancelText || '取消',
        danger: opts.danger !== false,
        onConfirm: function () {
          settled = true;
          resolve(true);
        },
        onClose: function () {
          if (!settled) resolve(false);
        }
      });
    });
  };

  /* ---------------- 导航 ---------------- */

  ZJ.initNav = function () {
    var page = document.body.getAttribute('data-page') || '';

    ZJ.$$('.nav-link').forEach(function (link) {
      if (link.getAttribute('data-nav') === page) {
        link.classList.add('is-active');
        link.setAttribute('aria-current', 'page');
      }
    });

    var toggle = ZJ.$('#navToggle');
    var links = ZJ.$('#navLinks');

    if (toggle && links) {
      toggle.addEventListener('click', function () {
        var open = links.classList.toggle('is-open');
        toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
        toggle.setAttribute('aria-label', open ? '关闭菜单' : '打开菜单');
      });

      links.addEventListener('click', function (e) {
        if (e.target.closest('a')) {
          links.classList.remove('is-open');
          toggle.setAttribute('aria-expanded', 'false');
        }
      });
    }

    ZJ.$$('[data-year]').forEach(function (el) {
      el.textContent = new Date().getFullYear();
    });
  };

  document.addEventListener('DOMContentLoaded', ZJ.initNav);
})(window);
