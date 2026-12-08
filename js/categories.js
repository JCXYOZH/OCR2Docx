/* =========================================================
   categories.js — 分类管理：新增、重名校验、行内编辑、删除保护
   ========================================================= */

(function () {
  'use strict';

  var ZJ = window.ZJ;
  var store = ZJ.store;

  var ICON_EDIT = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>';
  var ICON_TRASH = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/></svg>';

  var state = { editingId: null };
  var els = {};

  document.addEventListener('DOMContentLoaded', init);

  function init() {
    store.init();
    els.form = ZJ.$('#catForm');
    els.name = ZJ.$('#catName');
    els.type = ZJ.$('#catType');
    els.table = ZJ.$('#catTable');
    els.count = ZJ.$('#catCount');
    els.empty = ZJ.$('#catEmpty');

    els.form.addEventListener('submit', addCategory);
    els.table.addEventListener('click', onTableClick);
    els.table.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && state.editingId) {
        state.editingId = null;
        render();
      }
    });

    render();
  }

  function typeOptions(selected) {
    return ['course', 'topic', 'project', 'custom'].map(function (type) {
      return '<option value="' + type + '"' + (type === selected ? ' selected' : '') + '>' +
          ZJ.typeLabel(type) +
          '</option>';
    }).join('');
  }

  function render() {
    var categories = store.getCategories();
    var docs = store.getDocs();
    var counts = {};

    docs.forEach(function (doc) {
      counts[doc.categoryId] = (counts[doc.categoryId] || 0) + 1;
    });

    els.count.textContent = categories.length + ' 个分类';
    els.empty.hidden = categories.length > 0;

    if (!categories.length) {
      els.table.innerHTML = '';
      return;
    }

    els.table.innerHTML = categories.map(function (category) {
      if (category.id === state.editingId) {
        return '<div class="cat-edit-row" data-id="' + category.id + '">' +
            '<input class="input" data-role="name" maxlength="12" value="' + ZJ.escapeHtml(category.name) + '" aria-label="分类名称">' +
            '<select class="select" data-role="type" aria-label="分类类型">' + typeOptions(category.type) + '</select>' +
            '<button class="btn btn-primary btn-sm" type="button" data-act="save" data-id="' + category.id + '">保存</button>' +
            '<button class="btn btn-ghost btn-sm" type="button" data-act="cancel">取消</button>' +
            '</div>';
      }

      var type = ZJ.categoryTypes[category.type] || ZJ.categoryTypes.custom;

      return '<div class="cat-row" data-id="' + category.id + '">' +
          '<span class="cat-dot" style="background:' + type.color + '"></span>' +
          '<span class="cat-name">' + ZJ.escapeHtml(category.name) + '</span>' +
          '<span class="badge" style="--badge:' + type.color + ';--badge-soft:' + type.soft + '">' + ZJ.typeLabel(category.type) + '</span>' +
          '<span class="cat-count">' + (counts[category.id] || 0) + ' 篇</span>' +
          '<span class="cat-date">' + ZJ.formatDate(category.createdAt) + '</span>' +
          '<div class="cat-actions">' +
          '<button class="icon-btn" type="button" data-act="edit" data-id="' + category.id + '" title="编辑" aria-label="编辑">' + ICON_EDIT + '</button>' +
          '<button class="icon-btn danger" type="button" data-act="delete" data-id="' + category.id + '" title="删除" aria-label="删除">' + ICON_TRASH + '</button>' +
          '</div>' +
          '</div>';
    }).join('');

    if (state.editingId) {
      var input = els.table.querySelector('[data-role="name"]');
      if (input) {
        input.focus();
        var length = input.value.length;
        try { input.setSelectionRange(length, length); } catch (e) { /* 忽略 */ }
      }
    }
  }

  function addCategory(e) {
    e.preventDefault();

    var name = els.name.value.trim();
    var type = els.type.value;

    if (name.length < 2) {
      ZJ.toast('分类名称至少 2 个字符', 'error');
      els.name.focus();
      return;
    }
    if (name.length > 12) {
      ZJ.toast('分类名称不超过 12 个字符', 'error');
      els.name.focus();
      return;
    }
    if (store.findCategoryByName(name)) {
      ZJ.toast('已有同名分类，请换一个名称', 'error');
      els.name.focus();
      return;
    }

    store.addCategory({ name: name, type: type });
    els.name.value = '';
    state.editingId = null;
    render();
    ZJ.toast('分类「' + name + '」已创建', 'success');
  }

  function onTableClick(e) {
    var btn = e.target.closest('[data-act]');
    if (!btn) return;

    var act = btn.getAttribute('data-act');
    var id = btn.getAttribute('data-id');

    if (act === 'edit') {
      state.editingId = id;
      render();
      return;
    }

    if (act === 'cancel') {
      state.editingId = null;
      render();
      return;
    }

    if (act === 'save') {
      saveEdit(id);
      return;
    }

    if (act === 'delete') {
      removeCategory(id);
    }
  }

  function saveEdit(id) {
    var row = els.table.querySelector('[data-id="' + id + '"]');
    if (!row) return;

    var name = row.querySelector('[data-role="name"]').value.trim();
    var type = row.querySelector('[data-role="type"]').value;

    if (name.length < 2) {
      ZJ.toast('分类名称至少 2 个字符', 'error');
      return;
    }
    if (name.length > 12) {
      ZJ.toast('分类名称不超过 12 个字符', 'error');
      return;
    }

    var duplicate = store.getCategories().some(function (category) {
      return category.id !== id && ZJ.normalizeTitle(category.name) === ZJ.normalizeTitle(name);
    });
    if (duplicate) {
      ZJ.toast('已有同名分类，请换一个名称', 'error');
      return;
    }

    store.updateCategory({ id: id, name: name, type: type });
    state.editingId = null;
    render();
    ZJ.toast('分类已更新', 'success');
  }

  async function removeCategory(id) {
    var category = store.getCategory(id);
    if (!category) return;

    var count = store.countDocsByCategory(id);
    if (count > 0) {
      ZJ.toast('该分类下还有 ' + count + ' 篇文档，请先移动或删除文档', 'error');
      return;
    }

    var ok = await ZJ.confirm({
      title: '删除分类',
      message: '确定删除分类「' + category.name + '」吗？',
      confirmText: '删除'
    });
    if (!ok) return;

    store.deleteCategory(id);
    state.editingId = null;
    render();
    ZJ.toast('分类已删除', 'success');
  }
})();
