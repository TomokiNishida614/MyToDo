'use strict';

// ===== データ管理 =====

const STORAGE_KEY = 'mytodo-data';
const DATA_VERSION = 1;

let data = loadData();

// 編集中の項目 { type: 'heading' | 'task', id }
let editing = null;

function loadData() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.headings)) {
        return parsed;
      }
    }
  } catch (e) {
    console.error('データの読み込みに失敗しました', e);
  }
  return { version: DATA_VERSION, headings: [] };
}

function saveData() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch (e) {
    console.error('データの保存に失敗しました', e);
    alert('データを保存できませんでした。');
  }
}

let idCounter = 0;
function createId(prefix) {
  idCounter += 1;
  return `${prefix}_${Date.now()}_${idCounter}`;
}

function findHeading(id) {
  return data.headings.find((h) => h.id === id);
}

function findTask(taskId) {
  for (const heading of data.headings) {
    const task = heading.tasks.find((t) => t.id === taskId);
    if (task) return { heading, task };
  }
  return null;
}

// 変更を保存して再描画する
function commit() {
  saveData();
  render();
}

// ===== 操作 =====

function addHeading(title) {
  data.headings.push({ id: createId('h'), title, collapsed: false, tasks: [] });
  commit();
}

function renameHeading(id, title) {
  const heading = findHeading(id);
  if (heading) heading.title = title;
}

function deleteHeading(id) {
  const heading = findHeading(id);
  if (!heading) return;
  const message = heading.tasks.length > 0
    ? `見出し「${heading.title}」と、その中のタスク ${heading.tasks.length} 件を削除します。よろしいですか?`
    : `見出し「${heading.title}」を削除します。よろしいですか?`;
  if (!confirm(message)) return;
  data.headings = data.headings.filter((h) => h.id !== id);
  commit();
}

function toggleCollapse(id) {
  const heading = findHeading(id);
  if (!heading) return;
  heading.collapsed = !heading.collapsed;
  commit();
}

function addTask(headingId, text) {
  const heading = findHeading(headingId);
  if (!heading) return;
  heading.tasks.push({ id: createId('t'), text, done: false });
  commit();
}

function toggleTask(taskId) {
  const found = findTask(taskId);
  if (!found) return;
  found.task.done = !found.task.done;
  commit();
}

function editTaskText(taskId, text) {
  const found = findTask(taskId);
  if (found) found.task.text = text;
}

function deleteTask(taskId) {
  const found = findTask(taskId);
  if (!found) return;
  found.heading.tasks = found.heading.tasks.filter((t) => t.id !== taskId);
  commit();
}

// ===== 編集モード =====

function startEdit(type, id) {
  editing = { type, id };
  render();
  const input = document.querySelector('.edit-input');
  if (input) {
    input.focus();
    input.select();
  }
}

function finishEdit(save) {
  if (!editing) return;
  const input = document.querySelector('.edit-input');
  const value = input ? input.value.trim() : '';
  if (save && value) {
    if (editing.type === 'heading') renameHeading(editing.id, value);
    else editTaskText(editing.id, value);
  }
  editing = null;
  commit();
}

// ===== 描画 =====

const headingsEl = document.getElementById('headings');
const emptyMessageEl = document.getElementById('empty-message');

function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === 'className') node.className = value;
    else if (key === 'dataset') Object.assign(node.dataset, value);
    else if (key in node) node[key] = value;
    else node.setAttribute(key, value);
  }
  for (const child of children) {
    if (child) node.append(child);
  }
  return node;
}

function isEditing(type, id) {
  return editing && editing.type === type && editing.id === id;
}

function editInput(value) {
  return el('input', { type: 'text', className: 'edit-input', value, maxLength: 500 });
}

function renderTask(task) {
  const text = isEditing('task', task.id)
    ? editInput(task.text)
    : el('span', { className: 'task-text', textContent: task.text, title: 'ダブルクリックで編集' });

  return el('li', { className: 'task' + (task.done ? ' done' : ''), dataset: { taskId: task.id } }, [
    el('input', { type: 'checkbox', checked: task.done, dataset: { action: 'toggle-task' }, 'aria-label': '完了' }),
    text,
    el('button', { className: 'icon-btn', textContent: '編集', dataset: { action: 'edit-task' } }),
    el('button', { className: 'icon-btn danger', textContent: '削除', dataset: { action: 'delete-task' } }),
  ]);
}

function renderHeading(heading) {
  const doneCount = heading.tasks.filter((t) => t.done).length;

  const title = isEditing('heading', heading.id)
    ? editInput(heading.title)
    : el('span', { className: 'heading-title', textContent: heading.title, title: 'ダブルクリックで編集' });

  const bar = el('div', { className: 'heading-bar' }, [
    el('button', {
      className: 'toggle',
      textContent: '▼',
      dataset: { action: 'toggle-collapse' },
      'aria-label': heading.collapsed ? '展開' : '折りたたむ',
    }),
    title,
    el('span', { className: 'count', textContent: `${doneCount} / ${heading.tasks.length}` }),
    el('button', { className: 'icon-btn', textContent: '編集', dataset: { action: 'edit-heading' } }),
    el('button', { className: 'icon-btn danger', textContent: '削除', dataset: { action: 'delete-heading' } }),
  ]);

  const list = heading.tasks.length > 0
    ? el('ul', { className: 'tasks' }, heading.tasks.map(renderTask))
    : el('p', { className: 'no-tasks', textContent: 'タスクはまだありません' });

  const form = el('form', { className: 'add-form task-form' }, [
    el('input', { type: 'text', placeholder: 'タスクを追加', autocomplete: 'off', enterkeyhint: 'done', maxLength: 500 }),
    el('button', { type: 'submit', textContent: '追加' }),
  ]);

  const body = el('div', { className: 'heading-body' }, [list, form]);

  return el('section', {
    className: 'heading' + (heading.collapsed ? ' collapsed' : ''),
    dataset: { headingId: heading.id },
  }, [bar, body]);
}

function render() {
  // 再描画でタスク入力欄のフォーカスと入力中の文字が消えないよう保持する
  const active = document.activeElement;
  let restoreHeadingId = null;
  let restoreValue = '';
  if (active && active.closest && active.closest('.task-form')) {
    restoreHeadingId = active.closest('.heading').dataset.headingId;
    restoreValue = active.value;
  }

  headingsEl.replaceChildren(...data.headings.map(renderHeading));
  emptyMessageEl.hidden = data.headings.length > 0;

  if (restoreHeadingId) {
    const input = headingsEl.querySelector(
      `.heading[data-heading-id="${restoreHeadingId}"] .task-form input`
    );
    if (input) {
      input.value = restoreValue;
      input.focus();
    }
  }
}

// ===== イベント =====

document.getElementById('heading-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const input = document.getElementById('heading-input');
  const title = input.value.trim();
  if (!title) return;
  addHeading(title);
  input.value = '';
  input.focus();
});

// タスク追加フォーム
headingsEl.addEventListener('submit', (e) => {
  if (!e.target.classList.contains('task-form')) return;
  e.preventDefault();
  const input = e.target.querySelector('input');
  const text = input.value.trim();
  if (!text) return;
  const headingId = e.target.closest('.heading').dataset.headingId;
  input.value = '';
  addTask(headingId, text);
});

// ボタン・チェックボックス
headingsEl.addEventListener('click', (e) => {
  const target = e.target.closest('[data-action]');
  if (!target) return;
  const headingId = target.closest('.heading')?.dataset.headingId;
  const taskId = target.closest('.task')?.dataset.taskId;

  switch (target.dataset.action) {
    case 'toggle-collapse': toggleCollapse(headingId); break;
    case 'edit-heading': startEdit('heading', headingId); break;
    case 'delete-heading': deleteHeading(headingId); break;
    case 'toggle-task': toggleTask(taskId); break;
    case 'edit-task': startEdit('task', taskId); break;
    case 'delete-task': deleteTask(taskId); break;
  }
});

// ダブルクリックで編集
headingsEl.addEventListener('dblclick', (e) => {
  if (e.target.classList.contains('heading-title')) {
    startEdit('heading', e.target.closest('.heading').dataset.headingId);
  } else if (e.target.classList.contains('task-text')) {
    startEdit('task', e.target.closest('.task').dataset.taskId);
  }
});

// 編集欄: Enter で確定、Esc で取り消し(日本語変換中の Enter は無視)
headingsEl.addEventListener('keydown', (e) => {
  if (!e.target.classList.contains('edit-input')) return;
  if (e.isComposing || e.keyCode === 229) return;
  if (e.key === 'Enter') {
    e.preventDefault();
    finishEdit(true);
  } else if (e.key === 'Escape') {
    finishEdit(false);
  }
});

// 編集欄からフォーカスが外れたら確定
headingsEl.addEventListener('focusout', (e) => {
  if (e.target.classList.contains('edit-input') && editing) {
    finishEdit(true);
  }
});

// 別のタブで変更された場合も反映する
window.addEventListener('storage', (e) => {
  if (e.key === STORAGE_KEY) {
    data = loadData();
    render();
  }
});

render();
