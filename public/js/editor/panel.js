// The side panel: things to add, pages, the look of the site, and settings for whatever is selected.
import { TYPES, videoEmbed } from '../blocks.js';
import { h, icon, iconBtn, btn, api, toast, oops, field, textInput, seg, slider, select as pickOne, toggle } from './ui.js';
import { S, on, select, selected, change, findBlock, removeBlock, removeSection, sectionHasFixed, isFixed, addItem, secEl } from './core.js';
import { insertPanel, photosInto } from './insert.js';
import { pagesPanel } from './pages.js';
import { pickLink, describeLink } from './links.js';
import { pickPhotos } from './photos.js';

const side = document.getElementById('side');
const body = h('div', { class: 'side-body' });
const tabs = h('div', { class: 'side-tabs', role: 'tablist' });
let mode = 'insert';
let wasMode = 'insert';
const TABS = [['insert', 'Add'], ['pages', 'Pages'], ['look', 'Look']];

export function showPanel(m, { open = false } = {}) {
  if (mode === 'look' && m !== 'look') wear(S.look); // colours tried out but not saved
  if (m !== 'settings') wasMode = m;
  mode = m;
  tabs.replaceChildren(...TABS.map(([k, label]) => h('button', { type: 'button', role: 'tab', 'aria-selected': String(mode === k), class: mode === k ? 'is-on' : '', on: { click: () => showPanel(k, { open: true }) } }, label)),
    h('button', { type: 'button', class: 'side-close', 'aria-label': 'Close', on: { click: () => side.classList.remove('is-open') } }, icon('close')));
  body.replaceChildren({ insert: insertPanel, pages: pagesPanel, look: lookPanel, settings: settingsPanel }[mode]());
  body.scrollTop = 0;
  if (open) side.classList.add('is-open');
}
side.append(tabs, body);

on('select', (sel) => { if (sel) { if (mode !== 'settings') side.classList.remove('is-open'); showPanel('settings'); } else { side.classList.remove('is-open'); if (mode === 'settings') showPanel(wasMode); } });
on('change', (x) => {
  if (mode !== 'settings' || x.text || body.contains(document.activeElement) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) return;
  const top = body.scrollTop;
  body.replaceChildren(settingsPanel());
  body.scrollTop = top;
});

// ---------- settings for what is selected ----------
const swatch = (cls) => h('span', { class: `sw sw-${cls}` });
const SHAPE_WORDS = { natural: 'As it is', landscape: 'Landscape', wide: 'Wide', square: 'Square', portrait: 'Portrait', circle: 'Round' };

function linkField(label, target, key) {
  const open = async () => {
    const got = await pickLink({ href: target[key] || '', canRemove: !!target[key] });
    if (got) { change(() => { target[key] = got.remove ? '' : got.href; }, { key: `${target.id}:${key}` }); showPanel('settings'); }
  };
  return h('div', { class: 'ui-field' }, h('span', { class: 'ui-label' }, label),
    h('button', { type: 'button', class: `link-row${target[key] ? '' : ' is-empty'}`, on: { click: open } }, icon('link', 16), h('span', null, describeLink(target[key], S.pages)), h('em', null, target[key] ? 'Change' : 'Choose')));
}

/** Pick which part of a cropped photo stays in view. */
function focusField(t) {
  const dot = h('span', { class: 'focus-dot' });
  const box = h('div', { class: 'focus-box', tabindex: '0', role: 'group', 'aria-label': 'Part of the photo to keep in view. Use the arrow keys to move it.' }, h('img', { src: t.src || t.image, alt: '', draggable: 'false' }), dot);
  const put = () => { dot.style.left = t.fx + '%'; dot.style.top = t.fy + '%'; };
  const set = (x, y) => { change(() => { t.fx = Math.round(Math.min(100, Math.max(0, x))); t.fy = Math.round(Math.min(100, Math.max(0, y))); }, { key: `${t.id}:focus` }); put(); };
  const at = (e) => { const r = box.getBoundingClientRect(); set(((e.clientX - r.left) / r.width) * 100, ((e.clientY - r.top) / r.height) * 100); };
  box.addEventListener('pointerdown', (e) => { e.preventDefault(); box.setPointerCapture(e.pointerId); at(e); box.onpointermove = at; });
  box.addEventListener('pointerup', () => { box.onpointermove = null; });
  box.addEventListener('keydown', (e) => { const d = { ArrowLeft: [-4, 0], ArrowRight: [4, 0], ArrowUp: [0, -4], ArrowDown: [0, 4] }[e.key]; if (d) { e.preventDefault(); set(t.fx + d[0], t.fy + d[1]); } });
  put();
  return h('div', { class: 'ui-field' }, h('span', { class: 'ui-label' }, 'Part to keep in view'), box, h('span', { class: 'ui-hint' }, 'Drag the dot to the most important part.'));
}

function photoFields(t, blkId, itemId, { cropped }) {
  return [
    t.src ? h('div', { class: 'photo-row' }, h('img', { src: t.src, alt: '' }), h('div', null, btn('Change photo', () => photosInto(blkId, itemId), 'small'),
      itemId && findBlock(blkId).blk.type === 'cards' && btn('Take photo off', () => change(() => { t.src = ''; }), 'small plain'))) : btn('Add a photo', () => photosInto(blkId, itemId), 'primary wide'),
    t.src && cropped && focusField(t),
    t.src && field('Describe the photo', textInput(t.alt, (v) => change(() => { t.alt = v; }, { key: `${t.id}:alt` }), { placeholder: 'e.g. Hanu asleep in the sun' }), 'Read aloud to people who cannot see it.'),
  ];
}

const opt = (b, key, label, options) => seg(label, options, b[key], (v) => change(() => { b[key] = v; }));
const num = (b, key, label, spec, unit = '') => slider(label, spec, b[key], (v) => change(() => { b[key] = v; }, { key: `${b.id}:${key}` }));
const str = (b, key, label, props, hint) => field(label, textInput(b[key], (v) => change(() => { b[key] = v; }, { key: `${b.id}:${key}` }), props), hint);
const shapes = (keys) => keys.map((k) => [k, h('span', { class: `shape shape-${k}` }), SHAPE_WORDS[k]]);
const perRow = (b, keys = ['2', '3', '4']) => opt(b, 'per', 'In a row', keys.map((k) => [k, k]));
const heads = (b) => [str(b, 'title', 'Heading'), str(b, 'more', 'Link on the right', { placeholder: 'Leave empty for none' })];

const FIELDS = {
  text: (b) => [opt(b, 'box', 'Put it in a box', [['none', 'No box'], ['paper', swatch('paper'), 'Light'], ['leaf', swatch('leaf'), 'Green'], ['soil', swatch('soil'), 'Earth']])],
  photo: (b) => [
    ...photoFields(b, b.id, null, { cropped: b.shape !== 'natural' }),
    opt(b, 'shape', 'Shape', shapes(TYPES.photo.fields.shape)),
    num(b, 'width', 'Size', { min: 15, max: 100, step: 5, unit: '%' }),
    b.width < 100 && opt(b, 'align', 'Position', [['left', 'Left'], ['center', 'Centre'], ['right', 'Right']]),
    linkField('When clicked, go to', b, 'href'),
  ],
  gallery: (b, i) => [
    i && [h('h3', null, 'This photo'), ...photoFields(i, b.id, i.id, { cropped: b.shape !== 'natural' && b.look === 'grid' }), h('h3', null, 'The whole gallery')],
    btn('Add photos', () => photosInto(b.id), 'wide'),
    opt(b, 'look', 'Show as', [['grid', 'Grid'], ['slides', 'Slideshow']]),
    b.look === 'grid' && perRow(b),
    opt(b, 'shape', 'Shape', shapes(TYPES.gallery.fields.shape)),
  ],
  cards: (b, i) => [
    i && [h('h3', null, 'This card'), ...photoFields(i, b.id, i.id, { cropped: true }), linkField('When the photo is clicked, go to', i, 'href'), h('h3', null, 'All the cards')],
    btn('Add a card', () => addItem(b.id), 'wide'),
    seg('Show as', [['grid', 'Side by side'], ['profile', 'One below the other']], b.look, (v) => change(() => { b.look = v; b.per = v === 'grid' ? '3' : '1'; })),
    b.look === 'grid' && perRow(b),
    b.look === 'grid' && opt(b, 'shape', 'Photo shape', shapes(TYPES.cards.fields.shape)),
  ],
  buttons: (b, i) => [
    i && [h('h3', null, 'This button'), str(i, 'label', 'Words'), linkField('Goes to', i, 'href'), opt(i, 'look', 'Style', [['primary', 'Filled'], ['plain', 'Outline']])],
    !i && h('p', { class: 'ui-hint' }, 'Click a button on the page to change its words or where it goes.'),
    opt(b, 'align', 'Position', [['left', 'Left'], ['center', 'Centre'], ['right', 'Right']]),
  ],
  links: (b, i) => [i ? [linkField('This line goes to', i, 'href')] : h('p', { class: 'ui-hint' }, 'Click a line on the page to choose where it goes.')],
  faq: (b, i) => [i ? toggle('Already open when the page loads', i.open, (v) => change(() => { i.open = v; })) : h('p', { class: 'ui-hint' }, 'Visitors see the headings and click one to read the text under it.')],
  divider: (b) => [opt(b, 'look', 'Length', [['full', 'Full'], ['short', 'Short']])],
  space: (b) => [num(b, 'size', 'Height', { min: 8, max: 240, step: 4 })],
  video: (b) => {
    const note = h('p', { class: 'ui-error', hidden: !b.url || !!videoEmbed(b.url) }, 'That is not a YouTube or Vimeo link.');
    return [field('YouTube or Vimeo link', textInput(b.url, (v) => { change(() => { b.url = v.trim(); }, { key: `${b.id}:url` }); note.hidden = !v.trim() || !!videoEmbed(v); }, { placeholder: 'https://youtu.be/…', inputmode: 'url' }), 'On YouTube, press Share and copy the link.'), note];
  },
  map: (b) => {
    let t; // the map is only drawn once the typing stops, or on leaving the box
    const set = (v) => { clearTimeout(t); if (v.trim() !== b.q) change(() => { b.q = v.trim(); }); };
    const input = textInput(b.q, (v) => { clearTimeout(t); t = setTimeout(set, 700, v); }, { placeholder: 'Name or address' });
    input.addEventListener('change', () => set(input.value));
    return [field('Place', input, 'Anyone visiting the page can see this place.'), num(b, 'height', 'Height', { min: 180, max: 640, step: 20 })];
  },
  products: (b) => [
    ...heads(b),
    seg('Which products', [['auto', 'Choose for me'], ['pick', 'I will choose']], b.pick.length || b.picking ? 'pick' : 'auto', (v) => { b.picking = v === 'pick'; if (v === 'auto') change(() => { b.pick = []; }); showPanel('settings'); }),
    b.pick.length || b.picking
      ? h('div', { class: 'ui-list' }, S.ctx.products.map((p) => toggle(p.name, b.pick.includes(p.id), (v) => change(() => { b.pick = v ? [...b.pick, p.id] : b.pick.filter((x) => x !== p.id); }))))
      : [field('From', pickOne([['', 'Everything in stock'], ...S.categories.map((c) => [c.key, c.label])], b.cat, (v) => change(() => { b.cat = v; }))), num(b, 'count', 'How many', { min: 1, max: 12 })],
  ],
  journal: (b) => [...heads(b), num(b, 'count', 'How many', { min: 1, max: 12 }), h('p', { class: 'ui-hint' }, 'The newest entries show first. ', h('a', { href: '/admin/journal', target: '_blank' }, 'Write or change entries'))],
  reviews: (b) => [str(b, 'title', 'Heading'), num(b, 'count', 'How many', { min: 1, max: 12 }), h('p', { class: 'ui-hint' }, 'The newest show first. ', h('a', { href: '/admin/reviews', target: '_blank' }, 'Add or change reviews'))],
  shop: () => [h('p', { class: 'ui-text' }, 'Your products show here by themselves. You can add text and photos above or below.'), h('p', null, h('a', { href: '/admin/products', target: '_blank' }, 'Change products and stock'))],
  entries: () => [h('p', { class: 'ui-text' }, 'Every journal entry shows here by itself.'), h('p', null, h('a', { href: '/admin/journal', target: '_blank' }, 'Write or change entries'))],
  menu: () => [h('p', { class: 'ui-text' }, 'These links follow the menu. Change them in Pages.'), btn('Open Pages', () => showPanel('pages'), 'small')],
};

function sectionFields(s) {
  const el = secEl(s.id);
  const change1 = (k) => (v) => change(() => { s[k] = v; });
  return [
    seg('Background', [['none', swatch('none'), 'None'], ['paper', swatch('paper'), 'Light'], ['leaf', swatch('leaf'), 'Green'], ['soil', swatch('soil'), 'Earth'], ['dark', swatch('dark'), 'Dark'], ['photo', icon('photo', 16), 'Photo']], s.bg, async (v) => {
      if (v === 'photo' && !s.image) { const [p] = await pickPhotos(); if (!p) return showPanel('settings'); change(() => { s.bg = v; s.image = p.src; s.fx = s.fy = 50; }); } else change(() => { s.bg = v; });
      showPanel('settings');
    }),
    s.bg === 'photo' && [
      s.image ? h('div', { class: 'photo-row' }, h('img', { src: s.image, alt: '' }), btn('Change photo', async () => { const [p] = await pickPhotos(); if (p) { change(() => { s.image = p.src; s.fx = s.fy = 50; }); showPanel('settings'); } }, 'small'))
        : btn('Choose the photo', async () => { const [p] = await pickPhotos(); if (p) { change(() => { s.image = p.src; }); showPanel('settings'); } }, 'primary wide'),
      s.image && focusField(s), s.image && num(s, 'shade', 'Darken, so text is easy to read', { min: 0, max: 90, step: 5, unit: '%' }),
    ],
    seg('Height', [['auto', 'Fits what is in it'], ['medium', 'Tall'], ['tall', 'Very tall']], s.height, change1('height')),
    seg('Width', [['wide', 'Wide'], ['narrow', 'Narrow'], ['center', 'Middle'], ['full', 'Full']], s.width, change1('width')),
    seg('Space above and below', [['s', 'Little'], ['m', 'Normal'], ['l', 'Lots']], s.pad, change1('pad')),
    el && !sectionHasFixed(s) && btn('Delete this section', () => removeSection(s.id), 'danger-plain wide'),
  ];
}

function settingsPanel() {
  const { sec, row, blk, item } = selected();
  if (!sec) return h('div');
  const title = blk ? TYPES[blk.type].name : 'Section';
  const head = h('div', { class: 'set-head' }, h('h2', null, title), btn('Done', () => select(null), 'small'));
  if (!blk) return h('div', null, head, sectionFields(sec));
  const linked = blk.sync && S.linked[blk.sync];
  return h('div', null, head,
    linked && h('div', { class: 'set-note' }, h('p', null, `This is also on ${linked.join(' and ')}. When you publish, it changes there too.`), h('button', { type: 'button', class: 'ui-link', on: { click: () => { change(() => { delete blk.sync; }); toast('This one is now separate.'); showPanel('settings'); } } }, 'Make this one separate')),
    (FIELDS[blk.type]?.(blk, item) || []),
    row.cols.length > 1 && seg('Line up the columns', [['top', 'Top'], ['center', 'Middle'], ['bottom', 'Bottom']], row.va, (v) => change(() => { row.va = v; })),
    h('div', { class: 'set-foot' },
      btn('Section settings', () => select({ sec: sec.id }), 'small'),
      !isFixed(blk) && btn('Delete', () => removeBlock(blk.id), 'small danger-plain')));
}

// ---------- the look of the whole site ----------
/** Shows a look in the editor. Leaving the Look tab without saving puts the real one back. */
function wear(L) {
  const c = S.colours[L.colour]; const f = S.fonts[L.font];
  document.getElementById('look-css').textContent = `:root{--leaf:${c.leaf};--leaf-dark:${c.dark};--leaf-tint:${c.tint};${f.css ? `--serif:${f.css}` : ''}}`;
  const header = document.querySelector('.ed-canvas .brand');
  header.querySelector('.brand-name').textContent = L.name || 'Sākav';
  let sub = header.querySelector('.brand-sub');
  if (!sub) { sub = h('span', { class: 'brand-sub' }); header.querySelector('.brand-words').append(sub); }
  sub.textContent = L.sub;
  header.querySelector('.brand-logo')?.remove();
  if (L.logo) header.prepend(h('img', { class: 'brand-logo', src: L.logo, alt: '' }));
}
function lookPanel() {
  const L = { ...S.look };
  const saveBtn = btn('Use this look on the site', async () => {
    saveBtn.disabled = true;
    try { S.look = (await api('/look', L)).look; toast('The new look is on the site.'); show(); } catch (e) { oops(e); saveBtn.disabled = false; }
  }, 'primary wide');
  const show = () => {
    wear(L);
    saveBtn.disabled = JSON.stringify(L) === JSON.stringify(S.look);
  };
  const logo = h('div', { class: 'photo-row' });
  const drawLogo = () => logo.replaceChildren(...[L.logo && h('img', { src: L.logo, alt: '' }), h('div', null, btn(L.logo ? 'Change logo' : 'Add a logo', async () => { const [p] = await pickPhotos(); if (p) { L.logo = p.src; drawLogo(); show(); } }, 'small'), L.logo && btn('Remove', () => { L.logo = ''; drawLogo(); show(); }, 'small plain'))].filter(Boolean));
  drawLogo();
  queueMicrotask(show);
  return h('div', null,
    h('p', { class: 'ui-hint' }, 'This changes every page. Try things out here: visitors only see it once you press the button below.'),
    h('div', { class: 'ui-field' }, h('span', { class: 'ui-label' }, 'Main colour'), (() => {
      const row = h('div', { class: 'colour-row' }, Object.entries(S.colours).map(([k, c]) => h('button', { type: 'button', title: c.name, 'aria-label': c.name, class: k === L.colour ? 'is-on' : '', style: { background: c.leaf }, on: { click: (e) => { L.colour = k; [...row.children].forEach((x) => x.classList.toggle('is-on', x === e.currentTarget)); show(); } } })));
      return row;
    })()),
    seg('Headings', Object.entries(S.fonts).map(([k, f]) => [k, h('span', { style: { fontFamily: f.css || '"Iowan Old Style", Palatino, Georgia, serif' } }, f.name)]), L.font, (v) => { L.font = v; show(); }),
    field('Name at the top', textInput(L.name, (v) => { L.name = v; show(); }, { maxlength: '40' })),
    field('Small line under it', textInput(L.sub, (v) => { L.sub = v; show(); }, { maxlength: '40' })),
    h('div', { class: 'ui-field' }, h('span', { class: 'ui-label' }, 'Logo'), logo),
    saveBtn,
    h('p', { class: 'ui-hint' }, 'The email address, FSSAI number and the message across the top are in ', h('a', { href: '/admin/settings', target: '_blank' }, 'Settings'), '.'));
}
export { iconBtn };
