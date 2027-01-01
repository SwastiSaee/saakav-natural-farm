// The page editor (public/js/editor/) and everything it asks the server for. Admins only:
// src/routes/admin.js mounts this after its sign-in check.
import { Router } from 'express';
import multer from 'multer';
import { saveImage, deleteImage } from '../images.js';
import { saveProducts } from '../product-edit.js';
import { CATEGORIES, getAdminById, getSettings } from '../db.js';
import { nowSql } from '../dbclient.js';
import { istDisplay } from '../util.js';
import {
  PageError, getPage, getPageByKind, listPages, createPage, saveDraft, publishPage, discardDraft, pageSettings, duplicatePage,
  unpublishPage, deletePage, restorePage, listVersions, getVersion, linkTargets, linkedPages, parseMenu, saveMenu, pageUrl, labelOf,
  addMedia, listMedia, getMedia, forgetMedia, mediaUse, lookOf, saveLook, COLOURS, FONTS,
} from '../pages.js';
import { loadFrame, blockContext, lookLocals } from './pages.js';
import { renderDoc, spotsOf } from '../../public/js/blocks.js';

const r = Router();

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 4 * 1024 * 1024, files: 1 }, // hosts like Netlify refuse requests over 6 MB
  fileFilter: (req, file, cb) => cb(null, ['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)),
});

/** A JSON answer; problems the person can fix come back as { error }. */
const api = (fn) => async (req, res) => {
  try { res.json({ ok: true, ...(await fn(req, res)) }); } catch (e) {
    if (!(e instanceof PageError)) throw e;
    res.status(e.status).json({ error: e.message, ...e.extra });
  }
};
const author = async (req) => (await getAdminById(req.session.adminId))?.username || null;

const summary = (p) => ({
  id: p.id, slug: p.slug, title: p.title, menu_label: p.menu_label, description: p.description, kind: p.kind,
  live: p.live, has_draft: p.has_draft, url: pageUrl(p), label: labelOf(p),
});
async function siteState() {
  return {
    pages: (await listPages()).map(summary),
    bin: (await listPages({ deleted: true })).map((p) => ({ id: p.id, title: p.title, when: istDisplay(p.deleted_at, false) })),
    menu: parseMenu((await getSettings()).site_menu),
  };
}

// ---------- pages list ----------
r.get('/', async (req, res) => {
  const pages = (await listPages()).map((p) => ({ ...summary(p), when: istDisplay(p.updated_at) }));
  const menu = parseMenu(req.settings.site_menu);
  const inMenu = new Set(menu.flatMap((m) => [m.page, ...(m.kids || []).map((k) => k.page)]));
  res.render('admin/pages', { title: 'Website', pages, inMenu, home: pages.find((p) => p.kind === 'home') });
});

// ---------- the editor ----------
r.get('/edit/:id', async (req, res) => {
  const page = await getPage(req.params.id);
  if (!page || page.deleted_at) { req.flash('error', 'That page no longer exists.'); return res.redirect('/admin/site'); }
  await loadFrame(req, res);
  const doc = page.draft || page.published;
  const ctx = await blockContext(req, res, doc, { edit: true });
  const boot = {
    page: { ...summary(page), rev: page.rev, published_at: page.published_at && istDisplay(page.published_at) },
    doc, ctx, ...(await siteState()), linked: await linkedPages(page.id),
    categories: CATEGORIES.map(({ key, label }) => ({ key, label })), look: lookOf(req.settings), colours: COLOURS, fonts: FONTS,
  };
  Object.assign(res.locals, lookLocals(req.settings), { layoutAdmin: false, path: pageUrl(page), cartCount: 0, customer: null });
  res.render('admin/editor', { title: page.title, page, boot: JSON.stringify(boot).replace(/</g, '\\u003c') });
});
r.get('/edit', async (req, res) => res.redirect(`/admin/site/edit/${(await getPageByKind('home')).id}`));

r.get('/state', api(siteState));
r.get('/links', api(async () => ({ pages: await linkTargets(), categories: CATEGORIES.map(({ key, label }) => ({ key, label })) })));

r.post('/page/:id/draft', api((req) => saveDraft(req.params.id, req.body?.doc, req.body?.rev)));
r.post('/page/:id/publish', api(async (req) => publishPage(req.params.id, req.body?.doc, req.body?.rev, await author(req))));
r.post('/page/:id/discard', api(async (req) => { const p = await discardDraft(req.params.id); return { doc: p.published, rev: p.rev }; }));
r.post('/page/:id/settings', api(async (req) => { const p = await pageSettings(req.params.id, req.body || {}); return { page: summary(p), ...(await siteState()) }; }));
r.post('/page/:id/copy', api(async (req) => ({ id: (await duplicatePage(req.params.id)).id })));
r.post('/page/:id/unpublish', api(async (req) => { const p = await unpublishPage(req.params.id); return { rev: p.rev, ...(await siteState()) }; }));
r.post('/page/:id/delete', api(async (req) => { await deletePage(req.params.id); return siteState(); }));
r.post('/page/:id/restore', api(async (req) => { await restorePage(req.params.id); return siteState(); }));
r.post('/pages', api(async (req) => {
  const b = req.body || {};
  const p = await createPage({ title: b.title, doc: b.doc, parent: b.parent, inMenu: b.inMenu !== false });
  return { id: p.id };
}));
r.post('/menu', api(async (req) => { await saveMenu(req.body?.menu); return siteState(); }));

r.get('/page/:id/versions', api(async (req) => ({
  versions: (await listVersions(req.params.id)).map((v) => ({ id: v.id, note: v.note, author: v.author, when: istDisplay(v.created_at) })),
})));
r.get('/page/:id/version/:vid', api(async (req) => {
  const v = await getVersion(req.params.id, req.params.vid);
  if (!v?.doc) throw new PageError('That version could not be found.', 404);
  return { doc: v.doc };
}));

r.post('/look', api(async (req) => ({ look: await saveLook(req.body || {}) })));

// ---------- many products at once ----------
r.post('/products', api((req) => saveProducts(req.body?.rows, req.settings)));

// ---------- photos ----------
r.get('/media', api(async () => ({ media: await listMedia() })));

// A photo for a page or a journal entry: stored like product photos, the address is sent back.
r.post('/photo', (req, res, next) => {
  upload.single('image')(req, res, async (err) => {
    try {
      if (err) return res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'That photo is too large (4 MB at most).' : 'That file could not be read.' });
      const url = req.file && (await saveImage(req.file));
      if (!url) return res.status(400).json({ error: 'Please choose a JPEG, PNG or WebP photo.' });
      const name = Buffer.from(req.file.originalname || '', 'latin1').toString('utf8').replace(/\.\w+$/, '');
      await addMedia(url, name);
      res.json({ ok: true, url });
    } catch (e) { next(e); }
  });
});

r.post('/media/:id/delete', api(async (req) => {
  const m = await getMedia(req.params.id);
  if (!m) throw new PageError('That photo is already gone.', 404);
  const used = await mediaUse(m.url);
  if (used.length) throw new PageError(`This photo is still used on: ${used.join(', ')}. Take it off there first.`);
  await deleteImage(m.url);
  await forgetMedia(m.id);
  return {};
}));

export default r;
