// The website's pages: storing, cleaning, publishing and undoing them, the menu, and the photo library.
//
// Each page has a published copy (what visitors see) and, while the farm is changing it, a draft.
// The page itself is JSON made of sections and blocks: see public/js/blocks.js for its shape.
import { one, all, run, tx, nowSql, setupSchema, usingPostgres } from './dbclient.js';
import { cleanHtml, safeHref, safeImageUrl, slugify } from './site.js';
import { getSettings, setSetting } from './db.js';
import { firstPages } from './content/pages.js';
import { addOldSitePhotos } from './old-site-photos.js';
import { addFoodNotes } from './food-notes.js';
import { addSeedPackets } from './seed-packets.js';
import { addVisitNotes } from './visit-notes.js';
import { fixTexts } from './text-fixes.js';
import { addReviewBlocks } from './reviews.js';
import { POSTGRES_QUESTIONS, POSTGRES_REVIEWS } from './schema.js';
import { TYPES, SECTION, ROW_VA, newId, makeBlock, makeCol, makeRow, makeSection, eachBlock, spotsOf } from '../public/js/blocks.js';

export class PageError extends Error {
  constructor(message, status = 400, extra = {}) { super(message); this.status = status; this.extra = extra; }
}

// ---------- cleaning a page before it is stored ----------
const ID = /^[A-Za-z][\w-]{0,39}$/;
const MAX = { sections: 80, rows: 40, cols: 4, blocks: 60, items: 120, html: 60_000, total: 900_000 };
const list = (v, max) => (Array.isArray(v) ? v.slice(0, max) : []);
const isObj = (o) => !!o && typeof o === 'object' && !Array.isArray(o);

function cleanField(kind, v) {
  if (Array.isArray(kind)) return kind.includes(v) ? v : kind[0];
  if (typeof kind === 'object') { const n = Math.round(Number(v)); return v === '' || v == null || !Number.isFinite(n) ? kind.def : Math.min(kind.max, Math.max(kind.min, n)); }
  switch (kind) {
    case 'html': return cleanHtml(String(v ?? '').slice(0, MAX.html));
    case 'img': return safeImageUrl(v) || '';
    case 'href': return safeHref(v) || '';
    case 'bool': return !!v;
    case 'ids': return list(v, 24).map(Number).filter(Number.isInteger);
    default: return String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, 500);
  }
}
const cleanFields = (fields, from) => Object.fromEntries(Object.entries(fields).map(([k, kind]) => [k, cleanField(kind, from[k])]));

/** Keeps only what a page may contain. Anything unknown is dropped; ids stay unique on the page. */
export function cleanDoc(doc, kind = 'page') {
  const seen = new Set();
  const id = (v, prefix) => { let x = ID.test(String(v || '')) && !seen.has(v) ? v : newId(prefix); while (seen.has(x)) x = newId(prefix); seen.add(x); return x; };
  const allowed = (b) => isObj(b) && Object.hasOwn(TYPES, b.type) && (!TYPES[b.type].only || TYPES[b.type].only === kind);
  const single = new Set();

  const sections = list(doc?.sections, MAX.sections).filter(isObj).map((s) => ({
    id: id(s.id, 's'), ...cleanFields(SECTION, s),
    rows: list(s.rows, MAX.rows).filter(isObj).map((r) => {
      const cols = list(r.cols, MAX.cols).filter(isObj).map((c) => ({
        id: id(c.id, 'c'), w: Math.min(12, Math.max(1, Number(c.w) || 12)),
        blocks: list(c.blocks, MAX.blocks).filter(allowed).filter((b) => {
          if (!TYPES[b.type].only || TYPES[b.type].free) return true;
          return !single.has(b.type) && single.add(b.type); // the shop and the journal list show once
        }).map((b) => {
          const t = TYPES[b.type];
          const out = { id: id(b.id, 'b'), type: b.type, ...cleanFields(t.fields, b) };
          if (ID.test(String(b.sync || ''))) out.sync = b.sync;
          if (t.item) {
            out.items = list(b.items, MAX.items).filter(isObj).map((i) => {
              const it = { id: id(i.id, 'i'), ...cleanFields(t.item, i) };
              if ('anchor' in it) it.anchor = it.anchor ? id(slugify(it.anchor), 'a') : '';
              return it;
            });
          }
          return out;
        }),
      }));
      return { id: id(r.id, 'r'), va: ROW_VA.includes(r.va) ? r.va : 'top', cols: cols.length ? cols : [makeCol()] };
    }),
  }));
  for (const s of sections) if (!s.rows.length) s.rows.push(makeRow([makeCol()]));

  // The shop page always keeps its shop, and the journal its entries.
  for (const [type, t] of Object.entries(TYPES)) {
    if (t.only === kind && !t.free && !single.has(type)) sections.push(makeSection([makeRow([makeCol([makeBlock(type)])])], { pad: 's' }));
  }
  const out = { v: 1, sections };
  if (JSON.stringify(out).length > MAX.total) throw new PageError('This page has become too long to save. Please split it into two pages.', 413);
  return out;
}

// ---------- first run ----------
let ready;
/** Makes sure the page tables exist and hold the first pages. Runs once per server start. */
export const ensurePages = () => (ready ||= prepare().catch((e) => { ready = null; throw e; }));

async function prepare() {
  if (usingPostgres) {
    const { t, q, r } = await one("SELECT to_regclass('public.pages') AS t, to_regclass('public.questions') AS q, to_regclass('public.reviews') AS r");
    if (!t || !q || !r) {
      await tx(async () => {
        await run('SELECT pg_advisory_xact_lock(727001)');
        if (!t) await setupSchema();
        else for (const sql of [...POSTGRES_QUESTIONS, ...POSTGRES_REVIEWS]) await run(sql);
      });
    }
  }
  await makeFirstPages();
  await addOldSitePhotos(cleanDoc);
  await addFoodNotes();
  await addSeedPackets();
  await addVisitNotes(cleanDoc);
  await fixTexts(cleanDoc);
  await addReviewBlocks(cleanDoc);
}

async function makeFirstPages() {
  if (Number((await one('SELECT COUNT(*) AS n FROM pages')).n)) return;
  await tx(async () => {
    if (usingPostgres) await run('SELECT pg_advisory_xact_lock(727001)'); // two servers starting at once
    if (Number((await one('SELECT COUNT(*) AS n FROM pages')).n)) return;
    const saved = Object.fromEntries((await all('SELECT key, value FROM site_blocks')).map((r) => [r.key, r.value]));
    const original = firstPages((k, html) => html, (k, url) => url);
    const current = firstPages((k, html) => saved[`t:${k}`] ?? html, (k, url) => saved[`i:${k}`] ?? url);
    const menu = [];
    for (const [i, p] of current.entries()) {
      const doc = JSON.stringify(cleanDoc(p.doc, p.kind));
      const { id } = await one(
        `INSERT INTO pages (slug, title, menu_label, kind, published, published_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
        p.slug, p.title, p.menu_label || null, p.kind, doc, nowSql(), nowSql(), nowSql());
      await addVersion(id, JSON.stringify(cleanDoc(original[i].doc, p.kind)), 'The original page');
      if (Object.keys(saved).length) await addVersion(id, doc, 'With your earlier changes');
      if (p.menu) menu.push({ page: id, kids: [] });
    }
    await setSetting('site_menu', JSON.stringify(menu));
  });
}

// ---------- reading ----------
const LIST_COLS = `id, slug, title, menu_label, description, kind, rev, published_at, deleted_at, updated_at,
  CASE WHEN published IS NULL THEN 0 ELSE 1 END AS live, CASE WHEN draft IS NULL THEN 0 ELSE 1 END AS has_draft`;
const parseDoc = (s) => { try { return s ? JSON.parse(s) : null; } catch { return null; } };
const shape = (p) => p && { ...p, live: !!p.live, has_draft: !!p.has_draft, draft: parseDoc(p.draft), published: parseDoc(p.published) };

export async function getPage(id) {
  await ensurePages();
  return shape(await one(`SELECT ${LIST_COLS}, draft, published FROM pages WHERE id = ?`, Number(id)));
}
export async function getPageBySlug(slug) {
  await ensurePages();
  return shape(await one(`SELECT ${LIST_COLS}, draft, published FROM pages WHERE slug = ? AND deleted_at IS NULL`, String(slug)));
}
export async function getPageByKind(kind) {
  await ensurePages();
  return shape(await one(`SELECT ${LIST_COLS}, draft, published FROM pages WHERE kind = ? AND deleted_at IS NULL`, kind));
}
export async function redirectFor(slug) {
  const r = await one('SELECT p.slug FROM page_redirects r JOIN pages p ON p.id = r.page_id WHERE r.slug = ? AND p.deleted_at IS NULL AND p.published IS NOT NULL', String(slug));
  return r?.slug || null;
}
export async function listPages({ deleted = false } = {}) {
  await ensurePages();
  return (await all(`SELECT ${LIST_COLS} FROM pages WHERE deleted_at IS ${deleted ? 'NOT' : ''} NULL ORDER BY id`)).map((p) => ({ ...p, live: !!p.live, has_draft: !!p.has_draft }));
}

export const pageUrl = (p) => (p.kind === 'home' ? '/' : '/' + p.slug);
export const labelOf = (p) => p.menu_label || p.title;

/** What every public page needs around it: the menu, the policy links and the footer. */
export async function siteFrame(settings, { draftFooter = false } = {}) {
  await ensurePages();
  const rows = await all(`SELECT id, slug, title, menu_label, kind, CASE WHEN published IS NULL THEN 0 ELSE 1 END AS live,
    CASE WHEN kind = 'footer' THEN COALESCE(${draftFooter ? 'draft, ' : ''}published, draft) ELSE NULL END AS doc FROM pages WHERE deleted_at IS NULL ORDER BY id`);
  const live = rows.filter((p) => p.live && p.kind !== 'footer');
  return {
    menu: menuLinks(parseMenu(settings.site_menu), live),
    policies: [...live.filter((p) => p.kind === 'policy'), ...live.filter((p) => p.slug === 'contact').map((p) => ({ ...p, title: 'Contact us', menu_label: null }))]
      .map((p) => ({ label: p.title, href: pageUrl(p) })),
    footer: parseDoc(rows.find((p) => p.kind === 'footer')?.doc),
  };
}

// ---------- menu ----------
// Stored in settings as [{ page: id, kids: [...] } | { label, href, kids: [...] }], one level of kids.
export function parseMenu(s) { try { const m = JSON.parse(s || '[]'); return Array.isArray(m) ? m : []; } catch { return []; } }

function menuLinks(menu, pages) {
  const byId = new Map(pages.map((p) => [p.id, p]));
  const link = (m) => {
    const p = m.page && byId.get(m.page);
    const kids = (m.kids || []).map(link).filter(Boolean);
    if (m.page && !p) return kids.length ? { label: null, href: null, kids } : null;
    return p ? { id: p.id, label: labelOf(p), href: pageUrl(p), kids } : { label: m.label, href: m.href, kids };
  };
  // When a page that has others under it is hidden, those move up instead of disappearing.
  return menu.map(link).filter(Boolean).flatMap((m) => (m.label ? [m] : m.kids));
}

export async function saveMenu(menu) {
  const ids = new Set((await listPages()).filter((p) => !['footer'].includes(p.kind)).map((p) => p.id));
  const seen = new Set();
  const clean = (m, depth) => {
    if (!isObj(m)) return null;
    const kids = depth ? [] : list(m.kids, 30).map((k) => clean(k, 1)).filter(Boolean);
    if (m.page) { const id = Number(m.page); if (!ids.has(id) || seen.has(id)) return null; seen.add(id); return { page: id, kids }; }
    const label = String(m.label || '').trim().slice(0, 60);
    const href = safeHref(m.href);
    return label && href ? { label, href, kids } : null;
  };
  const out = list(menu, 40).map((m) => clean(m, 0)).filter(Boolean);
  await setSetting('site_menu', JSON.stringify(out));
  return out;
}
const withoutPage = (menu, id) => menu.flatMap((m) => {
  const kids = (m.kids || []).filter((k) => k.page !== id);
  return m.page === id ? kids.map((k) => ({ ...k, kids: [] })) : [{ ...m, kids }];
});

// ---------- web addresses ----------
const RESERVED = new Set(['home', 'footer', 'shop', 'journal', 'cart', 'checkout', 'pay', 'order', 'orders', 'account', 'admin', 'webhooks',
  'photos', 'uploads', 'images', 'js', 'css', 'api', 'index', 'login', 'logout', 'ask', 'review', 'robots', 'sitemap', 'favicon', 'shipping', 'refunds', 'privacy', 'terms']);

async function slugProblem(slug, exceptId = 0) {
  if (RESERVED.has(slug)) return 'That address is used by another part of the site.';
  const row = await one('SELECT id, deleted_at FROM pages WHERE slug = ? AND id <> ?', slug, exceptId);
  return row ? (row.deleted_at ? 'A deleted page still has that address.' : 'Another page already has that address.') : null;
}
async function freeSlug(title) {
  let base = slugify(title);
  if (base === 'entry') base = 'page';
  for (let i = 1; ; i++) {
    const slug = i === 1 ? base : `${base}-${i}`;
    if (!(await slugProblem(slug))) return slug;
  }
}

// ---------- changing pages ----------
async function addVersion(pageId, docJson, note = null, author = null) {
  await run('INSERT INTO page_versions (page_id, doc, note, author, created_at) VALUES (?, ?, ?, ?, ?)', pageId, docJson, note, author, nowSql());
}

const need = async (id) => {
  const p = await getPage(id);
  if (!p || p.deleted_at) throw new PageError('That page no longer exists.', 404);
  return p;
};
const staleError = (p) => new PageError('This page was changed somewhere else since you opened it (another tab, or another person).', 409, { conflict: true, rev: p.rev });

export async function createPage({ title, doc, description = '', parent = null, inMenu = true }) {
  title = String(title || '').trim().slice(0, 100);
  if (!title) throw new PageError('Give the page a name.');
  await ensurePages();
  const cleaned = JSON.stringify(cleanDoc(doc || { sections: [] }));
  const id = await tx(async () => {
    const slug = await freeSlug(title);
    const row = await one('INSERT INTO pages (slug, title, description, kind, draft, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id',
      slug, title, description, 'page', cleaned, nowSql(), nowSql());
    await run('DELETE FROM page_redirects WHERE slug = ?', slug);
    return row.id;
  });
  if (inMenu) {
    const menu = parseMenu((await getSettings()).site_menu);
    const under = parent && menu.find((m) => m.page === Number(parent));
    if (under) (under.kids ||= []).push({ page: id }); else menu.push({ page: id, kids: [] });
    await saveMenu(menu);
  }
  return getPage(id);
}

/** Keeps the work in progress. rev guards against two people overwriting each other. */
export async function saveDraft(id, doc, rev) {
  const p = await need(id);
  const json = JSON.stringify(cleanDoc(doc, p.kind));
  const same = p.published && json === JSON.stringify(p.published); // undone back to what is live
  const done = await run('UPDATE pages SET draft = ?, rev = rev + 1, updated_at = ? WHERE id = ? AND rev = ?', same ? null : json, nowSql(), p.id, Number(rev));
  if (!done.changes) throw staleError(p);
  return { rev: Number(rev) + 1, has_draft: !same };
}

export async function publishPage(id, doc, rev, author) {
  const p = await need(id);
  const json = JSON.stringify(cleanDoc(doc, p.kind));
  return tx(async () => {
    const done = await run('UPDATE pages SET published = ?, draft = NULL, rev = rev + 1, published_at = ?, updated_at = ? WHERE id = ? AND rev = ?', json, nowSql(), nowSql(), p.id, Number(rev));
    if (!done.changes) throw staleError(p);
    await addVersion(p.id, json, null, author);
    // Keep the first version (the original) and the latest 40.
    const old = await all('SELECT id FROM page_versions WHERE page_id = ? ORDER BY id DESC', p.id);
    for (const v of old.slice(40, -1)) await run('DELETE FROM page_versions WHERE id = ?', v.id);
    const alsoChanged = await copyLinkedBlocks(p.id, JSON.parse(json));
    return { rev: Number(rev) + 1, alsoChanged };
  });
}

/** Blocks kept in step (the same `sync` name) are copied to the other pages that have them. */
async function copyLinkedBlocks(fromId, doc) {
  const linked = new Map();
  for (const { blk } of eachBlock(doc)) if (blk.sync) linked.set(blk.sync, blk);
  if (!linked.size) return [];
  const changed = [];
  for (const row of await all('SELECT id, title, kind, draft, published FROM pages WHERE id <> ? AND deleted_at IS NULL', fromId)) {
    const next = {};
    for (const which of ['draft', 'published']) {
      const d = parseDoc(row[which]);
      if (!d) continue;
      let hit = false;
      for (const { blk } of eachBlock(d)) {
        const src = blk.sync && linked.get(blk.sync);
        if (!src || src.type !== blk.type) continue;
        const copy = { ...structuredClone(src), id: blk.id };
        if (copy.items) copy.items = copy.items.map((i) => ({ ...i, id: newId('i') }));
        const plain = (b) => JSON.stringify({ ...b, id: 0, items: b.items?.map((i) => ({ ...i, id: 0 })) });
        if (plain(copy) === plain(blk)) continue;
        for (const k of Object.keys(blk)) delete blk[k];
        Object.assign(blk, copy);
        hit = true;
      }
      if (hit) next[which] = JSON.stringify(cleanDoc(d, row.kind));
    }
    if (!Object.keys(next).length) continue;
    await run('UPDATE pages SET draft = ?, published = ?, rev = rev + 1, updated_at = ? WHERE id = ?', next.draft ?? row.draft, next.published ?? row.published, nowSql(), row.id);
    if (next.published) await addVersion(row.id, next.published, 'Kept in step with another page');
    changed.push(row.title);
  }
  return changed;
}

/** Other pages holding a copy of each linked block, for the note in the editor. */
export async function linkedPages(exceptId) {
  const out = {};
  for (const row of await all('SELECT id, title, draft, published FROM pages WHERE id <> ? AND deleted_at IS NULL', exceptId)) {
    for (const { blk } of eachBlock(parseDoc(row.draft) || parseDoc(row.published))) if (blk.sync) (out[blk.sync] ||= new Set()).add(row.title);
  }
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, [...v]]));
}

export async function discardDraft(id) {
  const p = await need(id);
  if (!p.published) throw new PageError('This page has not been published yet, so there is nothing to go back to.');
  await run('UPDATE pages SET draft = NULL, rev = rev + 1, updated_at = ? WHERE id = ?', nowSql(), p.id);
  return getPage(id);
}

const FIXED = ['home', 'shop', 'journal', 'policy', 'footer'];

export async function pageSettings(id, { title, menu_label, slug, description }) {
  const p = await need(id);
  title = String(title ?? p.title).trim().slice(0, 100);
  if (!title) throw new PageError('Give the page a name.');
  let newSlug = p.slug;
  if (slug !== undefined && !FIXED.includes(p.kind)) {
    const typed = String(slug).trim().replace(/^\/+/, '');
    newSlug = typed ? slugify(typed) : p.slug;
    if (newSlug !== p.slug) {
      const problem = await slugProblem(newSlug, p.id);
      if (problem) throw new PageError(problem);
    }
  }
  await tx(async () => {
    await run('UPDATE pages SET title = ?, menu_label = ?, slug = ?, description = ?, updated_at = ? WHERE id = ?',
      title, String(menu_label || '').trim().slice(0, 60) || null, newSlug, String(description || '').trim().slice(0, 300) || null, nowSql(), p.id);
    if (newSlug !== p.slug) { // old links keep working
      await run('DELETE FROM page_redirects WHERE slug = ?', newSlug);
      await run('INSERT INTO page_redirects (slug, page_id) VALUES (?, ?) ON CONFLICT (slug) DO UPDATE SET page_id = excluded.page_id', p.slug, p.id);
    }
  });
  return getPage(id);
}

export async function duplicatePage(id) {
  const p = await need(id);
  if (p.kind === 'footer') throw new PageError('The footer cannot be copied.');
  const doc = structuredClone(p.draft || p.published);
  for (const { blk } of eachBlock(doc)) delete blk.sync;
  return createPage({ title: `${p.title} (copy)`, doc, inMenu: false });
}

/** Take a page off the site but keep it as a draft. */
export async function unpublishPage(id) {
  const p = await need(id);
  if (FIXED.includes(p.kind)) throw new PageError('The site needs this page, so it cannot be hidden.');
  await run('UPDATE pages SET draft = COALESCE(draft, published), published = NULL, rev = rev + 1, updated_at = ? WHERE id = ?', nowSql(), p.id);
  return getPage(id);
}

export async function deletePage(id) {
  const p = await need(id);
  if (FIXED.includes(p.kind)) throw new PageError(p.kind === 'policy' ? 'The shop needs its policy pages to take payments, so this page cannot be deleted.' : 'The site needs this page, so it cannot be deleted.');
  await run('UPDATE pages SET deleted_at = ?, updated_at = ? WHERE id = ?', nowSql(), nowSql(), p.id);
  await saveMenu(withoutPage(parseMenu((await getSettings()).site_menu), p.id));
  return p;
}
export async function restorePage(id) {
  const p = await getPage(id);
  if (!p?.deleted_at) throw new PageError('That page is not in the bin.', 404);
  await run('UPDATE pages SET deleted_at = NULL, updated_at = ? WHERE id = ?', nowSql(), p.id);
  return getPage(id);
}

// ---------- earlier versions ----------
export async function listVersions(pageId) {
  return all('SELECT id, note, author, created_at FROM page_versions WHERE page_id = ? ORDER BY id DESC', Number(pageId));
}
export async function getVersion(pageId, versionId) {
  const v = await one('SELECT * FROM page_versions WHERE id = ? AND page_id = ?', Number(versionId), Number(pageId));
  return v && { ...v, doc: parseDoc(v.doc) };
}

// ---------- links to choose from ----------
export async function linkTargets() {
  const rows = await all('SELECT id, slug, title, menu_label, kind, draft, published FROM pages WHERE deleted_at IS NULL ORDER BY id');
  return rows.filter((p) => p.kind !== 'footer').map((p) => ({
    id: p.id, title: p.title, href: pageUrl(p), live: !!p.published, spots: spotsOf(parseDoc(p.draft) || parseDoc(p.published)),
  }));
}

// ---------- photo library ----------
export const addMedia = (url, name) =>
  run('INSERT INTO media (url, name, created_at) VALUES (?, ?, ?) ON CONFLICT (url) DO NOTHING', url, String(name || '').slice(0, 120), nowSql());

/** Photos already on the site, newest first: uploads, then product photos, then those that came with the site. */
export async function listMedia() {
  const uploads = await all('SELECT id, url, name FROM media ORDER BY id DESC LIMIT 400');
  const products = await all("SELECT image AS url, name FROM products WHERE image IS NOT NULL AND image <> '' ORDER BY id");
  const covers = await all("SELECT cover AS url, title AS name FROM posts WHERE cover IS NOT NULL AND cover <> '' ORDER BY id DESC");
  const seen = new Set();
  return [...uploads, ...products, ...covers, ...SITE_PHOTOS].filter((m) => safeImageUrl(m.url) && !seen.has(m.url) && seen.add(m.url));
}

/** Where a photo is used, so a photo in use is never deleted by mistake. */
export async function mediaUse(url) {
  const like = `%${url}%`;
  const used = [];
  for (const p of await all('SELECT title FROM pages WHERE deleted_at IS NULL AND (draft LIKE ? OR published LIKE ?)', like, like)) used.push(p.title);
  for (const p of await all('SELECT name FROM products WHERE image = ?', url)) used.push(p.name);
  for (const p of await all('SELECT title FROM posts WHERE cover = ? OR body_html LIKE ?', url, like)) used.push(p.title);
  if ((await getSettings()).site_logo === url) used.push('the logo');
  return used;
}
export const getMedia = (id) => one('SELECT * FROM media WHERE id = ?', Number(id));
export const forgetMedia = (id) => run('DELETE FROM media WHERE id = ?', Number(id));

const SITE_PHOTOS = [
  ['animals/hanu', 'Hanu'], ['animals/bittu', 'Bittu'], ['animals/pamu', 'Pamu'],
  ['family/vitthal', 'Vitthal'], ['family/pallavi', 'Pallavi'], ['family/saee', 'Saee'], ['family/swasti', 'Swasti'],
  ['journal/sky', 'Sunset sky'], ['journal/ninho-early', 'Ninho'], ['journal/stone-wall', 'Stone wall'], ['journal/hanu', 'Hanu'],
  ['journal/flower', 'Flower'], ['journal/rain-drops', 'Rain drops'], ['journal/kena', 'Kena leaves'], ['journal/pathari', 'Pathari leaves'],
].map(([f, name]) => ({ url: `/images/${f}.jpg`, name }));

// ---------- look of the site ----------
export const COLOURS = {
  leaf: { name: 'Leaf green', leaf: '#3d5a35', dark: '#2e4528', tint: '#e7eddf' },
  earth: { name: 'Red earth', leaf: '#8f4327', dark: '#6f321b', tint: '#f5e6dd' },
  indigo: { name: 'Indigo', leaf: '#36517a', dark: '#273d5e', tint: '#e4eaf3' },
  haldi: { name: 'Haldi', leaf: '#85600f', dark: '#664908', tint: '#f7ecd0' },
  jamun: { name: 'Jamun', leaf: '#6b3a5b', dark: '#502943', tint: '#f1e5ed' },
};
export const FONTS = {
  book: { name: 'Book', css: '' },
  plain: { name: 'Plain', css: 'var(--sans)' },
  slab: { name: 'Sturdy', css: 'Rockwell, "Roboto Slab", "Noto Serif", Georgia, serif' },
};
export const lookOf = (s) => ({
  name: s.site_name || 'Sākav', sub: s.site_sub ?? 'Natural Farm', logo: safeImageUrl(s.site_logo) || '',
  colour: Object.hasOwn(COLOURS, s.site_colour || '') ? s.site_colour : 'leaf', font: Object.hasOwn(FONTS, s.site_font || '') ? s.site_font : 'book',
});
export function lookCss(look) {
  const c = COLOURS[look.colour];
  const f = FONTS[look.font];
  const rules = [];
  if (look.colour !== 'leaf') rules.push(`--leaf:${c.leaf}`, `--leaf-dark:${c.dark}`, `--leaf-tint:${c.tint}`);
  if (f.css) rules.push(`--serif:${f.css}`);
  return rules.length ? `:root{${rules.join(';')}}` : '';
}
export async function saveLook(v) {
  const look = lookOf({ site_name: String(v.name || '').trim().slice(0, 40), site_sub: String(v.sub ?? '').trim().slice(0, 40), site_logo: v.logo, site_colour: v.colour, site_font: v.font });
  await tx(async () => {
    for (const [k, val] of Object.entries({ site_name: look.name, site_sub: look.sub, site_logo: look.logo, site_colour: look.colour, site_font: look.font })) await setSetting(k, val);
  });
  return look;
}
