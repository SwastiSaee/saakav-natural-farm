// The page being edited: its contents, what is selected, undo and redo, and saving the draft.
import { renderSection, eachBlock, newId, makeBlock, makeItem, makeCol, makeRow, makeSection, textOf } from '../blocks.js';
import { api, ask, dialog, btn, h } from './ui.js';

const boot = JSON.parse(document.getElementById('boot').textContent);
export const S = { ...boot, ctx: { ...boot.ctx, edit: true }, sel: null, status: 'saved' };
export const pageEl = document.getElementById('page');

// ---------- telling the rest of the editor ----------
const listeners = { change: [], select: [], status: [] };
export const on = (ev, fn) => listeners[ev].push(fn);
const emit = (ev, x) => listeners[ev].forEach((fn) => fn(x));

// ---------- finding things ----------
export const clone = (x) => structuredClone(x);
export const findBlock = (id, doc = S.doc) => { for (const x of eachBlock(doc)) if (x.blk.id === id) return x; return null; };
export const findSection = (id, doc = S.doc) => doc.sections.find((s) => s.id === id);
export const blockEl = (id) => pageEl.querySelector(`[data-blk="${id}"]`);
export const secEl = (id) => pageEl.querySelector(`[data-sec="${id}"]`);
export const itemEl = (blk, id) => blockEl(blk)?.querySelector(`[data-item="${id}"]`);
export const selected = () => {
  if (!S.sel) return {};
  if (!S.sel.blk) return { sec: findSection(S.sel.sec) };
  const f = findBlock(S.sel.blk);
  return f ? { ...f, item: S.sel.item ? f.blk.items?.find((i) => i.id === S.sel.item) : undefined } : {};
};

// ---------- drawing ----------
const drawn = new Map(); // section id -> the html last drawn, so only what changed is redrawn
const toEl = (html) => { const t = document.createElement('template'); t.innerHTML = html; return t.content.firstElementChild; };
const markBlank = (root) => root.querySelectorAll('[data-f]').forEach((e) => e.classList.toggle('is-blank', !e.textContent.trim() && !e.querySelector('img,hr')));

export function draw() {
  const ids = new Set(S.doc.sections.map((s) => s.id));
  for (const el of [...pageEl.children]) if (!ids.has(el.dataset.sec)) { drawn.delete(el.dataset.sec); el.remove(); }
  let prev = null;
  for (const sec of S.doc.sections) {
    const html = renderSection(sec, S.ctx);
    let el = secEl(sec.id);
    if (!el || drawn.get(sec.id) !== html) {
      const fresh = toEl(html);
      markBlank(fresh);
      if (el) el.replaceWith(fresh);
      el = fresh;
      drawn.set(sec.id, html);
    }
    const want = prev ? prev.nextElementSibling : pageEl.firstElementChild;
    if (want !== el) pageEl.insertBefore(el, want);
    prev = el;
  }
  paintSelection();
}

function paintSelection() {
  pageEl.querySelectorAll('.is-sel, .is-sel-item, .is-sel-sec').forEach((e) => e.classList.remove('is-sel', 'is-sel-item', 'is-sel-sec'));
  const s = S.sel;
  if (!s) return;
  if (s.blk) blockEl(s.blk)?.classList.add('is-sel'); else secEl(s.sec)?.classList.add('is-sel-sec');
  if (s.item) itemEl(s.blk, s.item)?.classList.add('is-sel-item');
}

export function select(sel) {
  if (sel?.blk) { const f = findBlock(sel.blk); sel = f ? { sec: f.sec.id, blk: sel.blk, item: sel.item || null } : null; } else if (sel) sel = findSection(sel.sec) ? { sec: sel.sec, blk: null, item: null } : null;
  const same = JSON.stringify(sel) === JSON.stringify(S.sel);
  S.sel = sel;
  paintSelection();
  if (!same) emit('select', sel);
}

// ---------- changing the page, with undo ----------
let past = [JSON.stringify(S.doc)];
let at = 0;
let lastKey = null;
let lastTime = 0;
let began = 0; // when the current run of typing started
export const canUndo = () => at > 0;
export const canRedo = () => at < past.length - 1;

function record(key) {
  const snap = JSON.stringify(S.doc);
  if (snap === past[at]) return false;
  const now = Date.now();
  past = past.slice(0, at + 1);
  // A run of typing is one step, until there is a pause or it has gone on for a while.
  if (key && key === lastKey && now - lastTime < 700 && now - began < 4000 && at > 0) past[at] = snap;
  else { began = now; past.push(snap); if (past.length > 200) past.shift(); }
  at = past.length - 1;
  lastKey = key || null; lastTime = now;
  queueSave();
  return true;
}

/** Change the page: fn edits S.doc. key joins quick repeats (typing, sliders) into one undo step. */
export function change(fn, { key } = {}) {
  const out = fn(S.doc);
  if (record(key)) { draw(); emit('change', { key }); }
  return out;
}

/** Text typed straight into the page: the screen is already right, so nothing is redrawn. */
export function typed(el) {
  const blkId = el.closest('[data-blk]').dataset.blk;
  const itemId = el.closest('[data-item]')?.dataset.item;
  const f = findBlock(blkId);
  if (!f) return;
  const target = itemId ? f.blk.items.find((i) => i.id === itemId) : f.blk;
  if (!target) return;
  target[el.dataset.f] = el.hasAttribute('data-plain') ? el.textContent : el.innerHTML.replace(/ (contenteditable|spellcheck|title|style)="[^"]*"/g, '');
  drawn.set(f.sec.id, renderSection(f.sec, S.ctx));
  el.classList.toggle('is-blank', !el.textContent.trim() && !el.querySelector('img,hr'));
  if (record(`text:${blkId}:${itemId}:${el.dataset.f}`)) emit('change', { text: true });
}

function caretAtChange(el, before) {
  const now = el.textContent;
  let same = 0; // how much of the end is unchanged
  while (same < now.length && same < before.length && now.at(-1 - same) === before.at(-1 - same)) same++;
  let left = now.length - same;
  const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let n; let last = null;
  while ((n = walk.nextNode())) { last = n; if (left <= n.length) break; left -= n.length; }
  if (last) getSelection().collapse(last, Math.min(left, last.length)); else getSelection().collapse(el, 0);
}

export function step(dir) {
  const to = at + dir;
  if (to < 0 || to >= past.length) return;
  const was = document.activeElement?.closest?.('[data-f]');
  const field = was && S.sel?.blk && { name: was.dataset.f, text: was.textContent };
  at = to;
  lastKey = null;
  S.doc = JSON.parse(past[at]);
  draw();
  if (S.sel && !(S.sel.blk ? findBlock(S.sel.blk) : findSection(S.sel.sec))) select(null);
  else if (S.sel?.item && !selected().item) select({ blk: S.sel.blk });
  if (field && S.sel?.blk) { // keep typing, from where the text just changed
    const el = (S.sel.item ? itemEl(S.sel.blk, S.sel.item) : blockEl(S.sel.blk))?.querySelector(`[data-f="${field.name}"]`);
    if (el) { el.focus({ preventScroll: true }); caretAtChange(el, field.text); }
  }
  queueSave();
  emit('change', { undo: true });
}

/** Swap in a whole page (an earlier version). Can be undone like any other change. */
export const replaceDoc = (doc) => { select(null); change((d) => { d.sections = doc.sections; }); };

// ---------- saving ----------
let timer;
let saving = null;
let savedAs = past[0];
const setStatus = (s) => { if (S.status !== s) { S.status = s; emit('status', s); } };
export const isDirty = () => past[at] !== savedAs;

function queueSave() {
  clearTimeout(timer);
  if (!isDirty()) return setStatus('saved');
  setStatus('waiting');
  timer = setTimeout(() => save().catch(() => {}), 1000);
}

/** Saves the draft now. Waits for a save already under way. */
export async function save() {
  clearTimeout(timer);
  while (saving) await saving.catch(() => {});
  if (!isDirty()) return;
  const snap = past[at];
  setStatus('saving');
  saving = api(`/page/${S.page.id}/draft`, { doc: JSON.parse(snap), rev: S.page.rev });
  try {
    const r = await saving;
    S.page.rev = r.rev; S.page.has_draft = r.has_draft;
    savedAs = snap;
    saving = null;
    if (isDirty()) queueSave(); else setStatus('saved');
    emit('status', S.status);
  } catch (e) {
    saving = null;
    setStatus('failed');
    if (e.data?.conflict) await conflict(e.data.rev);
    else if (e.offline) timer = setTimeout(() => save().catch(() => {}), 8000);
    throw e;
  }
}

let asking = false;
async function conflict(rev) {
  if (asking) return;
  asking = true;
  const mine = await ask({
    title: 'This page was changed somewhere else', ok: 'Keep my version', cancel: 'Load the other version',
    text: 'Someone (or another tab) has changed this page since you opened it. You can keep what is on your screen, or load the other version and lose your latest changes.',
  });
  asking = false;
  if (mine) { S.page.rev = rev; savedAs = ''; save().catch(() => {}); } else { savedAs = past[at]; location.reload(); }
}

export async function publish() {
  clearTimeout(timer);
  while (saving) await saving.catch(() => {});
  const snap = past[at];
  setStatus('saving');
  try {
    const r = await api(`/page/${S.page.id}/publish`, { doc: JSON.parse(snap), rev: S.page.rev });
    Object.assign(S.page, { rev: r.rev, live: true, has_draft: false });
    const p = S.pages.find((x) => x.id === S.page.id);
    if (p) Object.assign(p, { live: true, has_draft: false });
    savedAs = snap;
    if (isDirty()) queueSave(); else setStatus('saved');
    emit('status', S.status);
    return r;
  } catch (e) {
    setStatus('failed');
    if (e.data?.conflict) { await conflict(e.data.rev); return null; }
    throw e;
  }
}

/** Forget the draft and go back to what visitors see. */
export async function discard() {
  clearTimeout(timer);
  while (saving) await saving.catch(() => {});
  const r = await api(`/page/${S.page.id}/discard`, {});
  S.page.rev = r.rev; S.page.has_draft = false;
  select(null);
  S.doc = r.doc;
  past = past.slice(0, at + 1); past.push(JSON.stringify(S.doc)); at = past.length - 1;
  savedAs = past[at];
  draw(); setStatus('saved'); emit('change', {}); emit('status', S.status);
}

addEventListener('beforeunload', (e) => { if (isDirty()) { save().catch(() => {}); e.preventDefault(); e.returnValue = ''; } });

export function signedOut() {
  if (document.querySelector('.signed-out')) return;
  const d = dialog({
    title: 'You have been signed out',
    body: h('p', { class: 'ui-text signed-out' }, 'Your latest changes are still on this screen. Sign in again in a new tab, then come back here and press "Try again".'),
    actions: [btn('Sign in (new tab)', () => open('/admin/login', '_blank')), btn('Try again', () => { d.close(); save().catch(() => {}); }, 'primary')],
  });
}

// ---------- arranging ----------
const evenOut = (row) => row.cols.forEach((c) => { c.w = 12 / row.cols.length; });

/** Put a block at a spot found by drag.js: a new section, a new row, inside a column, or beside a block. */
function place(doc, blk, spot) {
  if (spot.kind === 'section') {
    const i = spot.before ? doc.sections.findIndex((s) => s.id === spot.before) : doc.sections.length;
    doc.sections.splice(i < 0 ? doc.sections.length : i, 0, makeSection([makeRow([makeCol([blk])])]));
  } else if (spot.kind === 'row') {
    const sec = findSection(spot.sec, doc);
    const i = spot.before ? sec.rows.findIndex((r) => r.id === spot.before) : sec.rows.length;
    sec.rows.splice(i < 0 ? sec.rows.length : i, 0, makeRow([makeCol([blk])]));
  } else if (spot.kind === 'col') {
    for (const s of doc.sections) for (const r of s.rows) for (const c of r.cols) if (c.id === spot.col) {
      const i = spot.before ? c.blocks.findIndex((b) => b.id === spot.before) : c.blocks.length;
      c.blocks.splice(i < 0 ? c.blocks.length : i, 0, blk);
    }
  } else if (spot.kind === 'side') {
    const { sec, row, col } = findBlock(spot.blk, doc);
    let target = row;
    if (row.cols.length === 1 && col.blocks.length > 1) {
      // Only the block it was dropped beside shares the new row; the ones above and below keep theirs.
      const i = col.blocks.findIndex((b) => b.id === spot.blk);
      const above = col.blocks.slice(0, i); const below = col.blocks.slice(i + 1);
      col.blocks = [col.blocks[i]];
      const at2 = sec.rows.indexOf(row);
      if (below.length) sec.rows.splice(at2 + 1, 0, makeRow([makeCol(below)]));
      if (above.length) sec.rows.splice(at2, 0, makeRow([makeCol(above)]));
      target = row;
    }
    const ci = target.cols.indexOf(col);
    target.cols.splice(spot.side === 'left' ? ci : ci + 1, 0, makeCol([blk]));
    evenOut(target);
  }
}

/** After a block leaves, close the gap it left behind. */
function closeGap(doc, { sec, row, col }) {
  if (col.blocks.length) return;
  if (row.cols.length > 1) {
    row.cols.splice(row.cols.indexOf(col), 1);
    const sum = row.cols.reduce((n, c) => n + c.w, 0);
    row.cols.forEach((c) => { c.w = (c.w / sum) * 12; });
  } else if (sec.rows.length > 1) sec.rows.splice(sec.rows.indexOf(row), 1);
  else if (sec.bg === 'none' && doc.sections.length > 1) doc.sections.splice(doc.sections.indexOf(sec), 1);
}

export function insertBlock(blk, spot) {
  change((d) => place(d, blk, spot));
  select({ blk: blk.id });
}
export function moveBlock(id, spot) {
  if ((spot.kind === 'side' && spot.blk === id) || (spot.kind === 'col' && spot.before === id)) return;
  change((d) => {
    const from = findBlock(id, d);
    from.col.blocks.splice(from.col.blocks.indexOf(from.blk), 1);
    place(d, from.blk, spot);
    closeGap(d, from);
  });
  select({ blk: id });
}
export function removeBlock(id) {
  const f = findBlock(id);
  if (!f || isFixed(f.blk)) return;
  select(null);
  change((d) => { f.col.blocks.splice(f.col.blocks.indexOf(f.blk), 1); closeGap(d, f); });
}
const freshIds = (b) => { b.id = newId('b'); b.items?.forEach((i) => { i.id = newId('i'); if (i.anchor) i.anchor = ''; }); return b; };
export function copyOfBlock(b, { keepLink = false } = {}) { const c = freshIds(clone(b)); if (!keepLink) delete c.sync; return c; }
export function duplicateBlock(id) {
  const f = findBlock(id);
  if (!f || isFixed(f.blk)) return;
  const c = copyOfBlock(f.blk);
  change(() => f.col.blocks.splice(f.col.blocks.indexOf(f.blk) + 1, 0, c));
  select({ blk: c.id });
}
/** The shop on the shop page, and the entries on the journal page, cannot be removed or copied. */
export const isFixed = (b) => ['shop', 'entries'].includes(b.type);

/** Up or down one place: past the next block, or into the next row or section. */
export function nudgeBlock(id, dir) {
  const { sec, row, col, blk } = findBlock(id);
  const i = col.blocks.indexOf(blk);
  if (col.blocks[i + dir]) { change(() => { col.blocks.splice(i, 1); col.blocks.splice(i + dir, 0, blk); }); return select({ blk: id }); }
  const r = sec.rows[sec.rows.indexOf(row) + dir];
  const s = S.doc.sections[S.doc.sections.indexOf(sec) + dir];
  if (row.cols.length > 1 && !r) return moveBlock(id, { kind: 'row', sec: sec.id, before: dir < 0 ? sec.rows[0].id : null });
  if (r) {
    if (r.cols.length > 1) return moveBlock(id, { kind: 'row', sec: sec.id, before: dir < 0 ? r.id : sec.rows[sec.rows.indexOf(r) + 1]?.id || null });
    return moveBlock(id, { kind: 'col', col: r.cols[0].id, before: dir < 0 ? r.cols[0].blocks.at(-1)?.id || null : r.cols[0].blocks[1]?.id || null });
  }
  if (s) return moveBlock(id, { kind: 'row', sec: s.id, before: dir < 0 ? null : s.rows[0].id });
}

export const addSection = (sec, before = null) => {
  change((d) => { const i = before ? d.sections.findIndex((s) => s.id === before) : d.sections.length; d.sections.splice(i < 0 ? d.sections.length : i, 0, sec); });
  const first = sec.rows[0]?.cols[0]?.blocks[0];
  select(first ? { blk: first.id } : { sec: sec.id });
};
export const moveSection = (id, before) => { if (id !== before) { change((d) => { const s = findSection(id, d); d.sections.splice(d.sections.indexOf(s), 1); const i = before ? d.sections.findIndex((x) => x.id === before) : d.sections.length; d.sections.splice(i, 0, s); }); select({ sec: id }); } };
export const nudgeSection = (id, dir) => { const i = S.doc.sections.findIndex((s) => s.id === id); if (S.doc.sections[i + dir]) { change((d) => { const [s] = d.sections.splice(i, 1); d.sections.splice(i + dir, 0, s); }); select({ sec: id }); } };
export const sectionHasFixed = (s) => s.rows.some((r) => r.cols.some((c) => c.blocks.some(isFixed)));
export function removeSection(id) {
  const s = findSection(id);
  if (!s || sectionHasFixed(s)) return;
  select(null);
  change((d) => { d.sections.splice(d.sections.indexOf(s), 1); });
}
export function duplicateSection(id) {
  const s = findSection(id);
  if (sectionHasFixed(s)) return;
  const c = clone(s);
  c.id = newId('s');
  c.rows.forEach((r) => { r.id = newId('r'); r.cols.forEach((k) => { k.id = newId('c'); k.blocks = k.blocks.map((b) => copyOfBlock(b)); }); });
  change((d) => d.sections.splice(d.sections.indexOf(s) + 1, 0, c));
  select({ sec: c.id });
}

// ---------- things inside a block: cards, photos, buttons, links ----------
export function addItem(blkId, over = {}, after = null) {
  const { blk } = findBlock(blkId);
  const start = { cards: { html: '<h3><br></h3>' }, buttons: { label: '', look: blk.items?.length ? 'plain' : 'primary' } }[blk.type] || {};
  const it = makeItem(blk.type, { ...start, ...over });
  change(() => { const i = after ? blk.items.findIndex((x) => x.id === after) + 1 : blk.items.length; blk.items.splice(i, 0, it); });
  select({ blk: blkId, item: it.id });
  return it;
}
export function moveItem(blkId, id, before) {
  if (id === before) return;
  change(() => { const { items } = findBlock(blkId).blk; const [it] = items.splice(items.findIndex((x) => x.id === id), 1); const i = before ? items.findIndex((x) => x.id === before) : items.length; items.splice(i, 0, it); });
  select({ blk: blkId, item: id });
}
export function nudgeItem(blkId, id, dir) {
  const { items } = findBlock(blkId).blk;
  const i = items.findIndex((x) => x.id === id);
  if (!items[i + dir]) return;
  change(() => { const [it] = items.splice(i, 1); items.splice(i + dir, 0, it); });
}
export function removeItem(blkId, id) {
  select({ blk: blkId });
  change(() => { const b = findBlock(blkId).blk; b.items = b.items.filter((i) => i.id !== id); });
}
export function duplicateItem(blkId, id) {
  const it = clone(findBlock(blkId).blk.items.find((i) => i.id === id));
  delete it.id; it.anchor &&= '';
  addItem(blkId, it, id);
}

export { makeBlock, makeCol, makeRow, makeSection, textOf };
