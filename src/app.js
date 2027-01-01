import express from 'express';
import ejs from 'ejs';
import cookieSession from 'cookie-session';
import { ROOT } from './root.js';
import { servePhoto } from './images.js';
import crypto from 'node:crypto';
import { getCustomer, getSettings, getAdminById, adminSessionKey } from './db.js';
import { paymentMode, isTestKey, practiceOnline } from './payments.js';
import { rupees, istDisplay, notesHtml, STATUS_LABELS, CUSTOMER_STATUS } from './util.js';
import { productPath, full, dataScript } from './search.js';
import shop from './routes/shop.js';
import account from './routes/account.js';
import admin from './routes/admin.js';
import webhooks from './routes/webhooks.js';
import pages, { loadFrame, lookLocals } from './routes/pages.js';

const app = express();
const isProd = process.env.NODE_ENV === 'production';

// Registered directly (not looked up by name) so bundlers like Netlify's include ejs.
app.engine('ejs', ejs.__express);
app.set('view engine', 'ejs');
app.set('views', ROOT + 'views');
app.set('trust proxy', 1);
app.disable('x-powered-by');

// Webhooks need the raw body for signature checks, so they go before body parsers.
app.use('/webhooks', webhooks);

app.use(express.static(ROOT + 'public', { maxAge: isProd ? '7d' : 0 }));
// Product photos kept in Netlify Blobs (see images.js).
app.get('/photos/:name', servePhoto);
app.use(express.urlencoded({ extended: false, limit: '100kb' }));
// Whole pages sent by the page editor are bigger than ordinary forms.
const jsonSmall = express.json({ limit: '50kb' });
const jsonLarge = express.json({ limit: '2mb' });
app.use((req, res, next) => (req.path.startsWith('/admin/site/') ? jsonLarge : jsonSmall)(req, res, next));

const secret = process.env.SESSION_SECRET;
if (!secret && isProd) throw new Error('SESSION_SECRET must be set in production');
app.use(cookieSession({
  name: 'snf',
  keys: [secret || crypto.randomBytes(32).toString('hex')],
  maxAge: 30 * 24 * 60 * 60 * 1000,
  sameSite: 'lax',
  httpOnly: true,
  secure: isProd,
}));

// Reject cross-site form posts (belt and braces on top of SameSite cookies).
app.use((req, res, next) => {
  if (req.method !== 'POST') return next();
  const origin = req.get('origin');
  if (origin && new URL(origin).host !== req.get('host')) return res.status(403).send('Cross-site request blocked');
  next();
});

app.use(async (req, res, next) => {
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('Referrer-Policy', 'same-origin');
  res.set('X-Frame-Options', 'DENY');

  const s = req.session;
  s.cart ||= {};
  res.locals.flash = s.flash || null;
  s.flash = null;
  req.flash = (type, text) => { s.flash = { type, text }; };

  req.customer = s.customerId ? await getCustomer(s.customerId) : null;
  const settings = await getSettings();
  req.settings = settings;
  if (s.customerId && !req.customer) s.customerId = null;
  if (s.adminId) {
    const a = await getAdminById(s.adminId);
    if (!a || s.adminKey !== adminSessionKey(a)) { s.adminId = null; s.adminKey = null; }
  }

  Object.assign(res.locals, {
    rupees, istDisplay, notesHtml, productPath, full, dataScript, STATUS_LABELS, CUSTOMER_STATUS,
    path: req.path,
    customer: req.customer,
    isAdmin: !!s.adminId,
    cartCount: Object.values(s.cart).reduce((a, b) => a + b, 0),
    paymentMode, isTestKey, practiceOnline,
    shopNotice: settings.shop_notice,
    contactEmail: settings.contact_email,
    fssaiNo: settings.fssai_no,
    title: null, description: null, googleCode: settings.google_code,
    // The page editor shows its preview in a frame; there the admin bar is left out.
    framed: req.get('sec-fetch-dest') === 'iframe',
    ...lookLocals(settings),
  });
  if (s.adminId && !req.path.startsWith('/admin')) res.set('X-Frame-Options', 'SAMEORIGIN');
  // The trial copy (pretend payments) should not turn up in search results.
  if (practiceOnline) res.set('X-Robots-Tag', 'noindex, nofollow');
  // Nor should baskets, orders, accounts and the farm's own pages.
  else if (/^\/(admin|account|cart|checkout|order|pay|ask|review)(\/|$)/.test(req.path)) res.set('X-Robots-Tag', 'noindex');
  next();
});

// The menu and footer, which admins edit too.
app.use(async (req, res, next) => {
  if (!req.path.startsWith('/admin')) await loadFrame(req, res);
  next();
});

app.use('/', shop);
app.use('/account', account);
app.use('/admin', admin);
app.use('/', pages); // last: any other address may be a page the farm has made

app.use((req, res) => res.status(404).render('error', { title: 'Page not found', message: 'We could not find that page.' }));
app.use((err, req, res, _next) => {
  console.error(err);
  if (res.headersSent) return res.end();
  const message = err.code === 'LIMIT_FILE_SIZE' ? 'That photo is too large (4 MB at most).'
    : err.type === 'entity.parse.failed' || err.type === 'entity.too.large' ? 'That could not be read. Please go back and try again.'
    : 'Something went wrong on our side. Please try again.';
  const status = err.status || err.statusCode || 500;
  if (req.path.startsWith('/admin/site/')) return res.status(status).json({ error: message });
  // An error can come before the page setup above has run, so fill in what the page header needs.
  const l = res.locals;
  Object.assign(l, {
    rupees, istDisplay, STATUS_LABELS, CUSTOMER_STATUS, paymentMode, isTestKey, practiceOnline,
    path: l.path ?? req.path, customer: l.customer ?? null, isAdmin: l.isAdmin ?? false, cartCount: l.cartCount ?? 0,
    shopNotice: l.shopNotice ?? '', contactEmail: l.contactEmail ?? 'saakavnaturalfarm@gmail.com', flash: l.flash ?? null,
    menu: l.menu ?? [], policies: l.policies ?? [], footerHtml: l.footerHtml ?? '', framed: l.framed ?? false, description: null,
    ...(l.look ? {} : lookLocals({})),
  });
  res.status(status).render('error', { title: 'Something went wrong', message });
});

export default app;
