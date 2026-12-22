// The page editor. Puts together the page, the bars that appear around what is selected,
// the side panel and the top bar. See core.js for how changes are kept, undone and saved.
import { TYPES } from '../blocks.js';
import { h, icon, iconBtn, btn, api, toast, oops, ask, dialog, menu, whenSignedOut } from './ui.js';
import {
  S, on, pageEl, draw, select, selected, change, typed, step, canUndo, canRedo, save, publish, discard, isDirty, signedOut, replaceDoc,
  findBlock, findSection, blockEl, secEl, itemEl, removeBlock, duplicateBlock, nudgeBlock, isFixed, removeSection, duplicateSection, nudgeSection, sectionHasFixed,
  addItem, removeItem, nudgeItem, duplicateItem, addSection, makeSection, makeRow, makeCol, insertBlock, makeBlock,
} from './core.js';
import { watchDrag, watchFiles } from './drag.js';
import { textTools, onPaste, onTextKey, tidy, startLine } from './text.js';
import { photosInto, addMenu, fillColumn, setCopied, pasteBlock } from './insert.js';
import { pickPhotos } from './photos.js';
import { showPanel } from './panel.js';
import { newPage, openPage, pageSettings, redrawMenu } from './pages.js';

whenSignedOut(signedOut);
const phone = matchMedia('(max-width: 900px)');

// ---------- the bar over the selected block ----------
let field = null; // the text being typed in
const rich = () => (field?.isConnected && !field.hasAttribute('data-plain') ? field : null);
const tools = textTools(rich, (r) => typed(r));
const bar = h('div', { class: 'ed-bar', hidden: true });
const itemBar = h('div', { class: 'ed-itembar', hidden: true });
const addBelow = h('button', { type: 'button', class: 'ed-plus', hidden: true, title: 'Add something below', 'aria-label': 'Add something below', on: { click: () => {
  const { col, blk } = selected();
  addMenu(addBelow, { kind: 'col', col: col.id, before: col.blocks[col.blocks.indexOf(blk) + 1]?.id || null });
} } }, icon('plus', 16));
const sizer = h('span', { class: 'ed-sizer', hidden: true, title: 'Drag to change the size' });
const secBar = h('div', { class: 'ed-secbar', hidden: true });
const secAdd = h('button', { type: 'button', class: 'ed-secadd', hidden: true, on: { click: () => newSection(secAdd.dataset.after) } }, icon('plus', 14), 'Add a section here');
document.body.append(bar, itemBar, addBelow, sizer, secBar, secAdd);

function newSection(after) {
  const next = S.doc.sections[S.doc.sections.findIndex((s) => s.id === after) + 1];
  const s = makeSection([makeRow([makeCol([])])]);
  addSection(s, next?.id || null);
  secEl(s.id).scrollIntoView({ block: 'center', behavior: 'smooth' });
}
const handle = (label, what, name) => h('span', { class: 'ed-handle', title: 'Drag to move', on: { pointerdown: (e) => { e.preventDefault(); watchDrag(e, what, { label }); } } }, icon('drag'), h('b', null, name));

function buildBars() {
  const { blk, item, sec } = selected();
  bar.hidden = itemBar.hidden = true;
  if (!blk) return;
  const name = TYPES[blk.type].name;
  bar.replaceChildren(handle(name, { block: blk.id }, name),
    ...(rich() ? [tools] : []),
    h('span', { class: 'ed-bar-end' },
      iconBtn('up', 'Move up', () => { nudgeBlock(blk.id, -1); follow(blk.id); }), iconBtn('down', 'Move down', () => { nudgeBlock(blk.id, 1); follow(blk.id); }),
      !isFixed(blk) && [iconBtn('copy', 'Duplicate or copy', (e) => menu(e.currentTarget, [
        { label: 'Duplicate here', icon: 'copy', fn: () => duplicateBlock(blk.id) },
        { label: 'Copy to another page', icon: 'page', note: 'Then open that page and press Paste', fn: () => copyBlock(blk) },
      ])), iconBtn('bin', 'Delete', () => removeBlock(blk.id))],
      iconBtn('gear', 'Settings', () => showPanel('settings', { open: true }), { class: 'ic-btn only-phone' })));
  bar.hidden = false;
  if (item) {
    const n = blk.items.indexOf(item);
    const sideways = ['cards', 'gallery', 'buttons'].includes(blk.type) && blk.look !== 'profile' && !(phone.matches && blk.type === 'cards');
    itemBar.replaceChildren(
      h('span', { class: 'ed-handle', title: 'Drag to move', on: { pointerdown: (e) => { e.preventDefault(); watchDrag(e, { item: item.id, of: blk.id }, { label: 'Move' }); } } }, icon('drag', 16)),
      iconBtn(sideways ? 'left' : 'up', 'Move back', () => nudgeItem(blk.id, item.id, -1), { disabled: n === 0 }), iconBtn(sideways ? 'right' : 'down', 'Move on', () => nudgeItem(blk.id, item.id, 1), { disabled: n === blk.items.length - 1 }),
      blk.type !== 'gallery' && iconBtn('copy', 'Duplicate', () => duplicateItem(blk.id, item.id)), iconBtn('bin', 'Remove', () => removeItem(blk.id, item.id)));
    itemBar.hidden = false;
  }
  return sec;
}

const TOP = 56; // height of the top bar
function placeBars() {
  const { blk, item } = selected();
  const el = blk && blockEl(blk.id);
  addBelow.hidden = sizer.hidden = !el;
  if (el) {
    const r = el.getBoundingClientRect();
    const left = pageEl.getBoundingClientRect().left;
    const right = pageEl.getBoundingClientRect().right;
    if (!phone.matches) {
      const bh = bar.offsetHeight;
      let y = r.top - bh - 10;
      if (y < TOP + 6) y = r.bottom - bh > TOP + 60 ? TOP + 6 : r.bottom + 10; // stay in reach on long blocks
      bar.style.top = y + 'px';
      bar.style.left = Math.max(left + 8, Math.min(r.left - 6, right - bar.offsetWidth - 8)) + 'px';
      bar.classList.toggle('is-away', r.bottom < TOP || r.top > innerHeight);
    } else { bar.style.top = bar.style.left = ''; bar.classList.remove('is-away'); }
    addBelow.style.top = r.bottom - 2 + 'px';
    addBelow.style.left = r.left + r.width / 2 - 14 + 'px';
    addBelow.classList.toggle('is-away', r.bottom < TOP + 20 || r.bottom > innerHeight - 4);
    const pic = blk.type === 'photo' && blk.src && el.querySelector('.ph-frame');
    sizer.hidden = !pic;
    if (pic) { const p = pic.getBoundingClientRect(); sizer.style.left = (blk.align === 'right' ? p.left - 7 : p.right - 9) + 'px'; sizer.style.top = p.bottom - 9 + 'px'; sizer.classList.toggle('is-left', blk.align === 'right'); sizer.classList.toggle('is-away', p.bottom < TOP + 10); }
    const it = item && itemEl(blk.id, item.id);
    itemBar.hidden = !it;
    if (it) {
      const p = it.getBoundingClientRect();
      itemBar.style.left = Math.max(left + 4, Math.min(p.right - itemBar.offsetWidth - 6, right - itemBar.offsetWidth - 4)) + 'px';
      itemBar.style.top = (['buttons', 'links'].includes(blk.type) ? p.bottom + 5 : p.top + 6) + 'px';
      itemBar.classList.toggle('is-away', p.bottom < TOP + 30 || p.top > innerHeight);
      if (['buttons'].includes(blk.type)) addBelow.hidden = true;
    }
  }
  placeSectionBar();
}

let hoverSec = null;
function placeSectionBar() {
  const { sec, blk } = selected();
  const s = (hoverSec && findSection(hoverSec)) || sec;
  const el = s && secEl(s.id);
  secBar.hidden = secAdd.hidden = !el || document.body.classList.contains('is-drag');
  if (secBar.hidden) return;
  const fixed = sectionHasFixed(s);
  if (secBar.dataset.for !== s.id || secBar.dataset.fixed !== String(fixed)) {
    secBar.dataset.for = s.id; secBar.dataset.fixed = String(fixed);
    secBar.replaceChildren(handle('Section', { section: s.id }, ''),
      iconBtn('bg', 'Background and spacing', () => { select({ sec: s.id }); showPanel('settings', { open: true }); }),
      iconBtn('up', 'Move section up', () => { nudgeSection(s.id, -1); secEl(s.id).scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }), iconBtn('down', 'Move section down', () => { nudgeSection(s.id, 1); secEl(s.id).scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }),
      ...(fixed ? [] : [iconBtn('copy', 'Duplicate section', () => duplicateSection(s.id)), iconBtn('bin', 'Delete section', () => deleteSection(s.id))]));
  }
  const r = el.getBoundingClientRect();
  secBar.style.left = r.left + 6 + 'px';
  secBar.style.top = Math.max(TOP + 6, Math.min(r.top + 6, r.bottom - secBar.offsetHeight - 6)) + 'px';
  secBar.classList.toggle('is-away', r.bottom < TOP + 40 || r.top > innerHeight - 40 || (phone.matches && !!blk));
  secAdd.dataset.after = s.id;
  secAdd.style.left = r.left + r.width / 2 - secAdd.offsetWidth / 2 + 'px';
  secAdd.style.top = r.bottom - 14 + 'px';
  // The + under a selected block and this button can land on the same place; the block's wins.
  const clash = !addBelow.hidden && Math.abs(parseFloat(addBelow.style.top) - (r.bottom - 14)) < 30;
  secAdd.classList.toggle('is-away', clash || r.bottom < TOP + 20 || r.bottom > innerHeight);
}
async function deleteSection(id) {
  const n = findSection(id).rows.reduce((a, r) => a + r.cols.reduce((b, c) => b + c.blocks.length, 0), 0);
  removeSection(id);
  if (n) toast('Section deleted.', { action: 'Undo', onAction: () => step(-1) });
}
const follow = (id) => requestAnimationFrame(() => blockEl(id)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));

let pending;
const refresh = () => { cancelAnimationFrame(pending); pending = requestAnimationFrame(placeBars); };
on('select', () => { buildBars(); refresh(); });
on('change', (x) => { if (!x.text) { if (field && !field.isConnected) field = null; buildBars(); } refresh(); top.paint(); });
addEventListener('scroll', refresh, { passive: true });
addEventListener('resize', refresh);
new ResizeObserver(refresh).observe(pageEl);
pageEl.addEventListener('load', refresh, true);
document.addEventListener('selectionchange', () => { if (rich() && field.contains(getSelection().anchorNode)) tools.update(); });

// ---------- working on the page ----------
pageEl.addEventListener('mousemove', (e) => { const s = e.target.closest('[data-sec]')?.dataset.sec; if (s && s !== hoverSec) { hoverSec = s; refresh(); } });
document.querySelector('.ed-canvas').addEventListener('mouseleave', (e) => { if (!e.relatedTarget?.closest?.('.ed-secbar, .ed-secadd, .ed-bar')) { hoverSec = null; refresh(); } });

const target = (el) => {
  const blk = el.closest('[data-blk]')?.dataset.blk;
  if (blk) return { blk, item: el.closest('[data-item]')?.dataset.item };
  const sec = el.closest('[data-sec]')?.dataset.sec;
  return sec ? { sec } : null;
};

pageEl.addEventListener('focusin', (e) => {
  const f = e.target.closest('[data-f]');
  if (!f) return;
  const had = field;
  field = f;
  if (!f.hasAttribute('data-plain')) startLine(f, f.closest('.b-cards') ? 'h3' : 'p');
  const t = target(f);
  if (S.sel?.blk === t.blk && (S.sel.item || undefined) === t.item) { if (had !== f) { buildBars(); refresh(); } } else select(t);
});
pageEl.addEventListener('focusout', () => setTimeout(() => {
  if (document.activeElement?.closest?.('[data-f], .ed-bar, dialog, .ui-menu') || !document.hasFocus()) return;
  field = null;
  if (S.sel?.blk) { buildBars(); refresh(); }
}));
pageEl.addEventListener('input', (e) => {
  const f = e.target.closest('[data-f]');
  if (!f) return;
  if (!f.hasAttribute('data-plain')) { startLine(f, f.closest('.b-cards') ? 'h3' : 'p'); tidy(f); }
  typed(f);
  tools.update();
});
pageEl.addEventListener('paste', (e) => {
  const f = e.target.closest?.('[data-f]');
  if (!f) return;
  const pics = [...e.clipboardData.files].filter((x) => x.type.startsWith('image/'));
  if (pics.length) return; // handled below, as a new photo
  e.stopPropagation();
  onPaste(e, f);
});
pageEl.addEventListener('keydown', (e) => { const f = e.target.closest('[data-f]'); if (f) onTextKey(e, f, () => typed(f)); });
pageEl.addEventListener('dragstart', (e) => e.preventDefault());
pageEl.addEventListener('drop', (e) => { if (e.target.closest('[data-f]') && !e.dataTransfer.files.length) e.preventDefault(); });

pageEl.addEventListener('click', (e) => {
  if (e.target.closest('a')) e.preventDefault();
  const b = e.target.closest('[data-act]');
  const t = target(e.target);
  if (b) {
    const { act } = b.dataset;
    if (act === 'photo') { select(t); photosInto(t.blk, t.item); }
    if (act === 'add-item') {
      const it = addItem(t.blk);
      const f = itemEl(t.blk, it.id)?.querySelector('[data-f]');
      if (f) { f.focus(); startLine(f); }
    }
    const col = b.closest('[data-empty]')?.dataset.empty;
    if (act === 'fill') fillColumn(col, b.dataset.type);
    if (act === 'fill-more') addMenu(b, { kind: 'col', col, before: null });
    return;
  }
  if (e.target.closest('[data-f]')) return; // choosing text already selected its block
  if (e.target.closest('[data-slide]')) { const tr = e.target.closest('.slides').querySelector('.slides-track'); tr.scrollBy({ left: Number(e.target.closest('[data-slide]').dataset.slide) * tr.clientWidth, behavior: 'smooth' }); }
  document.activeElement?.blur?.();
  field = null;
  select(t);
});
pageEl.addEventListener('dblclick', (e) => { if (e.target.tagName === 'IMG' && !e.target.closest('[data-f], .product, .journal-card')) { const t = target(e.target); photosInto(t.blk, t.item); } });

// Photos, cards and other things without text under the pointer can be dragged directly with a mouse.
pageEl.addEventListener('pointerdown', (e) => {
  const split = e.target.closest('.ed-split');
  if (split) return dragSplit(e, split);
  if (e.pointerType !== 'mouse' || e.target.closest('[data-f], button, .slides-track')) return;
  const t = target(e.target);
  if (!t?.blk) return;
  const { blk } = findBlock(t.blk);
  if (t.item && blk.items.length > 1) watchDrag(e, { item: t.item, of: t.blk }, { label: 'Move', far: 8 });
  else watchDrag(e, { block: t.blk }, { label: TYPES[blk.type].name, far: 8 });
});

/** The line between two columns: drag it to make one wider. */
function dragSplit(e, split) {
  e.preventDefault();
  const rowEl = split.closest('[data-row]');
  const row = findSection(split.closest('[data-sec]').dataset.sec).rows.find((r) => r.id === rowEl.dataset.row);
  const i = Number(split.dataset.split);
  const colsEl = [...rowEl.children];
  const x0 = colsEl[i].getBoundingClientRect().left; const x1 = colsEl[i + 1].getBoundingClientRect().right;
  const sum = row.cols[i].w + row.cols[i + 1].w;
  const w = row.cols.map((c) => c.w);
  document.body.classList.add('is-sizing');
  const move = (ev) => {
    const a = Math.round((Math.min(0.9, Math.max(0.1, (ev.clientX - x0) / (x1 - x0))) * sum) * 2) / 2;
    w[i] = Math.max(2, Math.min(sum - 2, a)); w[i + 1] = sum - w[i];
    rowEl.style.setProperty('--cols', w.map((n) => `minmax(0,${n}fr)`).join(' '));
    refresh();
  };
  const up = () => {
    removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
    document.body.classList.remove('is-sizing');
    change(() => row.cols.forEach((c, n) => { c.w = w[n]; }));
  };
  addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
}

sizer.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  const { blk } = selected();
  const el = blockEl(blk.id);
  const full = el.getBoundingClientRect();
  const fig = el.querySelector('.ph');
  let w = blk.width;
  document.body.classList.add('is-sizing');
  const move = (ev) => {
    const px = blk.align === 'right' ? full.right - ev.clientX : blk.align === 'center' ? Math.abs(ev.clientX - (full.left + full.width / 2)) * 2 : ev.clientX - full.left;
    w = Math.max(15, Math.min(100, Math.round((px / full.width) * 20) * 5));
    fig.style.width = w + '%';
    refresh();
  };
  const up = () => {
    removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
    document.body.classList.remove('is-sizing');
    change(() => { blk.width = w; });
  };
  addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
});

/** Photos dropped onto the page or pasted: into the photo under the pointer, or as new ones. */
async function dropPhotos(files, spot, el) {
  const t = el && el.closest('[data-act="photo"], .b-photo') && target(el);
  if (t?.blk) return photosInto(t.blk, t.item, files);
  const pics = await pickPhotos({ multiple: files.length > 1, files });
  if (!pics.length) return;
  const at = spot || (S.sel?.blk ? { kind: 'col', col: selected().col.id, before: selected().col.blocks[selected().col.blocks.indexOf(selected().blk) + 1]?.id || null } : { kind: 'section', before: null });
  const b = pics.length > 1 ? makeBlock('gallery', { items: pics }) : makeBlock('photo', pics[0]);
  insertBlock(b, at);
  follow(b.id);
}
watchFiles(dropPhotos);

// ---------- keys, copy and paste ----------
const typing = () => document.activeElement?.closest?.('[data-f], input, textarea, select, dialog');
addEventListener('keydown', (e) => {
  const mod = e.metaKey || e.ctrlKey;
  const k = e.key.toLowerCase();
  if (document.querySelector('dialog[open]')) return;
  const inForm = document.activeElement?.matches?.('input, textarea, select');
  if (mod && k === 'z' && !inForm) { e.preventDefault(); step(e.shiftKey ? 1 : -1); return; }
  if (mod && k === 'y' && !inForm) { e.preventDefault(); step(1); return; }
  if (mod && k === 's') { e.preventDefault(); save().then(() => toast('Your draft is saved.')).catch(oops); return; }
  if (e.key === 'Escape') { if (document.activeElement?.closest?.('[data-f]')) document.activeElement.blur(); else if (S.sel) select(null); return; }
  if (typing() || !S.sel) return;
  if (mod && k === 'd' && S.sel.blk) { e.preventDefault(); duplicateBlock(S.sel.blk); }
  if ((e.key === 'Delete' || e.key === 'Backspace') && !document.activeElement?.closest?.('.ed-side, .ed-top')) {
    e.preventDefault();
    if (S.sel.item) removeItem(S.sel.blk, S.sel.item); else if (S.sel.blk) removeBlock(S.sel.blk);
  }
});
function copyBlock(blk) { setCopied(blk); toast('Copied. Open another page and press "Paste what you copied" in Add.'); }
document.addEventListener('copy', (e) => {
  const { blk } = selected();
  if (!blk || typing() || !getSelection().isCollapsed || isFixed(blk)) return;
  e.preventDefault();
  e.clipboardData.setData('text/html', '<meta name="saakav-block">');
  copyBlock(blk);
});
document.addEventListener('paste', (e) => {
  if (e.defaultPrevented || document.querySelector('dialog[open]') || document.activeElement?.matches?.('input, textarea')) return;
  const pics = [...e.clipboardData.files].filter((x) => x.type.startsWith('image/'));
  if (pics.length) { e.preventDefault(); dropPhotos(pics); } else if (!typing() && e.clipboardData.getData('text/html').includes('saakav-block')) { e.preventDefault(); pasteBlock(); }
});

// ---------- the top bar ----------
const $ = (id) => document.getElementById(id);
const WORDS = { saving: 'Saving…', waiting: 'Saving…', failed: 'Not saved yet' };
const top = {
  paint() {
    $('ed-undo').disabled = !canUndo(); $('ed-redo').disabled = !canRedo();
    const s = $('ed-status');
    s.textContent = WORDS[S.status] || (S.page.has_draft ? (S.page.live ? 'Draft saved. Visitors see the old version until you publish' : 'Draft saved. Not published yet') : 'Visitors see this version');
    s.classList.toggle('is-bad', S.status === 'failed');
    s.classList.toggle('is-draft', !!S.page.has_draft);
    $('ed-publish').disabled = !S.page.has_draft && !isDirty() && S.page.live;
  },
};
on('status', () => top.paint());
$('ed-undo').addEventListener('click', () => step(-1));
$('ed-redo').addEventListener('click', () => step(1));
$('ed-name').addEventListener('click', () => { $('side').classList.contains('is-open') ? $('side').classList.remove('is-open') : showPanel('pages', { open: true }); });
$('ed-back').addEventListener('click', async (e) => { if (!isDirty()) return; e.preventDefault(); try { await save(); location.href = e.target.href; } catch { /* the message is already on screen */ } });

/** Buttons that go nowhere and empty photos are easy to miss, so point them out before publishing. */
function loose() {
  const out = [];
  for (const s of S.doc.sections) for (const r of s.rows) for (const c of r.cols) for (const b of c.blocks) {
    if (b.type === 'buttons') for (const i of b.items) if (i.label && !i.href) out.push({ blk: b.id, item: i.id, text: `The button "${i.label}" does not go anywhere yet, so visitors will not see it.` });
    if (b.type === 'photo' && !b.src) out.push({ blk: b.id, text: 'There is an empty photo, which visitors will not see.' });
  }
  return out;
}
$('ed-publish').addEventListener('click', async () => {
  const gaps = loose();
  if (gaps.length && !(await ask({ title: 'Publish anyway?', text: gaps[0].text + (gaps.length > 1 ? ` (And ${gaps.length - 1} more like it.)` : ''), ok: 'Publish', cancel: 'Show me' }))) return select(gaps[0]);
  const b = $('ed-publish');
  b.disabled = true; b.textContent = 'Publishing…';
  try {
    const r = await publish();
    if (r) toast(`Published. Visitors now see this version.${r.alsoChanged.length ? ` Also updated: ${r.alsoChanged.join(', ')}.` : ''}`, { action: 'View', onAction: () => open(S.page.kind === 'footer' ? '/' : S.page.url, '_blank'), stay: 9000 });
  } catch (e) { oops(e); }
  b.textContent = 'Publish';
  top.paint();
});

const previewUrl = () => (S.page.kind === 'footer' ? '/?preview=1&footer=draft' : `${S.page.url}?preview=1`);
$('ed-preview').addEventListener('click', async () => {
  try { await save(); } catch { return; }
  const frame = h('iframe', { src: previewUrl(), title: 'Preview' });
  const wrap = h('div', { class: 'pv-stage' }, h('div', { class: 'pv-frame' }, frame));
  const sizes = [['100%', 'Computer'], ['768px', 'Tablet'], ['390px', 'Phone']];
  const row = h('div', { class: 'ui-seg' }, sizes.map(([w, label], i) => h('button', { type: 'button', class: i ? '' : 'is-on', on: { click: (e) => { wrap.firstChild.style.width = w; wrap.classList.toggle('is-small', i > 0); [...row.children].forEach((c) => c.classList.toggle('is-on', c === e.currentTarget)); } } }, label)));
  const box = h('dialog', { class: 'pv', 'aria-label': 'Preview' }, h('div', { class: 'pv-top' }, h('span', null, 'Preview: visitors do not see this until you publish'), row, btn('Back to editing', () => box.close(), 'primary')), wrap);
  box.addEventListener('close', () => box.remove());
  document.body.append(box);
  box.showModal();
});

$('ed-more').addEventListener('click', (e) => menu(e.currentTarget, [
  S.page.kind !== 'footer' && { label: 'Page settings', icon: 'gear', note: 'Name, web address, description', fn: () => pageSettings(S.pages.find((p) => p.id === S.page.id)) },
  { label: 'Earlier versions', icon: 'clock', note: 'Go back to how the page was', fn: versions },
  S.page.kind !== 'footer' && S.page.live && { label: 'Open the live page', icon: 'eye', fn: () => open(S.page.url, '_blank') },
  S.page.live && { label: 'Throw away changes', icon: 'undo', note: 'Back to what visitors see now', disabled: !S.page.has_draft && !isDirty(), danger: true, fn: async () => {
    if (await ask({ title: 'Throw away your changes?', text: 'The page goes back to what visitors see now.', ok: 'Throw away', danger: true })) try { await discard(); toast('Back to the published version.', { action: 'Undo', onAction: () => step(-1) }); } catch (x) { oops(x); }
  } },
], { align: 'right' }));

async function versions() {
  let list;
  try { ({ versions: list } = await api(`/page/${S.page.id}/versions`)); } catch (e) { return oops(e); }
  const d = dialog({
    title: 'Earlier versions', wide: false,
    body: list.length ? h('div', { class: 'ver-list' }, list.map((v, i) => h('div', { class: 'ver' },
      h('div', null, h('strong', null, v.when), h('small', null, [i === 0 && S.page.live ? 'On the site now' : null, v.note, v.author && `by ${v.author}`].filter(Boolean).join(' · '))),
      S.page.kind !== 'footer' && h('a', { href: `${S.page.url}?version=${v.id}`, target: '_blank' }, 'Look'),
      btn('Bring back', async () => {
        try { const { doc } = await api(`/page/${S.page.id}/version/${v.id}`); d.close(); replaceDoc(doc); toast('That version is now your draft. Publish to show it to visitors.', { action: 'Undo', onAction: () => step(-1), stay: 9000 }); } catch (e) { oops(e); }
      }, 'small')))) : h('p', { class: 'ui-text' }, 'Each time you publish, that version is kept here.'),
  });
}

document.querySelectorAll('[data-frame-go]').forEach((b) => b.addEventListener('click', () => {
  if (b.dataset.frameGo === 'menu') showPanel('pages', { open: true }); else openPage(S.pages.find((p) => p.kind === 'footer').id);
}));
document.getElementById('ed-addsec').addEventListener('click', () => newSection(S.doc.sections.at(-1)?.id));
document.querySelectorAll('[data-phone-tab]').forEach((b) => b.addEventListener('click', () => showPanel(b.dataset.phoneTab, { open: true })));

// ---------- start ----------
draw();
redrawMenu();
showPanel(location.hash === '#pages' ? 'pages' : 'insert');
top.paint();
if (location.hash === '#new') { showPanel('pages'); newPage(); }
if (location.hash) history.replaceState(null, '', location.pathname);
document.body.classList.add('is-ready');
