// The Pages panel: every page, the menu order, new pages, page settings, and the bin.
import { h, icon, iconBtn, btn, api, dialog, ask, toast, oops, menu, field, textInput, select as pickOne, toggle } from './ui.js';
import { S, save, on } from './core.js';
import { PAGE_STARTS } from './insert.js';
import { pickLink } from './links.js';

const byId = (id) => S.pages.find((p) => p.id === id);
const inMenu = () => new Set(S.menu.flatMap((m) => [m.page, ...(m.kids || []).map((k) => k.page)]));
const FIXED = ['home', 'shop', 'journal', 'policy', 'footer'];
let host;

export async function openPage(id, hash = '') {
  if (id === S.page.id && !hash) return;
  try { await save(); } catch { return; }
  location.href = `/admin/site/edit/${id}${hash}`;
}

function take(state) {
  Object.assign(S, { pages: state.pages, menu: state.menu, bin: state.bin });
  redrawMenu();
  if (host?.isConnected) host.replaceWith(pagesPanel());
}
const run = async (fn, done) => { try { take(await fn()); if (done) toast(done); } catch (e) { oops(e); } };
const saveMenu = (m, done = 'Menu changed. Visitors see it straight away.') => run(() => api('/menu', { menu: m }), done);

/** Keep the copy of the menu at the top of the editor in step. */
export function redrawMenu() {
  const nav = document.querySelector('.ed-canvas #site-nav');
  const gap = nav?.querySelector('.nav-gap');
  if (!gap) return;
  while (gap.previousSibling) gap.previousSibling.remove();
  const label = (m) => (m.page ? byId(m.page)?.label : m.label);
  const live = (m) => !m.page || byId(m.page)?.live || m.page === S.page.id;
  for (const m of S.menu.filter(live)) {
    const a = h('a', { href: '#', class: m.page === S.page.id ? 'on' : '' }, label(m) || '');
    const kids = (m.kids || []).filter(live);
    gap.before(kids.length ? h('div', { class: 'nav-group' }, a, h('span', { class: 'nav-more' }, icon('caret', 12))) : a);
  }
}

// ---------- moving things in the menu ----------
const flat = () => S.menu.flatMap((m) => [{ m, depth: 0 }, ...(m.kids || []).map((k) => ({ m: k, depth: 1 }))]);
function rebuild(rows) { // from a flat list with depths back to a tree
  const out = [];
  for (const { m, depth } of rows) { const c = { ...m, kids: [] }; if (depth && out.length) out.at(-1).kids.push(c); else out.push(c); }
  return out;
}
function shift(i, dir) {
  const rows = flat();
  const size = rows[i].depth ? 1 : 1 + (rows[i].m.kids || []).length;
  if (rows[i].depth) { // within its own group, then out to the main menu
    const j = i + dir;
    if (rows[j]?.depth) [rows[i], rows[j]] = [rows[j], rows[i]]; else return;
  } else {
    const chunk = rows.splice(i, size);
    let j = dir < 0 ? i - 1 : i;
    if (dir < 0) { while (j > 0 && rows[j].depth) j--; if (j < 0) return; } else { if (!rows[j]) return; j++; while (rows[j]?.depth) j++; }
    rows.splice(j, 0, ...chunk);
  }
  saveMenu(rebuild(rows));
}

/** Drag a row up or down; pull it to the right to put it under the page above. */
function dragRow(e, li, i, list) {
  if (e.button) return;
  e.preventDefault();
  const rows = flat();
  const size = rows[i].depth ? 1 : 1 + (rows[i].m.kids || []).length;
  const els = [...list.querySelectorAll('.pg-row')];
  const start = { x: e.clientX, y: e.clientY };
  const mark = h('div', { class: 'pg-mark', hidden: true });
  let to = null; let deep = false; let live = false;
  list.append(mark);
  const move = (ev) => {
    if (!live && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 5) return;
    live = true;
    li.classList.add('is-dragging');
    to = els.findIndex((el) => { const r = el.getBoundingClientRect(); return ev.clientY < r.top + r.height / 2; });
    if (to < 0) to = els.length;
    if (to > i && to < i + size) to = i;
    const others = rows.filter((_, k) => k < i || k >= i + size);
    const at = to > i ? to - size : to;
    const above = others[at - 1]; const below = others[at];
    const canDeep = above && size === 1;
    const mustDeep = !!below?.depth;
    if (mustDeep && !canDeep) { mark.hidden = true; to = null; return; }
    deep = mustDeep || (canDeep && ev.clientX - start.x + rows[i].depth * 24 > 20);
    const lr = list.getBoundingClientRect();
    const y = to < els.length ? els[to].getBoundingClientRect().top : els.at(-1).getBoundingClientRect().bottom;
    Object.assign(mark.style, { top: y - lr.top - 1 + 'px', left: deep ? '26px' : '0' });
    mark.hidden = false;
  };
  const up = () => {
    removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
    mark.remove(); li.classList.remove('is-dragging');
    if (!live || to === null) return;
    const chunk = rows.splice(i, size);
    chunk[0].depth = deep ? 1 : 0;
    rows.splice(to > i ? to - size : to, 0, ...chunk);
    const next = rebuild(rows);
    if (JSON.stringify(next) !== JSON.stringify(rebuild(flat()))) saveMenu(next);
  };
  addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
}

const without = (id) => S.menu.flatMap((m) => { const kids = (m.kids || []).filter((k) => k.page !== id); return m.page === id ? kids : [{ ...m, kids }]; });

// ---------- the rows ----------
function status(p) {
  const draft = p.id === S.page.id ? S.page.has_draft : p.has_draft;
  if (!p.live) return h('span', { class: 'pg-tag' }, 'Not published');
  return draft ? h('span', { class: 'pg-tag soft' }, 'Changes not published') : null;
}

function pageMenu(anchor, p, i = -1) {
  const listed = inMenu().has(p.id);
  menu(anchor, [
    { label: 'Name, address and settings', icon: 'gear', fn: () => pageSettings(p) },
    p.kind !== 'footer' && { label: 'Open on the website', icon: 'eye', fn: () => open(p.url, '_blank') },
    p.kind !== 'footer' && { label: 'Make a copy', icon: 'copy', fn: async () => { try { await save(); const { id } = await api(`/page/${p.id}/copy`, {}); location.href = `/admin/site/edit/${id}`; } catch (e) { oops(e); } } },
    i >= 0 && '-', i >= 0 && { label: 'Move up', icon: 'up', fn: () => shift(i, -1) }, i >= 0 && { label: 'Move down', icon: 'down', fn: () => shift(i, 1) },
    ...(i >= 0 ? nestItems(i) : []),
    !['home', 'footer'].includes(p.kind) && '-',
    !['home', 'footer'].includes(p.kind) && (listed ? { label: 'Take out of the menu', icon: 'close', note: 'The page stays; only the menu link goes', fn: () => saveMenu(without(p.id)) } : { label: 'Show in the menu', icon: 'plus', fn: () => saveMenu([...S.menu, { page: p.id, kids: [] }]) }),
    p.kind === 'page' && p.live && { label: 'Hide from visitors', icon: 'eye', note: 'Keeps it as a draft', fn: () => hide(p) },
    p.kind === 'page' && { label: 'Delete page', icon: 'bin', danger: true, fn: () => remove(p) },
  ], { align: 'right' });
}
function nestItems(i) {
  const rows = flat();
  if (rows[i].depth) return [{ label: 'Move out to the main menu', icon: 'left', fn: () => { rows[i].depth = 0; const [r] = rows.splice(i, 1); let j = i; while (rows[j]?.depth) j++; rows.splice(j, 0, r); saveMenu(rebuild(rows)); } }];
  const above = rows.slice(0, i).findLast((r) => !r.depth);
  if (!above || (rows[i].m.kids || []).length) return [];
  return [{ label: `Put under "${above.m.page ? byId(above.m.page)?.label : above.m.label}"`, icon: 'right', fn: () => { rows[i].depth = 1; saveMenu(rebuild(rows)); } }];
}

async function hide(p) {
  if (!(await ask({ title: `Hide "${p.title}"?`, text: 'Visitors will no longer be able to open it. It stays here as a draft, and you can publish it again any time.', ok: 'Hide page' }))) return;
  try {
    await save();
    const r = await api(`/page/${p.id}/unpublish`, {});
    if (p.id === S.page.id) return location.reload();
    take(r); toast('The page is hidden.');
  } catch (e) { oops(e); }
}
async function remove(p) {
  if (!(await ask({ title: `Delete "${p.title}"?`, text: 'It comes off the site and the menu. You can bring it back later from "Deleted pages".', ok: 'Delete page', danger: true }))) return;
  try {
    if (p.id === S.page.id) await save();
    const r = await api(`/page/${p.id}/delete`, {});
    if (p.id === S.page.id) return openHome();
    take(r); toast(`"${p.title}" was deleted.`, { action: 'Bring it back', onAction: () => run(() => api(`/page/${p.id}/restore`, {}), 'The page is back. Add it to the menu if you want it there.') });
  } catch (e) { oops(e); }
}
const openHome = () => { location.href = `/admin/site/edit/${S.pages.find((p) => p.kind === 'home').id}#pages`; };

function row(p, { i = -1, depth = 0, list = null, link = null } = {}) {
  const here = p && p.id === S.page.id;
  const li = h('div', { class: `pg-row${here ? ' is-here' : ''}${depth ? ' is-sub' : ''}` });
  if (i >= 0) li.append(h('span', { class: 'pg-drag', title: 'Drag to move. Pull right to put it under the page above.', on: { pointerdown: (e) => dragRow(e, li, i, list) } }, icon('drag', 16)));
  if (link) {
    li.append(h('span', { class: 'pg-name' }, icon('link', 15), h('span', null, link.label)), iconBtn('more', `Options for ${link.label}`, (e) => menu(e.currentTarget, [
      { label: 'Change link', icon: 'link', fn: () => menuLink(link) }, { label: 'Move up', icon: 'up', fn: () => shift(i, -1) }, { label: 'Move down', icon: 'down', fn: () => shift(i, 1) }, ...nestItems(i), '-',
      { label: 'Remove from the menu', icon: 'bin', danger: true, fn: () => saveMenu(S.menu.flatMap((m) => (m === link ? m.kids || [] : [{ ...m, kids: (m.kids || []).filter((k) => k !== link) }]))) },
    ], { align: 'right' })));
    return li;
  }
  li.append(h('button', { type: 'button', class: 'pg-name', title: here ? 'You are editing this page' : `Edit ${p.title}`, on: { click: () => openPage(p.id) } }, icon(p.kind === 'home' ? 'banner' : 'page', 15), h('span', null, p.kind === 'footer' ? 'Footer (bottom of every page)' : p.label), status(p)),
    iconBtn('more', `Options for ${p.title}`, (e) => pageMenu(e.currentTarget, p, i)));
  return li;
}

async function menuLink(old = null) {
  const got = await pickLink({ href: old?.href || '', text: old?.label || '' });
  if (!got?.href) return;
  if (old) { old.label = got.text; old.href = got.href; saveMenu(S.menu); } else saveMenu([...S.menu, { label: got.text, href: got.href, kids: [] }]);
}

export function pagesPanel() {
  const listed = inMenu();
  const list = h('div', { class: 'pg-list' });
  list.append(...flat().map(({ m, depth }, i) => (m.page ? byId(m.page) && row(byId(m.page), { i, depth, list }) : row(null, { i, depth, list, link: m }))).filter(Boolean));
  const other = S.pages.filter((p) => p.kind === 'page' && !listed.has(p.id));
  const fixedOut = S.pages.filter((p) => ['shop', 'journal'].includes(p.kind) && !listed.has(p.id));
  host = h('div', null,
    h('button', { type: 'button', class: 'ui-btn primary wide', on: { click: () => newPage() } }, icon('plus'), 'New page'),
    row(S.pages.find((p) => p.kind === 'home')),
    h('h3', null, 'Menu'),
    list,
    h('button', { type: 'button', class: 'ui-link', on: { click: () => menuLink() } }, '+ Add a link to the menu'),
    other.length + fixedOut.length ? [h('h3', null, 'Not in the menu'), [...other, ...fixedOut].map((p) => row(p))] : '',
    h('h3', null, 'Shop policies and footer'),
    S.pages.filter((p) => ['policy', 'footer'].includes(p.kind)).map((p) => row(p)),
    S.bin.length ? h('details', { class: 'pg-bin' }, h('summary', null, `Deleted pages (${S.bin.length})`), S.bin.map((p) => h('div', { class: 'pg-row' }, h('span', { class: 'pg-name' }, h('span', null, p.title), h('small', null, p.when)), btn('Bring back', () => run(() => api(`/page/${p.id}/restore`, {}), 'The page is back. Add it to the menu if you want it there.'), 'small')))) : '');
  return host;
}

// ---------- dialogs ----------
export function newPage() {
  let start = 0;
  let where = 'menu';
  const name = textInput('', null, { placeholder: 'For example: Farm stay', maxlength: '100' });
  const err = h('p', { class: 'ui-error', role: 'alert', hidden: true });
  const parents = S.menu.filter((m) => m.page && byId(m.page)).map((m) => [String(m.page), `Under "${byId(m.page).label}"`]);
  const cards = h('div', { class: 'tiles starts' }, PAGE_STARTS.map(([label, ic], i) => h('button', { type: 'button', class: `tile${i ? '' : ' is-on'}`, on: { click: (e) => { start = i; [...cards.children].forEach((c) => c.classList.toggle('is-on', c === e.currentTarget)); } } }, icon(ic, 24), h('span', null, label))));
  const make = async () => {
    const title = name.value.trim();
    if (!title) { err.textContent = 'Give the page a name.'; err.hidden = false; return name.focus(); }
    go.disabled = true;
    try {
      await save();
      const { id } = await api('/pages', { title, doc: { sections: PAGE_STARTS[start][2](title) }, inMenu: where !== 'none', parent: /^\d+$/.test(where) ? Number(where) : null });
      location.href = `/admin/site/edit/${id}`;
    } catch (e) { go.disabled = false; err.textContent = e.message; err.hidden = false; }
  };
  const go = btn('Make the page', make, 'primary');
  const d = dialog({
    title: 'New page',
    body: h('form', { on: { submit: (e) => { e.preventDefault(); make(); } } },
      field('Name', name), err,
      h('div', { class: 'ui-field' }, h('span', { class: 'ui-label' }, 'Start with'), cards),
      field('Where it goes', pickOne([['menu', 'In the menu'], ...parents, ['none', 'Not in the menu']], where, (v) => { where = v; }), 'Visitors see the page, and its menu link, once you publish it.')),
    actions: [btn('Cancel', () => d.close()), go],
  });
  name.focus();
}

export function pageSettings(p) {
  const isPage = p.kind === 'page';
  const title = textInput(p.title, null, { maxlength: '100' });
  const label = textInput(p.menu_label || '', null, { maxlength: '60', placeholder: p.title });
  const slug = textInput(p.slug, null, { maxlength: '60', disabled: !isPage });
  const about = h('textarea', { rows: '3', maxlength: '300', placeholder: 'Taken from the page if left empty' }, p.description || '');
  const err = h('p', { class: 'ui-error', role: 'alert', hidden: true });
  const done = async () => {
    try {
      const r = await api(`/page/${p.id}/settings`, { title: title.value, menu_label: label.value, slug: isPage ? slug.value : undefined, description: about.value });
      if (p.id === S.page.id) { Object.assign(S.page, { title: r.page.title, slug: r.page.slug, url: r.page.url, label: r.page.label, menu_label: r.page.menu_label, description: r.page.description }); document.querySelector('#ed-title').textContent = r.page.title; }
      take(r); d.close(); toast('Saved.');
    } catch (e) { err.textContent = e.message; err.hidden = false; }
  };
  const d = dialog({
    title: 'Page settings',
    body: h('form', { on: { submit: (e) => { e.preventDefault(); done(); } } },
      field('Name', title, 'Shown on the browser tab. The big heading on the page itself is ordinary text you can change there.'),
      p.kind !== 'footer' && field('Name in the menu', label, 'Only if you want a shorter one there.'),
      p.kind !== 'footer' && p.kind !== 'home' && field('Web address', h('span', { class: 'ui-prefix' }, h('span', null, location.host + '/'), slug), isPage ? 'Links to the old address keep working if you change it.' : 'This address cannot be changed.'),
      p.kind !== 'footer' && field('Description for Google and WhatsApp', about), err, h('button', { type: 'submit', hidden: true })),
    actions: [btn('Cancel', () => d.close()), btn('Save', done, 'primary')],
  });
}
on('status', () => { if (host?.isConnected && !host.contains(document.activeElement)) { const el = host.querySelector('.is-here .pg-name'); if (el) { el.querySelector('.pg-tag')?.remove(); const s = status(byId(S.page.id)); if (s) el.append(s); } } });
export { toggle, FIXED };
