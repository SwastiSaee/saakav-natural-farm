// Shows the website's own pages (home, about, any page the farm adds) to visitors.
// Admins can also look at a draft (?preview) or an earlier version (?version=ID).
import { Router } from 'express';
import { listShopProducts, CATEGORIES, categoryKeys, inGroups } from '../db.js';
import { listPosts } from '../site.js';
import { expireStaleOrders } from '../orders.js';
import { listReviews } from '../reviews.js';
import { fitInOneParcel } from '../delivery.js';
import { getPageBySlug, getPageByKind, getVersion, redirectFor, siteFrame, lookOf, lookCss, pageUrl } from '../pages.js';
import { productPath, categoryPath, categoryDescription, firstPhoto, homeData, sitemap } from '../search.js';
import { SITE } from '../util.js';
import { renderDoc, hasType, textOf, eachBlock } from '../../public/js/blocks.js';

/** The menu, footer, logo and colours around every public page. */
export async function loadFrame(req, res) {
  const draftFooter = res.locals.isAdmin && req.query.footer === 'draft';
  const { menu, policies, footer } = await siteFrame(req.settings, { draftFooter });
  Object.assign(res.locals, { menu, policies, footerHtml: footer ? renderDoc(footer, { email: req.settings.contact_email, menu }) : '' });
}
export const lookLocals = (settings) => { const look = lookOf(settings); return { look, lookCss: lookCss(look) }; };

const renderView = (res, view, locals) => new Promise((ok, no) => res.app.render(view, { ...res.app.locals, ...res.locals, ...locals }, (err, html) => (err ? no(err) : ok(html))));

const forCards = (p) => ({ id: p.id, name: p.name, unit: p.unit, price: p.price_paise, stock: p.stock, enquire: !!p.enquire_only, category: p.category, image: p.image || '', url: productPath(p) });

/** What the blocks on a page need to draw themselves: products, journal entries, the shop. */
export async function blockContext(req, res, doc, { edit = false } = {}) {
  const ctx = { email: req.settings.contact_email, menu: res.locals.menu || [] };
  if (edit || hasType(doc, 'products', 'shop')) await expireStaleOrders();
  if (edit || hasType(doc, 'products')) ctx.products = (await listShopProducts()).map(forCards);
  if (edit || hasType(doc, 'journal', 'entries')) ctx.posts = await listPosts();
  if (edit || hasType(doc, 'reviews')) ctx.reviews = await listReviews({ shown: true });
  if (hasType(doc, 'shop')) {
    const cat = categoryKeys.includes(req.query.c) ? req.query.c : null;
    const all = await listShopProducts();
    const present = CATEGORIES.filter((c) => all.some((p) => p.category === c.key));
    const groups = (cat ? CATEGORIES.filter((c) => c.key === cat) : present)
      .map((c) => ({ ...c, products: all.filter((p) => p.category === c.key) }))
      .filter((g) => g.products.length)
      .map((g) => ({ ...g, parts: inGroups(g, g.products), fit: g.parcelLine ? fitInOneParcel(g.products, req.settings) : 0 }));
    ctx.section = cat && groups[0];
    ctx.slots = { shop: await renderView(res, 'partials/shop-list', { groups, present, cat, here: edit ? '/shop' : req.originalUrl }) };
  }
  return ctx;
}

const firstWords = (doc) => {
  for (const { blk } of eachBlock(doc)) {
    const m = blk.type === 'text' && String(blk.html).match(/<p[^>]*>([\s\S]*?)<\/p>/);
    if (m && textOf(m[1]).length > 40) { const t = textOf(m[1]); return t.length > 180 ? t.slice(0, 177).replace(/\s\S*$/, '') + '…' : t; }
  }
  return null;
};

export async function sendPage(req, res, next, page) {
  if (!page || page.kind === 'footer') return next();
  const { isAdmin } = res.locals;
  let doc = page.published;
  let note = null;
  if (isAdmin && req.query.version) {
    const v = await getVersion(page.id, req.query.version);
    if (v?.doc) { doc = v.doc; note = 'version'; }
  } else if (isAdmin && (req.query.preview !== undefined || !doc)) {
    doc = page.draft || page.published;
    note = page.published ? 'preview' : 'not-live';
  }
  if (!doc) return next();
  const ctx = await blockContext(req, res, doc);
  const home = page.kind === 'home';
  const section = ctx.section; // the shop, showing one section
  res.render('page', {
    title: home ? null : section ? section.title : page.title,
    tagline: home ? 'home-grown seeds, farm foods and handmade crochet' : null,
    description: section ? categoryDescription(section, section.products)
      : page.description || (home ? 'A family-run natural farm in Maharashtra, India. Seeds for home gardens, farm-made powders, flours and dried foods, and handmade crochet, delivered within India.' : firstWords(doc)),
    canonical: note ? null : section ? categoryPath(section) : pageUrl(page),
    photo: section?.products.find((p) => p.image)?.image || firstPhoto(doc),
    data: home ? homeData(req.settings.contact_email) : null,
    page, note,
    writeEntry: isAdmin && page.kind === 'journal',
    body: renderDoc(doc, ctx),
  });
}

const r = Router();
r.get('/robots.txt', (req, res) => res.type('text/plain').send(`User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`));
r.get('/sitemap.xml', async (req, res) => res.type('application/xml').send(await sitemap()));
r.get('/', async (req, res, next) => sendPage(req, res, next, await getPageByKind('home')));
r.get('/home', (req, res) => res.redirect(301, '/'));
r.get('/:slug', async (req, res, next) => {
  const { slug } = req.params;
  if (!/^[a-z0-9_-]{1,80}$/i.test(slug)) return next();
  const page = await getPageBySlug(slug.toLowerCase());
  if (page && (page.published || res.locals.isAdmin)) return sendPage(req, res, next, page);
  const to = await redirectFor(slug.toLowerCase());
  if (to) return res.redirect(302, '/' + to);
  next();
});
export default r;
