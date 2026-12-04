'use strict';

// ===== 設定 =====

const STORAGE_KEY = 'mytodo-data';
const DATA_VERSION = 1;
const UNDO_TIMEOUT_MS = 6000;

let idCounter = 0;
function createId(prefix) {
  idCounter += 1;
  return `${prefix}_${Date.now()}_${idCounter}`;
}

// ===== データ管理 =====

// データを検証して整形する。形式が正しくなければ null を返す
// newIds: true のときは id を振り直す(バックアップ復元時に重複を避けるため)
function normalizeData(raw, { newIds = false } = {}) {
  if (!raw || !Array.isArray(raw.headings)) return null;
  const headings = [];
  for (const h of raw.headings) {
    if (!h || typeof h.title !== 'string') return null;
    const tasks = [];
    for (const t of Array.isArray(h.tasks) ? h.tasks : []) {
      if (!t || typeof t.text !== 'string') return null;
      tasks.push({
        id: !newIds && typeof t.id === 'string' ? t.id : createId('t'),
        text: t.text,
        done: t.done === true,
      });
    }
    headings.push({
      id: !newIds && typeof h.id === 'string' ? h.id : createId('h'),
      title: h.title,
      collapsed: h.collapsed === true,
      tasks,
    });
  }
  return { version: DATA_VERSION, headings };
}

function loadData() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = normalizeData(JSON.parse(raw));
      if (parsed) return parsed;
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

let data = loadData();

// 編集中の項目 { type: 'heading' | 'task', id }
let editing = null;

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

function countTasks(d) {
  return d.headings.reduce((n, h) => n + h.tasks.length, 0);
}

function snapshot() {
  return JSON.stringify(data);
}

// 変更を保存して再描画する(取り消し待ちの通知は閉じる)
function commit() {
  hideUndo();
  saveData();
  render();
}

// ===== 取り消し(元に戻す) =====

const toastEl = document.getElementById('toast');
const toastMessageEl = document.getElementById('toast-message');
let undoState = null;

function offerUndo(message, before) {
  hideUndo();
  toastMessageEl.textContent = message;
  toastEl.hidden = false;
  undoState = { before, timer: setTimeout(hideUndo, UNDO_TIMEOUT_MS) };
}

function hideUndo() {
  if (undoState) clearTimeout(undoState.timer);
  undoState = null;
  toastEl.hidden = true;
}

function undo() {
  if (!undoState) return;
  const restored = normalizeData(JSON.parse(undoState.before));
  if (!restored) return;
  editing = null;
  data = restored;
  commit();
}

document.getElementById('toast-undo').addEventListener('click', undo);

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
  const before = snapshot();
  data.headings = data.headings.filter((h) => h.id !== id);
  commit();
  const extra = heading.tasks.length > 0 ? `とタスク ${heading.tasks.length} 件` : '';
  offerUndo(`見出し「${heading.title}」${extra}を削除しました`, before);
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
  const before = snapshot();
  found.heading.tasks = found.heading.tasks.filter((t) => t.id !== taskId);
  commit();
  offerUndo(`タスク「${found.task.text}」を削除しました`, before);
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
  return el('input', { type: 'text', className: 'edit-input', value, maxLength: 500, enterkeyhint: 'done' });
}

function dragHandle(type, id) {
  return el('span', {
    className: 'drag-handle',
    textContent: '⠿',
    title: 'ドラッグで並び替え',
    dataset: { drag: type, id },
    'aria-hidden': 'true',
  });
}

function renderTask(task) {
  const text = isEditing('task', task.id)
    ? editInput(task.text)
    : el('span', { className: 'task-text', textContent: task.text, title: 'ダブルクリックで編集' });

  return el('li', { className: 'task' + (task.done ? ' done' : ''), dataset: { taskId: task.id } }, [
    dragHandle('task', task.id),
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
    dragHandle('heading', heading.id),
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

  const list = el('ul', { className: 'tasks' }, heading.tasks.map(renderTask));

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

// ===== 並び替え(ドラッグ&ドロップ) =====
// つまみ(⠿)を押したまま動かすと並び替えられる。マウスと指の両方に対応。

let drag = null;

function startDrag(e, item, type, handle) {
  const rect = item.getBoundingClientRect();
  const ghost = item.cloneNode(true);
  ghost.classList.add('drag-ghost');
  ghost.style.width = `${rect.width}px`;
  ghost.style.left = `${rect.left}px`;
  ghost.style.top = `${rect.top}px`;
  document.body.append(ghost);

  item.classList.add('drag-placeholder');
  document.body.classList.add('is-dragging');

  drag = {
    type,
    item,
    ghost,
    pointerId: e.pointerId,
    offsetY: e.clientY - rect.top,
    x: e.clientX,
    y: e.clientY,
    raf: 0,
  };
  try {
    handle.setPointerCapture(e.pointerId);
  } catch (_) {
    // 取得できなくても window で受け取るので続行する
  }
  drag.raf = requestAnimationFrame(autoScroll);
}

// 指の位置に合わせて、移動先(半透明の元の項目)を入れ替える
function updatePlaceholder() {
  const target = document.elementFromPoint(drag.x, drag.y);
  if (!target || !headingsEl.contains(target)) return;

  if (drag.type === 'heading') {
    const h = target.closest('.heading');
    if (!h || h === drag.item) return;
    const r = h.getBoundingClientRect();
    if (drag.y < r.top + r.height / 2) {
      if (h.previousElementSibling !== drag.item) h.before(drag.item);
    } else if (h.nextElementSibling !== drag.item) {
      h.after(drag.item);
    }
    return;
  }

  const t = target.closest('.task');
  if (t) {
    if (t === drag.item) return;
    const r = t.getBoundingClientRect();
    if (drag.y < r.top + r.height / 2) {
      if (t.previousElementSibling !== drag.item) t.before(drag.item);
    } else if (t.nextElementSibling !== drag.item) {
      t.after(drag.item);
    }
    return;
  }

  // タスクの無い所(見出しの帯・空のリスト・入力欄)に来たら、その見出しへ移す
  const h = target.closest('.heading');
  if (!h) return;
  const list = h.querySelector('.tasks');
  if (target.closest('.heading-bar')) {
    if (list.firstElementChild !== drag.item) list.prepend(drag.item);
  } else if (drag.item.parentElement !== list) {
    list.append(drag.item);
  }
}

// 画面の上端・下端に近づいたら自動でスクロールする
function autoScroll() {
  if (!drag) return;
  const edge = 70;
  const maxSpeed = 14;
  const top = document.querySelector('.app-header').getBoundingClientRect().bottom;
  let dy = 0;
  if (drag.y < top + edge) {
    dy = -maxSpeed * Math.min(1, (top + edge - drag.y) / edge);
  } else if (drag.y > window.innerHeight - edge) {
    dy = maxSpeed * Math.min(1, (drag.y - (window.innerHeight - edge)) / edge);
  }
  if (dy) {
    window.scrollBy(0, dy);
    updatePlaceholder();
  }
  drag.raf = requestAnimationFrame(autoScroll);
}

// 画面上の並び順をデータに反映する
function applyDomOrder() {
  const before = snapshot();
  const headingMap = new Map(data.headings.map((h) => [h.id, h]));
  const taskMap = new Map();
  for (const h of data.headings) for (const t of h.tasks) taskMap.set(t.id, t);

  const newHeadings = [];
  for (const section of headingsEl.querySelectorAll(':scope > .heading')) {
    const h = headingMap.get(section.dataset.headingId);
    if (!h) continue;
    const tasks = [...section.querySelectorAll('.task')]
      .map((li) => taskMap.get(li.dataset.taskId))
      .filter(Boolean);
    newHeadings.push({ ...h, tasks });
  }

  // 念のため、件数が合わなければ反映しない
  const next = { ...data, headings: newHeadings };
  if (newHeadings.length !== data.headings.length || countTasks(next) !== countTasks(data)) {
    render();
    return;
  }
  data = next;
  if (snapshot() === before) {
    render();
  } else {
    commit();
  }
}

function endDrag(cancelled) {
  if (!drag) return;
  cancelAnimationFrame(drag.raf);
  drag.ghost.remove();
  drag.item.classList.remove('drag-placeholder');
  document.body.classList.remove('is-dragging');
  drag = null;
  if (cancelled) {
    render();
  } else {
    applyDomOrder();
  }
}

headingsEl.addEventListener('pointerdown', (e) => {
  const handle = e.target.closest('.drag-handle');
  if (!handle || e.button !== 0 || drag) return;
  e.preventDefault();

  const type = handle.dataset.drag;
  const id = handle.dataset.id;
  // 編集中なら先に確定する(再描画されるので要素を取り直す)
  if (editing) finishEdit(true);

  const item = type === 'task'
    ? headingsEl.querySelector(`.task[data-task-id="${id}"]`)
    : headingsEl.querySelector(`.heading[data-heading-id="${id}"]`);
  if (!item) return;
  startDrag(e, item, type, item.querySelector('.drag-handle'));
});

window.addEventListener('pointermove', (e) => {
  if (!drag || e.pointerId !== drag.pointerId) return;
  drag.x = e.clientX;
  drag.y = e.clientY;
  drag.ghost.style.top = `${drag.y - drag.offsetY}px`;
  updatePlaceholder();
});

window.addEventListener('pointerup', (e) => {
  if (drag && e.pointerId === drag.pointerId) endDrag(false);
});

window.addEventListener('pointercancel', (e) => {
  if (drag && e.pointerId === drag.pointerId) endDrag(true);
});

// ===== バックアップ =====

function backupFileName() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `mytodo-backup-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.json`;
}

async function exportBackup() {
  const payload = {
    app: 'MyToDo',
    version: DATA_VERSION,
    exportedAt: new Date().toISOString(),
    headings: data.headings,
  };
  const name = backupFileName();
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });

  // スマホでは共有メニュー(ファイルに保存・メール・クラウドなど)を使う
  const isTouch = window.matchMedia('(hover: none)').matches;
  if (isTouch && navigator.canShare) {
    const file = new File([blob], name, { type: 'application/json' });
    if (navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: 'MyToDo バックアップ' });
        return;
      } catch (err) {
        if (err.name === 'AbortError') return;
        // 共有に失敗したらダウンロードに切り替える
      }
    }
  }

  const url = URL.createObjectURL(blob);
  const a = el('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const importInput = document.getElementById('import-file');

importInput.addEventListener('change', async () => {
  const file = importInput.files[0];
  importInput.value = '';
  if (!file) return;

  let restored = null;
  try {
    restored = normalizeData(JSON.parse(await file.text()), { newIds: true });
  } catch (_) {
    restored = null;
  }
  if (!restored) {
    alert('このファイルは読み込めませんでした。MyToDo で保存したバックアップファイルを選んでください。');
    return;
  }

  const message = `バックアップ(見出し ${restored.headings.length} 件・タスク ${countTasks(restored)} 件)で、今のデータを置き換えます。よろしいですか?`;
  if (!confirm(message)) return;

  const before = snapshot();
  editing = null;
  data = restored;
  commit();
  offerUndo('バックアップから復元しました', before);
});

// ===== メニュー =====

const menuButton = document.getElementById('menu-button');
const menuEl = document.getElementById('menu');

function setMenuOpen(open) {
  menuEl.hidden = !open;
  menuButton.setAttribute('aria-expanded', String(open));
}

menuButton.addEventListener('click', (e) => {
  e.stopPropagation();
  setMenuOpen(menuEl.hidden);
});

menuEl.addEventListener('click', (e) => {
  const item = e.target.closest('[data-menu]');
  if (!item) return;
  setMenuOpen(false);
  if (item.dataset.menu === 'export') exportBackup();
  else if (item.dataset.menu === 'import') importInput.click();
});

document.addEventListener('click', (e) => {
  if (!menuEl.hidden && !e.target.closest('.menu')) setMenuOpen(false);
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !menuEl.hidden) setMenuOpen(false);
});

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

// 編集中に別のボタンを押したとき、フォーカス移動による再描画でクリックが失われないようにする
headingsEl.addEventListener('mousedown', (e) => {
  if (editing && e.target.closest('[data-action]')) e.preventDefault();
});

// ボタン・チェックボックス
headingsEl.addEventListener('click', (e) => {
  const target = e.target.closest('[data-action]');
  if (!target) return;
  const headingId = target.closest('.heading')?.dataset.headingId;
  const taskId = target.closest('.task')?.dataset.taskId;

  if (editing) finishEdit(true);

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
  if (e.key === STORAGE_KEY && !drag) {
    data = loadData();
    render();
  }
});

render();
