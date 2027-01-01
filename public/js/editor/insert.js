// What can be added to a page: single blocks, ready-made layouts, and starting points for new pages.
import { h, icon, menu, toast } from './ui.js';
import { S, pageEl, secEl, selected, insertBlock, addSection, findBlock, copyOfBlock, blockEl, change, makeBlock, makeCol, makeRow, makeSection, select } from './core.js';
import { watchDrag } from './drag.js';
import { pickPhotos } from './photos.js';

const T = (html, over) => makeBlock('text', { html, ...over });
const photo = (over) => makeBlock('photo', over);
const sec = (rows, over) => makeSection(rows, over);
const single = (...blocks) => makeRow([makeCol(blocks)]);
const esc = (s) => h('i', null, s).innerHTML;
const emptyCards = (n, over = {}) => makeBlock('cards', { items: Array.from({ length: n }, () => ({ html: '<h3><br></h3>' })), ...over });

export const BLOCKS = [
  ['text', 'Text', 'text', () => T('')],
  ['heading', 'Heading', 'colour', () => T('<h2><br></h2>')],
  ['photo', 'Photo', 'photo', () => photo()],
  ['gallery', 'Photo gallery', 'gallery', () => makeBlock('gallery')],
  ['cards', 'Cards', 'cards', () => emptyCards(3)],
  ['buttons', 'Button', 'buttons', () => makeBlock('buttons', { items: [{ label: '', look: 'primary' }] })],
];
export const MORE = [
  ['links', 'List of links', 'links', () => makeBlock('links', { items: [{}, {}] })],
  ['faq', 'Fold-out text', 'faq', () => makeBlock('faq', { items: [{}, {}] })],
  ['divider', 'Line', 'divider', () => makeBlock('divider')],
  ['space', 'Empty space', 'space', () => makeBlock('space')],
  ['video', 'Video', 'video', () => makeBlock('video')],
  ['map', 'Map', 'map', () => makeBlock('map')],
  ['products', 'Shop products', 'products', () => makeBlock('products', { title: 'From the farm', more: 'See everything →' })],
  ['journal', 'Journal entries', 'journal', () => makeBlock('journal', { title: 'From the journal', more: 'All entries →' })],
  ['reviews', 'Customer reviews', 'reviews', () => makeBlock('reviews', { title: 'What people say' })],
];
export const LAYOUTS = [
  ['Photo and text', 'layoutA', () => sec([makeRow([makeCol([photo({ shape: 'landscape' })], 6), makeCol([T('<h2><br></h2>')], 6)], 'center')])],
  ['Text and photo', 'layoutB', () => sec([makeRow([makeCol([T('<h2><br></h2>')], 6), makeCol([photo({ shape: 'landscape' })], 6)], 'center')])],
  ['Two columns', 'col2', () => sec([makeRow([makeCol([T('<h3><br></h3>')], 6), makeCol([T('<h3><br></h3>')], 6)])])],
  ['Three columns', 'col3', () => sec([makeRow([1, 2, 3].map(() => makeCol([T('<h3><br></h3>')], 4)))])],
  ['People', 'person', () => sec([single(emptyCards(2, { look: 'profile', per: '1' }))], { width: 'narrow' })],
  ['Big photo banner', 'banner', () => sec([single(T('<h1><br></h1>'), makeBlock('buttons', { items: [{ label: '', look: 'primary' }] }))], { bg: 'photo', height: 'medium' })],
];

export const PAGE_STARTS = [
  ['Empty', 'page', (t) => [sec([single(T(`<h1>${esc(t)}</h1><p><br></p>`))], { width: 'narrow' })]],
  ['Story', 'layoutA', (t) => [
    sec([single(T(`<h1>${esc(t)}</h1><p class="lead"><br></p>`))], { width: 'narrow' }),
    sec([makeRow([makeCol([photo({ shape: 'landscape' })], 6), makeCol([T('')], 6)], 'center')], { pad: 's' })]],
  ['Photos', 'gallery', (t) => [sec([single(T(`<h1>${esc(t)}</h1><p class="lead"><br></p>`), makeBlock('gallery'))])]],
  ['People or animals', 'cards', (t) => [sec([single(T(`<h1>${esc(t)}</h1>`), emptyCards(3))])]],
  ['Questions', 'faq', (t) => [sec([single(T(`<h1>${esc(t)}</h1>`), makeBlock('faq', { items: [{}, {}, {}] }))], { width: 'narrow' })]],
];

const copied = () => { try { return JSON.parse(localStorage.getItem('saakav-block')); } catch { return null; } };
export const setCopied = (blk) => localStorage.setItem('saakav-block', JSON.stringify(blk));
export function pasteBlock() { const b = copied(); if (b) add(() => copyOfBlock(b, { keepLink: true })); }

/** Where something goes when it is clicked rather than dragged: after what is selected, or where the person is looking. */
function clickSpot() {
  const s = selected();
  if (s.blk) {
    const next = s.col.blocks[s.col.blocks.indexOf(s.blk) + 1];
    return { kind: 'col', col: s.col.id, before: next?.id || null };
  }
  const mid = innerHeight / 2;
  const target = s.sec || S.doc.sections.find((x) => { const r = secEl(x.id).getBoundingClientRect(); return r.bottom > mid; }) || S.doc.sections.at(-1);
  return target ? { kind: 'row', sec: target.id, before: null } : { kind: 'section', before: null };
}

const show = (id) => requestAnimationFrame(() => {
  const el = blockEl(id);
  if (!el) return;
  const r = el.getBoundingClientRect();
  if (r.top < 120 || r.bottom > innerHeight - 40) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  const t = el.querySelector('[data-f]');
  if (t && ['b-text', 'b-buttons'].some((c) => el.classList.contains(c))) { t.focus({ preventScroll: true }); getSelection().selectAllChildren(t.querySelector('h1,h2,h3,p') || t); getSelection().collapseToEnd(); }
});

/** Adds a block. Photos are chosen first, so an empty photo is never left behind by accident. */
export async function add(make, spot = clickSpot()) {
  const blk = make();
  if (['photo', 'gallery'].includes(blk.type) && !blk.src && !blk.items?.length) {
    const pics = await pickPhotos({ multiple: blk.type === 'gallery' });
    if (!pics.length) return;
    if (blk.type === 'photo') Object.assign(blk, pics[0]);
    else blk.items = pics.map((p) => ({ ...makeBlock('gallery', { items: [p] }).items[0] }));
  }
  insertBlock(blk, spot);
  show(blk.id);
}
const addLayout = async (make, before) => {
  const s = make();
  if (s.bg === 'photo') { const [p] = await pickPhotos(); if (!p) return; s.image = p.src; }
  if (before === undefined) { const at = selected().sec; before = at ? S.doc.sections[S.doc.sections.indexOf(at) + 1]?.id || null : null; }
  addSection(s, before);
  requestAnimationFrame(() => secEl(s.id)?.scrollIntoView({ block: 'center', behavior: 'smooth' }));
};

const tile = (label, ic, onClick, drag) => h('button', { type: 'button', class: 'tile', on: { click: onClick, pointerdown: (e) => { if (e.pointerType === 'mouse') watchDrag(e, drag, { label }); }, dragstart: (e) => e.preventDefault() } }, icon(ic, 22), h('span', null, label));
const tiles = (list) => h('div', { class: 'tiles' }, list.map(([, label, ic, make]) => tile(label, ic, () => add(make), { drop: (spot) => add(make, spot) })));

export function insertPanel() {
  const c = copied();
  return h('div', null,
    h('p', { class: 'ui-hint' }, matchMedia('(max-width: 900px)').matches ? 'Tap something to add it below what is selected.' : 'Drag something onto the page, or click it to add it below what is selected.'),
    c && h('button', { type: 'button', class: 'paste-row', on: { click: pasteBlock } }, icon('copy'), 'Paste what you copied'),
    tiles(BLOCKS),
    h('h3', null, 'Ready-made layouts'),
    h('div', { class: 'tiles' }, LAYOUTS.map(([label, ic, make]) => tile(label, ic, () => addLayout(make), { whole: true, drop: (s) => addLayout(make, s.before) }))),
    h('h3', null, 'More'),
    tiles(MORE));
}

/** The little "add" menu used by the + under a block and by empty columns. */
export const addMenu = (anchor, spot) => menu(anchor, [...BLOCKS, ...MORE].map(([, label, ic, make]) => ({ label, icon: ic, fn: () => add(make, spot) })));

/** Fill an empty column. */
export const fillColumn = (col, type) => add(BLOCKS.find(([k]) => k === type)[3], { kind: 'col', col, before: null });

export async function photosInto(blkId, itemId, files = null) {
  const { blk } = findBlock(blkId);
  const many = blk.type === 'gallery' && !itemId;
  const pics = await pickPhotos({ multiple: many, files });
  if (!pics.length || !findBlock(blkId)) return;
  change(() => {
    const b = findBlock(blkId).blk;
    if (many) b.items.push(...pics.map((p) => makeBlock('gallery', { items: [p] }).items[0]));
    else { const t = itemId ? b.items.find((i) => i.id === itemId) : b; Object.assign(t, { src: pics[0].src, fx: 50, fy: 50, alt: t.src ? pics[0].alt : t.alt || pics[0].alt }); }
  });
  select({ blk: blkId, item: itemId });
  if (many && pics.length > 1) toast(`${pics.length} photos added.`);
}
export { pageEl };
