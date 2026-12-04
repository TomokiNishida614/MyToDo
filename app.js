'use strict';

// ===== 設定 =====

const STORAGE_KEY = 'mytodo-data';
const DATA_VERSION = 1;
const UNDO_TIMEOUT_MS = 6000;
const LONG_PRESS_MS = 450; // 長押しと判定するまでの時間
const MOVE_TOLERANCE = 10; // これ以上指が動いたら「タップ」ではなく「移動」とみなす(px)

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

let editing = null; // 編集中のタスクの id
let addingTo = null; // タスク入力欄を開いている見出しの id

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
  addingTo = null;
  data = restored;
  commit();
}

document.getElementById('toast-undo').addEventListener('click', undo);

// ===== 操作 =====

function addHeading(title) {
  const id = createId('h');
  data.headings.push({ id, title, collapsed: false, tasks: [] });
  commit();
  return id;
}

function renameHeading(id, title) {
  const heading = findHeading(id);
  if (!heading) return;
  heading.title = title;
  commit();
}

function deleteHeading(id) {
  const heading = findHeading(id);
  if (!heading) return;
  const before = snapshot();
  data.headings = data.headings.filter((h) => h.id !== id);
  if (addingTo === id) addingTo = null;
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

function toggleTask(taskId) {
  const found = findTask(taskId);
  if (!found) return;
  found.task.done = !found.task.done;
  commit();
}

function deleteTask(taskId) {
  const found = findTask(taskId);
  if (!found) return;
  const before = snapshot();
  found.heading.tasks = found.heading.tasks.filter((t) => t.id !== taskId);
  if (editing === taskId) editing = null;
  commit();
  offerUndo(`タスク「${found.task.text}」を削除しました`, before);
}

// ===== タスクの編集(文字をタップ) =====

function startEdit(taskId) {
  editing = taskId;
  render();
  const input = headingsEl.querySelector('.edit-input');
  if (input) {
    input.focus();
    input.select();
  }
}

function finishEdit(save) {
  if (!editing) return;
  const input = headingsEl.querySelector('.edit-input');
  const value = input ? input.value.trim() : '';
  const found = findTask(editing);
  if (save && value && found) found.task.text = value;
  editing = null;
  commit();
}

// ===== タスクの追加(「＋ タスクを追加」をタップ) =====

function openAddTask(headingId) {
  addingTo = headingId;
  render();
  const input = headingsEl.querySelector('.task-form input');
  if (input) {
    input.focus();
    input.scrollIntoView({ block: 'nearest' });
  }
}

// 入力欄を閉じる。save が true なら入力途中の文字もタスクとして追加する
function closeAddTask(save) {
  if (!addingTo) return;
  const input = headingsEl.querySelector('.task-form input');
  const text = input ? input.value.trim() : '';
  const heading = findHeading(addingTo);
  addingTo = null;
  if (save && text && heading) {
    heading.tasks.push({ id: createId('t'), text, done: false });
  }
  commit();
}

// 開いている入力欄・編集欄を確定して閉じる
function closeOpenInputs() {
  if (editing) finishEdit(true);
  if (addingTo) closeAddTask(true);
}

// ===== 描画 =====

const headingsEl = document.getElementById('headings');
const emptyMessageEl = document.getElementById('empty-message');
let rendering = false;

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

function renderTask(task) {
  const content = editing === task.id
    ? el('input', { type: 'text', className: 'edit-input', value: task.text, maxLength: 500, enterkeyhint: 'done' })
    : el('span', { className: 'task-text', textContent: task.text, dataset: { action: 'edit-task' } });

  const row = el('div', { className: 'task-row' }, [
    el('input', { type: 'checkbox', checked: task.done, dataset: { action: 'toggle-task' }, 'aria-label': '完了' }),
    content,
    // マウス操作の端末だけ、カーソルを合わせたときに表示する
    el('button', { type: 'button', className: 'task-delete', textContent: '×', title: '削除', 'aria-label': '削除', dataset: { action: 'delete-task' } }),
  ]);

  return el('li', { className: 'task' + (task.done ? ' done' : ''), dataset: { taskId: task.id } }, [
    el('div', { className: 'swipe-bg', 'aria-hidden': 'true' }, [el('span', { textContent: '削除' })]),
    row,
  ]);
}

function renderHeading(heading) {
  const doneCount = heading.tasks.filter((t) => t.done).length;

  const bar = el('div', {
    className: 'heading-bar',
    role: 'button',
    tabIndex: 0,
    'aria-expanded': String(!heading.collapsed),
    dataset: { action: 'toggle-collapse' },
  }, [
    el('span', { className: 'toggle-icon', textContent: '▼', 'aria-hidden': 'true' }),
    el('span', { className: 'heading-title', textContent: heading.title }),
    el('span', { className: 'count', textContent: `${doneCount} / ${heading.tasks.length}` }),
    el('button', { type: 'button', className: 'more-btn', textContent: '⋯', title: 'メニュー', 'aria-label': '見出しのメニュー', dataset: { action: 'heading-menu' } }),
  ]);

  const list = el('ul', { className: 'tasks' }, heading.tasks.map(renderTask));

  const add = addingTo === heading.id
    ? el('form', { className: 'add-form task-form' }, [
      el('input', { type: 'text', placeholder: 'タスクを入力', autocomplete: 'off', enterkeyhint: 'done', maxLength: 500 }),
      el('button', { type: 'submit', textContent: '追加' }),
    ])
    : el('button', { type: 'button', className: 'add-task-btn', textContent: '＋ タスクを追加', dataset: { action: 'add-task-open' } });

  const body = el('div', { className: 'heading-body' }, [list, add]);

  return el('section', {
    className: 'heading' + (heading.collapsed ? ' collapsed' : ''),
    dataset: { headingId: heading.id },
  }, [bar, body]);
}

function render() {
  // 再描画でタスク入力欄のフォーカスと入力中の文字が消えないよう保持する
  const active = document.activeElement;
  let restoreValue = null;
  if (active && active.closest && active.closest('.task-form')) {
    restoreValue = active.value;
  }

  rendering = true;
  headingsEl.replaceChildren(...data.headings.map(renderHeading));
  rendering = false;
  emptyMessageEl.hidden = data.headings.length > 0;

  if (restoreValue !== null) {
    const input = headingsEl.querySelector('.task-form input');
    if (input) {
      input.value = restoreValue;
      input.focus();
    }
  }
}

// ===== シート・ダイアログ =====

const overlayEl = document.getElementById('overlay');

function openOverlay(node, variant) {
  overlayEl.replaceChildren(node);
  overlayEl.className = `overlay ${variant}`;
  overlayEl.hidden = false;
}

function closeOverlay() {
  if (overlayEl.hidden) return;
  overlayEl.hidden = true;
  overlayEl.replaceChildren();
}

overlayEl.addEventListener('click', (e) => {
  if (e.target === overlayEl) closeOverlay();
});

// 画面下から出るメニュー
function showActions(title, actions) {
  const sheet = el('div', { className: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': title }, [
    el('div', { className: 'sheet-title', textContent: title }),
    ...actions.map((a) => el('button', {
      type: 'button',
      className: 'sheet-btn' + (a.danger ? ' danger' : ''),
      textContent: a.label,
      onclick: () => {
        closeOverlay();
        a.run();
      },
    })),
    el('button', { type: 'button', className: 'sheet-btn cancel', textContent: 'キャンセル', onclick: closeOverlay }),
  ]);
  openOverlay(sheet, 'is-sheet');
}

// 文字を入力するダイアログ
function showPrompt({ title, value = '', placeholder = '', okLabel, onOk }) {
  const input = el('input', { type: 'text', value, placeholder, maxLength: 100, autocomplete: 'off', enterkeyhint: 'done' });
  const form = el('form', { className: 'dialog', role: 'dialog', 'aria-modal': 'true', 'aria-label': title }, [
    el('div', { className: 'dialog-title', textContent: title }),
    input,
    el('div', { className: 'dialog-buttons' }, [
      el('button', { type: 'button', className: 'btn-secondary', textContent: 'キャンセル', onclick: closeOverlay }),
      el('button', { type: 'submit', className: 'btn-primary', textContent: okLabel }),
    ]),
  ]);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const v = input.value.trim();
    if (!v) {
      input.focus();
      return;
    }
    closeOverlay();
    onOk(v);
  });
  openOverlay(form, 'is-dialog');
  input.focus();
  input.select();
}

function openTaskMenu(taskId) {
  const found = findTask(taskId);
  if (!found) return;
  showActions(found.task.text, [
    { label: '編集', run: () => startEdit(taskId) },
    { label: '削除', danger: true, run: () => deleteTask(taskId) },
  ]);
}

function openHeadingMenu(headingId) {
  const heading = findHeading(headingId);
  if (!heading) return;
  showActions(heading.title, [
    {
      label: '名前を変更',
      run: () => showPrompt({
        title: '見出しの名前を変更',
        value: heading.title,
        okLabel: '変更',
        onOk: (title) => renameHeading(headingId, title),
      }),
    },
    { label: '削除', danger: true, run: () => deleteHeading(headingId) },
  ]);
}

// 右下の「＋」ボタン: 見出しを追加し、そのままタスクを入力できる状態にする
document.getElementById('fab').addEventListener('click', () => {
  closeOpenInputs();
  showPrompt({
    title: '新しい見出し',
    placeholder: '見出しの名前',
    okLabel: '追加',
    onOk: (title) => openAddTask(addHeading(title)),
  });
});

// ===== タッチ操作(タップ・スワイプ・長押し) =====
//   タスク: 左へスワイプ → 削除 / 長押しして動かす → 並び替え / 長押しして離す → メニュー
//   見出し: 長押しして動かす → 並び替え / 長押しして離す → メニュー
//   マウスでは、押したまま動かすと並び替え

let gesture = null;
let suppressClickUntil = 0;
let lastPointerType = 'mouse';

headingsEl.addEventListener('pointerdown', (e) => {
  lastPointerType = e.pointerType;
  if (gesture || drag) return;
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  if (e.target.closest('input, button, form')) return;
  // 入力中はタップで入力を確定させるだけにする
  if (editing || addingTo) return;

  const task = e.target.closest('.task');
  const bar = e.target.closest('.heading-bar');
  if (!task && !bar) return;
  const heading = (task || bar).closest('.heading');

  gesture = {
    type: task ? 'task' : 'heading',
    id: task ? task.dataset.taskId : heading.dataset.headingId,
    el: task || heading,
    pointerId: e.pointerId,
    pointerType: e.pointerType,
    startX: e.clientX,
    startY: e.clientY,
    mode: 'pending',
    moved: false,
    timer: 0,
  };
  if (e.pointerType !== 'mouse') {
    gesture.timer = setTimeout(onLongPress, LONG_PRESS_MS);
  }
});

function capturePointer() {
  try {
    gesture.el.setPointerCapture(gesture.pointerId);
  } catch (_) {
    // 取得できなくても window で受け取るので続行する
  }
}

function onLongPress() {
  if (!gesture || gesture.mode !== 'pending') return;
  if (navigator.vibrate) navigator.vibrate(15);
  beginDrag(gesture.startX, gesture.startY);
}

function beginDrag(x, y) {
  gesture.mode = 'drag';
  gesture.dragStartX = x;
  gesture.dragStartY = y;
  capturePointer();
  startDrag(gesture.el, gesture.type, x, y);
}

function beginSwipe() {
  gesture.mode = 'swipe';
  gesture.row = gesture.el.querySelector('.task-row');
  gesture.row.style.transition = 'none';
  gesture.el.classList.add('swiping');
  capturePointer();
}

function swipeThreshold(g) {
  return Math.min(120, g.el.offsetWidth * 0.35);
}

function updateSwipe(dx) {
  const x = Math.min(0, dx);
  gesture.swipeX = x;
  gesture.row.style.transform = `translateX(${x}px)`;
  gesture.el.classList.toggle('swipe-armed', -x >= swipeThreshold(gesture));
}

function finishSwipe(g, cancelled) {
  const { row, el: item, id } = g;
  const armed = !cancelled && -(g.swipeX || 0) >= swipeThreshold(g);
  row.style.transition = 'transform 0.18s ease-out';
  if (armed) {
    row.style.transform = 'translateX(-100%)';
    setTimeout(() => deleteTask(id), 180);
  } else {
    row.style.transform = 'translateX(0)';
    setTimeout(() => item.classList.remove('swiping', 'swipe-armed'), 180);
  }
}

window.addEventListener('pointermove', (e) => {
  if (!gesture || e.pointerId !== gesture.pointerId) return;
  const dx = e.clientX - gesture.startX;
  const dy = e.clientY - gesture.startY;

  if (gesture.mode === 'pending') {
    if (gesture.pointerType === 'mouse') {
      if (Math.hypot(dx, dy) > 5) beginDrag(e.clientX, e.clientY);
      return;
    }
    if (Math.abs(dx) > MOVE_TOLERANCE || Math.abs(dy) > MOVE_TOLERANCE) {
      clearTimeout(gesture.timer);
      if (gesture.type === 'task' && Math.abs(dx) > Math.abs(dy)) {
        beginSwipe();
      } else {
        gesture.mode = 'scroll'; // 通常のスクロールとして扱う
      }
    }
  }

  if (gesture.mode === 'swipe') {
    updateSwipe(dx);
  } else if (gesture.mode === 'drag') {
    if (Math.hypot(e.clientX - gesture.dragStartX, e.clientY - gesture.dragStartY) > MOVE_TOLERANCE) {
      gesture.moved = true;
    }
    moveDrag(e.clientX, e.clientY);
  }
});

function endGesture(cancelled) {
  const g = gesture;
  clearTimeout(g.timer);
  gesture = null;

  if (g.mode === 'swipe') {
    finishSwipe(g, cancelled);
    suppressClickUntil = Date.now() + 400;
  } else if (g.mode === 'drag') {
    suppressClickUntil = Date.now() + 400;
    if (!cancelled && !g.moved && g.pointerType !== 'mouse') {
      // 長押しして動かさずに離した → メニューを開く
      endDrag(true);
      if (g.type === 'task') openTaskMenu(g.id);
      else openHeadingMenu(g.id);
    } else {
      endDrag(cancelled);
    }
  }
}

window.addEventListener('pointerup', (e) => {
  if (gesture && e.pointerId === gesture.pointerId) endGesture(false);
});

window.addEventListener('pointercancel', (e) => {
  if (gesture && e.pointerId === gesture.pointerId) endGesture(true);
});

// スワイプ・並び替え中は画面がスクロールしないようにする
document.addEventListener('touchmove', (e) => {
  if (gesture && (gesture.mode === 'drag' || gesture.mode === 'swipe')) e.preventDefault();
}, { passive: false });

// スワイプ・長押しの直後に「タップ」として扱われないようにする
// (新しく画面に触れたら、それは本当のタップなので抑止を解除する)
document.addEventListener('pointerdown', () => {
  suppressClickUntil = 0;
}, true);

document.addEventListener('click', (e) => {
  if (Date.now() < suppressClickUntil) {
    e.stopPropagation();
    e.preventDefault();
  }
}, true);

// 右クリック(PC)ではメニューを開く。スマホの長押しでブラウザのメニューが出るのを防ぐ
headingsEl.addEventListener('contextmenu', (e) => {
  if (e.target.closest('input')) return;
  const task = e.target.closest('.task');
  const bar = e.target.closest('.heading-bar');
  if (!task && !bar) return;
  e.preventDefault();
  if (lastPointerType !== 'mouse') return;
  closeOpenInputs();
  if (task) openTaskMenu(task.dataset.taskId);
  else openHeadingMenu(bar.closest('.heading').dataset.headingId);
});

// ===== 並び替え =====

let drag = null;

function startDrag(item, type, x, y) {
  const rect = item.getBoundingClientRect();
  const ghost = item.cloneNode(true);
  ghost.classList.add('drag-ghost');
  ghost.style.width = `${rect.width}px`;
  ghost.style.left = `${rect.left}px`;
  ghost.style.top = `${rect.top}px`;
  document.body.append(ghost);

  item.classList.add('drag-placeholder');
  document.body.classList.add('is-dragging');

  drag = { type, item, ghost, offsetY: y - rect.top, x, y, raf: 0 };
  drag.raf = requestAnimationFrame(autoScroll);
}

function moveDrag(x, y) {
  drag.x = x;
  drag.y = y;
  drag.ghost.style.top = `${y - drag.offsetY}px`;
  updatePlaceholder();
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

  // タスクの無い所(見出しの帯・空のリスト・追加ボタン)に来たら、その見出しへ移す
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
  addingTo = null;
  data = restored;
  commit();
  offerUndo('バックアップから復元しました', before);
});

// ===== ヘッダーのメニュー =====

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
  if (e.key !== 'Escape') return;
  if (!menuEl.hidden) setMenuOpen(false);
  closeOverlay();
});

// ===== タップ・クリック =====

// 入力中に別の場所を押したとき、フォーカス移動による再描画でクリックが失われないようにする
headingsEl.addEventListener('mousedown', (e) => {
  if (!editing && !addingTo) return;
  if (e.target.closest('[data-action], .task-form button')) e.preventDefault();
});

headingsEl.addEventListener('click', (e) => {
  const target = e.target.closest('[data-action]');
  if (!target) return;
  const action = target.dataset.action;
  const headingId = target.closest('.heading')?.dataset.headingId;
  const taskId = target.closest('.task')?.dataset.taskId;

  closeOpenInputs();

  switch (action) {
    case 'toggle-collapse': toggleCollapse(headingId); break;
    case 'heading-menu': openHeadingMenu(headingId); break;
    case 'add-task-open': openAddTask(headingId); break;
    case 'toggle-task': toggleTask(taskId); break;
    case 'edit-task': startEdit(taskId); break;
    case 'delete-task': deleteTask(taskId); break;
  }
});

// キーボードで見出しを開閉できるようにする
headingsEl.addEventListener('keydown', (e) => {
  if (e.target.classList.contains('heading-bar') && (e.key === 'Enter' || e.key === ' ')) {
    e.preventDefault();
    e.target.click();
  }
});

// タスク追加フォーム(続けて入力できるよう、欄は開いたままにする)
headingsEl.addEventListener('submit', (e) => {
  if (!e.target.classList.contains('task-form')) return;
  e.preventDefault();
  const input = e.target.querySelector('input');
  const text = input.value.trim();
  const heading = findHeading(addingTo);
  if (!text || !heading) return;
  input.value = '';
  heading.tasks.push({ id: createId('t'), text, done: false });
  commit();
});

// 編集欄: Enter で確定、Esc で取り消し(日本語変換中の Enter は無視)
headingsEl.addEventListener('keydown', (e) => {
  if (e.isComposing || e.keyCode === 229) return;
  if (e.target.classList.contains('edit-input')) {
    if (e.key === 'Enter') {
      e.preventDefault();
      finishEdit(true);
    } else if (e.key === 'Escape') {
      e.stopPropagation();
      finishEdit(false);
    }
  } else if (e.target.closest('.task-form') && e.key === 'Escape') {
    e.stopPropagation();
    closeAddTask(false);
  }
});

// 入力欄からフォーカスが外れたら確定する
headingsEl.addEventListener('focusout', (e) => {
  if (rendering) return;
  if (e.target.classList.contains('edit-input') && editing) {
    finishEdit(true);
  } else if (e.target.closest('.task-form') && addingTo) {
    const form = e.target.closest('.task-form');
    if (e.relatedTarget && form.contains(e.relatedTarget)) return;
    closeAddTask(true);
  }
});

// 別のタブで変更された場合も反映する
window.addEventListener('storage', (e) => {
  if (e.key === STORAGE_KEY && !drag && !gesture) {
    data = loadData();
    render();
  }
});

render();
