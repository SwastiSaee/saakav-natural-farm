// Dragging: blocks, new blocks from the side panel, whole sections, and cards or photos inside a block.
// Works with a mouse, a finger or a pen.
import { h } from './ui.js';
import { S, pageEl, blockEl, secEl, moveBlock, moveSection, moveItem } from './core.js';

const rect = (el) => el.getBoundingClientRect();
const line = h('div', { class: 'ed-drop', hidden: true }, h('span'));
document.body.append(line);
const gapTo = (v, a, b) => (v < a ? a - v : v > b ? v - b : 0);
const nearest = (els, d) => els.reduce((best, el) => { const n = d(rect(el)); return !best || n < best.n ? { el, n } : best; }, null)?.el;

function showLine(box, label = '') {
  line.hidden = !box;
  if (!box) return;
  Object.assign(line.style, { left: box.x + 'px', top: box.y + 'px', width: Math.max(4, box.w) + 'px', height: Math.max(4, box.h) + 'px' });
  line.firstChild.textContent = label;
  line.classList.toggle('is-up', box.h > box.w);
  line.classList.toggle('is-fill', !!box.fill);
}

/** Where a block would land if let go at (x, y). Returns { spot, box } or null. */
export function blockSpot(x, y, moving = null) {
  const secs = [...pageEl.querySelectorAll(':scope > [data-sec]')];
  const canvas = rect(pageEl);
  if (x < canvas.left - 40 || x > canvas.right + 40) return null;
  const across = (yy) => ({ x: canvas.left + 12, y: yy - 2, w: canvas.width - 24, h: 4 });
  const newSection = (before, yy) => ({ spot: { kind: 'section', before }, box: across(yy), label: 'New section' });
  if (!secs.length) return newSection(null, canvas.top + 4);
  const sec = nearest(secs, (r) => gapTo(y, r.top, r.bottom));
  const sr = rect(sec);
  const next = secs[secs.indexOf(sec) + 1];
  if (y > sr.bottom) return newSection(null, sr.bottom);
  if (y - sr.top < 12) return newSection(sec.dataset.sec, sr.top);
  if (sr.bottom - y < 12) return newSection(next?.dataset.sec || null, sr.bottom);

  const rows = [...sec.querySelectorAll('[data-row]')];
  const row = nearest(rows, (r) => gapTo(y, r.top, r.bottom));
  const rr = rect(row);
  const cols = [...row.querySelectorAll(':scope > [data-col]')];
  const rowLine = (before, yy) => ({ spot: { kind: 'row', sec: sec.dataset.sec, before }, box: { x: rr.left, y: yy - 2, w: rr.width, h: 4 } });
  if (cols.length > 1 && y < rr.top - 2) return rowLine(row.dataset.row, rr.top - 10);
  if (cols.length > 1 && y > rr.bottom + 8) return rowLine(rows[rows.indexOf(row) + 1]?.dataset.row || null, rr.bottom + 10);

  const col = nearest(cols, (r) => gapTo(x, r.left, r.right) + gapTo(y, r.top, r.bottom) / 4);
  const cr = rect(col);
  const blks = [...col.querySelectorAll(':scope > [data-blk]')];
  if (!blks.length) { const e = rect(col.querySelector('.ed-empty') || col); return { spot: { kind: 'col', col: col.dataset.col, before: null }, box: { x: e.left, y: e.top, w: e.width, h: e.height, fill: true } }; }
  const blk = nearest(blks, (r) => gapTo(y, r.top, r.bottom));
  const br = rect(blk);
  const edge = Math.min(80, br.width * 0.2);
  const alone = moving === blk.dataset.blk && cols.length === 1;
  if (cols.length < 4 && !alone && innerWidth > 700 && y > br.top && y < br.bottom) {
    if (x < br.left + edge) return { spot: { kind: 'side', blk: blk.dataset.blk, side: 'left' }, box: { x: br.left - 12, y: br.top, w: 4, h: br.height } };
    if (x > br.right - edge) return { spot: { kind: 'side', blk: blk.dataset.blk, side: 'right' }, box: { x: br.right + 8, y: br.top, w: 4, h: br.height } };
  }
  const after = y > br.top + br.height / 2;
  const nextBlk = blks[blks.indexOf(blk) + 1];
  return { spot: { kind: 'col', col: col.dataset.col, before: after ? nextBlk?.dataset.blk || null : blk.dataset.blk }, box: { x: cr.left, y: (after ? br.bottom + 10 : br.top - 12) - 2, w: cr.width, h: 4 } };
}

function sectionSpot(x, y) {
  const secs = [...pageEl.querySelectorAll(':scope > [data-sec]')];
  const c = rect(pageEl);
  const sec = secs.find((s) => { const r = rect(s); return y < r.top + r.height / 2; });
  const yy = sec ? rect(sec).top : rect(secs.at(-1)).bottom;
  return { spot: { before: sec?.dataset.sec || null }, box: { x: c.left + 12, y: yy - 2, w: c.width - 24, h: 4 } };
}

function itemSpot(x, y, blkId) {
  const items = [...blockEl(blkId).querySelectorAll('[data-item]')];
  const first = rect(items[0]);
  const sideways = items.length > 1 && Math.abs(rect(items[1]).top - first.top) < 6;
  const el = nearest(items, (r) => Math.hypot(gapTo(x, r.left, r.right), gapTo(y, r.top, r.bottom)));
  const r = rect(el);
  const after = sideways ? x > r.left + r.width / 2 : y > r.top + r.height / 2;
  const next = items[items.indexOf(el) + 1];
  const box = sideways ? { x: (after ? r.right + 7 : r.left - 11), y: r.top, w: 4, h: r.height } : { x: r.left, y: (after ? r.bottom + 6 : r.top - 10), w: r.width, h: 4 };
  return { spot: { before: after ? next?.dataset.item || null : el.dataset.item }, box };
}

/**
 * Starts watching a press that may turn into a drag.
 * what: { block } | { section } | { item, of } | { make, label, drop(spot), whole }
 */
export function watchDrag(e, what, { label = '', far = 5, onStart } = {}) {
  if (e.button) return;
  const sx = e.clientX; const sy = e.clientY;
  let live = false; let found = null; let ghost; let source; let raf; let px = sx; let py = sy;
  const seek = () => {
    found = what.section || what.whole ? sectionSpot(px, py) : what.item ? itemSpot(px, py, what.of) : blockSpot(px, py, what.block);
    if (px > pageEl.getBoundingClientRect().right + 40) found = null; // back over the side panel: let go to cancel
    showLine(found?.box, found?.label);
  };
  const scroll = () => {
    const top = 120; const bottom = innerHeight - 80;
    const by = py < top ? (py - top) / 6 : py > bottom ? (py - bottom) / 6 : 0;
    if (by) { scrollBy(0, Math.max(-22, Math.min(22, by))); seek(); }
    raf = requestAnimationFrame(scroll);
  };
  const move = (ev) => {
    if (ev.pointerId !== e.pointerId) return;
    px = ev.clientX; py = ev.clientY;
    if (!live) {
      if (Math.hypot(px - sx, py - sy) < far) return;
      live = true;
      getSelection().removeAllRanges();
      document.activeElement?.closest?.('[data-f]')?.blur();
      source = what.block ? blockEl(what.block) : what.section ? secEl(what.section) : what.item ? blockEl(what.of).querySelector(`[data-item="${what.item}"]`) : null;
      source?.classList.add('is-dragging');
      document.body.classList.add('is-drag');
      ghost = h('div', { class: 'ed-ghost' }, label);
      document.body.append(ghost);
      onStart?.();
      raf = requestAnimationFrame(scroll);
    }
    ev.preventDefault();
    ghost.style.transform = `translate(${px + 14}px, ${py + 10}px)`;
    seek();
  };
  const stop = (drop) => {
    removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', cancel);
    removeEventListener('keydown', esc, true); removeEventListener('touchmove', still);
    cancelAnimationFrame(raf);
    if (!live) return;
    ghost.remove(); showLine(null);
    source?.classList.remove('is-dragging');
    document.body.classList.remove('is-drag');
    // The click that follows a drag should not also press something.
    const eat = (ev) => { ev.stopPropagation(); ev.preventDefault(); };
    addEventListener('click', eat, { capture: true, once: true });
    setTimeout(() => removeEventListener('click', eat, true), 60);
    if (!drop || !found) return;
    const { spot } = found;
    if (what.block) moveBlock(what.block, spot);
    else if (what.section) moveSection(what.section, spot.before);
    else if (what.item) moveItem(what.of, what.item, spot.before);
    else what.drop(spot);
  };
  const up = (ev) => { if (ev.pointerId === e.pointerId) stop(true); };
  const cancel = () => stop(false);
  const esc = (ev) => { if (ev.key === 'Escape' && live) { ev.stopPropagation(); stop(false); } };
  const still = (ev) => { if (live) ev.preventDefault(); };
  addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', cancel);
  addEventListener('keydown', esc, true); addEventListener('touchmove', still, { passive: false });
}

/** Photos dragged in from the computer. onDrop(files, spot, element under the pointer) */
export function watchFiles(onDrop) {
  const has = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
  let found;
  addEventListener('dragover', (e) => {
    if (!has(e) || e.target.closest?.('dialog')) return;
    e.preventDefault();
    const slot = e.target.closest?.('[data-act="photo"], .b-photo');
    found = slot ? null : blockSpot(e.clientX, e.clientY);
    if (slot) { const r = rect(slot); showLine({ x: r.left, y: r.top, w: r.width, h: r.height, fill: true }); } else showLine(found?.box, found?.label);
  });
  addEventListener('dragleave', (e) => { if (!e.relatedTarget) showLine(null); });
  addEventListener('drop', (e) => {
    if (!has(e) || e.target.closest?.('dialog')) return;
    e.preventDefault();
    showLine(null);
    const files = [...e.dataTransfer.files].filter((f) => f.type.startsWith('image/') || /\.hei[cf]$/i.test(f.name));
    if (files.length) onDrop(files, found?.spot, e.target);
  });
}
export { S };
