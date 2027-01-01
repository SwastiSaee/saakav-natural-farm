import { Router } from 'express';
import multer from 'multer';
import { saveImage } from '../images.js';
import { listPosts, getPost, createPost, updatePost, deletePost, validDate, cleanHtml } from '../site.js';
import site from './site-admin.js';
import {
  getAdminByUsername, adminSessionKey, listAllProducts, getProduct, createProduct, updateProduct, setStock,
  stockHistory, getSetting, getSettings, setSetting, CATEGORIES,
} from '../db.js';
import {
  findOrders, getOrder, setOrderStatus, cancelOrder, setAdminNote, salesByProduct,
  dashboardCounts, expireStaleOrders, SOLD_STATUSES,
} from '../orders.js';
import { tx } from '../dbclient.js';
import { checkPasswordOrDummy, tooManyAttempts, recordFailure, clearFailures, safeNext } from '../auth.js';
import {
  toPaise, trimmed, validPincode, validEmail, emailList, presetRange, istDayStartUtc, addDays, todayIst, istDisplay, csvEscape, STATUS_LABELS,
} from '../util.js';
import { paymentMode, isTestKey, webhookConfigured } from '../payments.js';
import { deliverySettings, productGrams, validRates, ZONES, SLABS } from '../delivery.js';
import { stateOf } from '../pincodes.js';
import { listQuestions, countOpenQuestions, setAnswered, deleteQuestion } from '../questions.js';
import { googleCode } from '../search.js';
import { mailReady, notifyTo, sendTest } from '../notify.js';

const r = Router();

// ---------- photos ----------
const upload = multer({
  storage: multer.memoryStorage(),
  // 4 MB: hosts like Netlify refuse requests over 6 MB, and uploads grow by a third on the way.
  limits: { fileSize: 4 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => cb(null, ['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)),
});

// ---------- login ----------
r.get('/login', async (req, res) => {
  if (req.session.adminId) return res.redirect('/admin');
  res.render('admin/login', { title: 'Farm admin', error: null, next: safeNext(req.query.next, '/admin'), layoutAdmin: true });
});

r.post('/login', async (req, res) => {
  const username = trimmed(req.body.username, 100);
  const key = `a:${req.ip}`;
  const next = safeNext(req.body.next, '/admin');
  const fail = (error) => res.status(401).render('admin/login', { title: 'Farm admin', error, next, layoutAdmin: true });
  if (tooManyAttempts(key)) return fail('Too many attempts. Please wait 15 minutes.');
  const a = await getAdminByUsername(username);
  if (!(await checkPasswordOrDummy(String(req.body.password || ''), a?.password_hash))) {
    recordFailure(key);
    return fail('Wrong username or password.');
  }
  clearFailures(key);
  req.session.adminId = a.id;
  req.session.adminKey = adminSessionKey(a);
  res.redirect(next);
});

r.post('/logout', async (req, res) => { req.session.adminId = null; req.session.adminKey = null; res.redirect('/admin/login'); });

// Everything below needs the admin to be signed in.
r.use(async (req, res, next) => {
  const fromEditor = req.path.startsWith('/site/') && (req.method === 'POST' || !req.accepts('html'));
  if (!req.session.adminId) {
    if (fromEditor) return res.status(401).json({ error: 'You have been signed out.', signedOut: true });
    return res.redirect('/admin/login?next=' + encodeURIComponent(req.originalUrl));
  }
  res.locals.layoutAdmin = true;
  res.locals.CATEGORIES = CATEGORIES;
  res.set('Cache-Control', 'no-store');
  if (!fromEditor) await expireStaleOrders();
  next();
});

// The website's pages and the page editor.
r.use('/site', site);

// ---------- dashboard ----------
r.get('/', async (req, res) => {
  const products = (await listAllProducts()).filter((p) => p.active && !p.enquire_only);
  const month = presetRange('this-month');
  const monthOrders = await findOrders({ fromUtc: istDayStartUtc(month.from), toUtc: istDayStartUtc(addDays(month.to, 1)) });
  res.render('admin/dashboard', {
    title: 'Overview',
    counts: await dashboardCounts(),
    openQuestions: await countOpenQuestions(),
    lowStock: products.filter((p) => p.stock <= 5).sort((a, b) => a.stock - b.stock),
    recent: (await findOrders({ status: 'all', limit: 8 })).filter((o) => o.status !== 'awaiting_payment' && o.status !== 'expired'),
    monthTotal: monthOrders.reduce((s, o) => s + o.total_paise, 0),
    monthCount: monthOrders.length,
    paymentMode, isTestKey, webhookConfigured,
  });
});

// ---------- products & stock ----------
r.get('/products', async (req, res) => {
  res.render('admin/products', { title: 'Products & stock', products: await listAllProducts() });
});

/** The form sends "seeds/greens": the section, and the group inside it when there is one. */
function readSection(value) {
  const [key, group] = String(value ?? '').split('/');
  const category = CATEGORIES.find((c) => c.key === key) || CATEGORIES[0];
  return { category: category.key, subgroup: category.groups?.some((g) => g.key === group) ? group : null };
}

function readProduct(body, settings) {
  const weight = trimmed(body.weight_g, 20);
  const p = {
    name: trimmed(body.name, 120),
    name_local: trimmed(body.name_local, 120),
    description: trimmed(body.description, 1000),
    details: trimmed(body.details, 4000).replace(/\r\n?/g, '\n'),
    unit: trimmed(body.unit, 40),
    price_paise: toPaise(body.price),
    stock: Math.floor(Number(body.stock)),
    active: !!body.active,
    sort: Math.floor(Number(body.sort)) || 0,
    ...readSection(body.category),
    enquire_only: !!body.enquire_only,
    weight_g: weight ? Number(weight) : null,
  };
  const errors = {};
  if (!p.name) errors.name = 'Name is needed';
  if (!p.unit) errors.unit = 'Say what one unit is, e.g. 50 g';
  if (p.enquire_only && (String(body.price ?? '').trim() === '')) p.price_paise = 0;
  else if (!Number.isFinite(p.price_paise) || p.price_paise <= 0) errors.price = 'Enter a price in rupees, or tick "Price on request"';
  if (weight && !(Number.isInteger(p.weight_g) && p.weight_g > 0 && p.weight_g <= 100000)) errors.weight_g = 'Enter the weight in grams as a whole number, e.g. 250';
  else if (deliverySettings(settings).byWeight && !p.enquire_only && !productGrams(p)) errors.weight_g = 'Enter the weight in grams: delivery is charged by weight';
  if (body.stock !== undefined && (!Number.isInteger(p.stock) || p.stock < 0)) errors.stock = 'Stock must be 0 or more';
  return { p, errors };
}

r.get('/products/new', async (req, res) => {
  res.render('admin/product-form', { title: 'Add product', product: { active: 1, unit: '50 g', category: req.query.c || 'processed' }, errors: {}, history: [] });
});

r.post('/products/new', upload.single('image'), async (req, res) => {
  const { p, errors } = readProduct(req.body, req.settings);
  if (Object.keys(errors).length) {
    return res.status(422).render('admin/product-form', { title: 'Add product', product: { ...req.body, active: !!req.body.active }, errors, history: [] });
  }
  if (req.file) p.image = await saveImage(req.file);
  await createProduct(p);
  req.flash('ok', `${p.name} added.`);
  res.redirect('/admin/products');
});

r.get('/products/:id', async (req, res) => {
  const product = await getProduct(Number(req.params.id));
  if (!product) return res.redirect('/admin/products');
  res.render('admin/product-form', {
    title: product.name, product: { ...product, price: product.price_paise ? product.price_paise / 100 : '' }, errors: {}, history: await stockHistory(product.id),
  });
});

r.post('/products/:id', upload.single('image'), async (req, res) => {
  const id = Number(req.params.id);
  const existing = await getProduct(id);
  if (!existing) return res.redirect('/admin/products');
  const { stock, ...body } = req.body; // stock is changed with its own form
  const { p, errors } = readProduct(body, req.settings);
  if (Object.keys(errors).length) {
    return res.status(422).render('admin/product-form', {
      title: existing.name, product: { ...existing, ...req.body, active: !!req.body.active, enquire_only: !!req.body.enquire_only }, errors, history: await stockHistory(id),
    });
  }
  if (req.file) p.image = await saveImage(req.file);
  await updateProduct(id, p);
  req.flash('ok', `${p.name} saved.`);
  res.redirect('/admin/products');
});

// Set stock to what was counted. Used from the products list and the product page.
r.post('/products/:id/stock', async (req, res) => {
  const id = Number(req.params.id);
  const n = Math.floor(Number(req.body.stock));
  const p = await getProduct(id);
  if (!p) return res.redirect('/admin/products');
  if (!Number.isInteger(n) || n < 0 || String(req.body.stock).trim() === '') {
    req.flash('error', 'Stock must be a whole number, 0 or more.');
  } else {
    await setStock(id, n);
    req.flash('ok', n === 0 ? `${p.name} is now out of stock: it shows as "Out of stock" and cannot be ordered.`
      : p.stock === 0 ? `${p.name} is back in stock (${n}) and taking orders again.` : `${p.name} stock set to ${n}.`);
  }
  res.redirect(safeNext(req.body.back, '/admin/products'));
});

r.post('/products/:id/toggle', async (req, res) => {
  const p = await getProduct(Number(req.params.id));
  if (p) {
    await updateProduct(p.id, { ...p, active: !p.active, image: null });
    req.flash('ok', p.active ? `${p.name} is hidden from the shop.` : `${p.name} is showing in the shop.`);
  }
  res.redirect('/admin/products');
});

// ---------- orders ----------
const ORDER_TABS = [
  ['open', 'To do'], ['all', 'All'], ['dispatched', 'Dispatched'], ['delivered', 'Delivered'],
  ['refund_due', 'Refund due'], ['cancelled', 'Cancelled'], ['awaiting_payment', 'Awaiting payment'], ['expired', 'Not paid'],
];

r.get('/orders', async (req, res) => {
  const tab = ORDER_TABS.some(([k]) => k === req.query.status) ? req.query.status : 'open';
  const q = trimmed(req.query.q, 60);
  res.render('admin/orders', {
    title: 'Orders', tabs: ORDER_TABS, tab, q, orders: await findOrders({ status: tab, q, limit: 300 }),
  });
});

r.get('/orders/:id', async (req, res) => {
  const order = await getOrder(Number(req.params.id));
  if (!order) return res.redirect('/admin/orders');
  const zone = ZONES.find((z) => z.key === order.delivery_zone)?.label;
  res.render('admin/order', { title: `Order ${order.order_no}`, order, zone });
});

r.post('/orders/:id/status', async (req, res) => {
  try {
    await setOrderStatus(Number(req.params.id), req.body.status);
    req.flash('ok', `Marked as ${STATUS_LABELS[req.body.status].toLowerCase()}.`);
  } catch (e) { req.flash('error', e.message); }
  res.redirect(`/admin/orders/${req.params.id}`);
});

r.post('/orders/:id/cancel', async (req, res) => {
  const o = await cancelOrder(Number(req.params.id), trimmed(req.body.reason, 300));
  req.flash('ok', o.paid_at ? 'Order cancelled and stock put back. Remember to refund it in the Razorpay dashboard.' : 'Order cancelled and stock put back.');
  res.redirect(`/admin/orders/${req.params.id}`);
});

r.post('/orders/:id/note', async (req, res) => {
  await setAdminNote(Number(req.params.id), trimmed(req.body.admin_note, 1000));
  req.flash('ok', 'Note saved.');
  res.redirect(`/admin/orders/${req.params.id}`);
});

// ---------- reports ----------
const PRESETS = [
  ['this-month', 'This month'], ['last-month', 'Last month'], ['last-3-months', 'Last 3 months'],
  ['this-year', 'This year'], ['last-year', 'Last year'],
];
const ymd = (s) => (/^\d{4}-\d{2}-\d{2}$/.test(s || '') ? s : null);

function reportRange(query) {
  let from = ymd(query.from);
  let to = ymd(query.to);
  let preset = PRESETS.some(([k]) => k === query.preset) ? query.preset : null;
  if (preset || !from || !to) {
    preset ||= 'this-month';
    ({ from, to } = presetRange(preset));
  }
  if (from > to) [from, to] = [to, from];
  return {
    from, to, preset,
    fromUtc: istDayStartUtc(from), toUtc: istDayStartUtc(addDays(to, 1)),
    fromLabel: istDisplay(istDayStartUtc(from), false), toLabel: istDisplay(istDayStartUtc(to), false),
  };
}

r.get('/reports', async (req, res) => {
  const range = reportRange(req.query);
  const orders = await findOrders({ fromUtc: range.fromUtc, toUtc: range.toUtc, status: 'sold', limit: 100000 });
  const customers = new Set(orders.map((o) => o.phone));
  res.render('admin/reports', {
    title: 'Reports', presets: PRESETS, range, orders, today: todayIst(),
    totals: {
      count: orders.length,
      revenue: orders.reduce((s, o) => s + o.total_paise, 0),
      delivery: orders.reduce((s, o) => s + o.delivery_paise, 0),
      customers: customers.size,
    },
    byProduct: await salesByProduct(range.fromUtc, range.toUtc),
  });
});

r.get('/reports.csv', async (req, res) => {
  const range = reportRange(req.query);
  const orders = await findOrders({ fromUtc: range.fromUtc, toUtc: range.toUtc, status: req.query.all ? 'all' : 'sold', limit: 100000 });
  const head = ['Order no', 'Date', 'Name', 'Phone', 'Email', 'Address', 'City', 'Pincode', 'Items',
    'Subtotal (Rs)', 'Delivery (Rs)', 'Total (Rs)', 'Status', 'Payment ID', 'Customer note', 'Farm note'];
  const rows = orders.map((o) => [
    o.order_no, istDisplay(o.created_at), o.name, o.phone, o.email, o.address_line, o.city, o.pincode,
    o.items.map((i) => `${i.product_name} (${i.unit}) x ${i.qty}`).join('; '),
    o.subtotal_paise / 100, o.delivery_paise / 100, o.total_paise / 100, STATUS_LABELS[o.status],
    o.razorpay_payment_id, o.notes, o.admin_note,
  ]);
  const csv = '\uFEFF' + [head, ...rows].map((row) => row.map(csvEscape).join(',')).join('\r\n');
  res.set('Content-Type', 'text/csv; charset=utf-8');
  res.set('Content-Disposition', `attachment; filename="saakav-orders-${range.from}-to-${range.to}.csv"`);
  res.send(csv);
});

// ---------- questions from "Ask us" ----------
r.get('/questions', async (req, res) => res.render('admin/questions', { title: 'Questions', questions: await listQuestions() }));
r.post('/questions/:id', async (req, res) => {
  await setAnswered(Number(req.params.id), !!req.body.answered);
  res.redirect('/admin/questions');
});
r.post('/questions/:id/delete', async (req, res) => {
  await deleteQuestion(Number(req.params.id));
  req.flash('ok', 'Question deleted.');
  res.redirect('/admin/questions');
});

// ---------- settings ----------
async function showSettings(res, { delivery, errors = [] } = {}) {
  const d = deliverySettings(await getSettings());
  res.status(errors.length ? 422 : 200).render('admin/settings', {
    title: 'Settings', ZONES, SLABS, errors, mailReady, notifyTo: notifyTo(await getSettings()),
    // What was just typed, when something in it needs correcting; otherwise what is saved.
    d: delivery || { ...d, flat: d.flat / 100, freeAbove: d.freeAbove / 100 },
    farmState: d.from ? stateOf(d.from) : null,
    s: {
      notice: await getSetting('shop_notice'),
      email: await getSetting('contact_email'),
      notify: await getSetting('notify_email'),
      fssai: await getSetting('fssai_no'),
      google: await getSetting('google_code'),
    },
  });
}

r.get('/settings', (req, res) => showSettings(res));

r.post('/settings/delivery', async (req, res) => {
  const b = req.body;
  const text = (v) => trimmed(v, 20);
  const number = (v) => (text(v) === '' ? 0 : Number(text(v).replace(/[,₹\s]/g, '')));
  const typed = {
    byWeight: b.mode === 'weight',
    flat: text(b.flat), freeAbove: text(b.free_above),
    from: text(b.farm_pincode).replace(/\s/g, ''), packing: text(b.packing_g), gst: text(b.postage_gst),
    rates: [...SLABS, 'more'].map((_, i) => ZONES.map((z, j) => text(b[`rate_${i}_${j}`]))),
  };
  const errors = [];
  const flat = toPaise(typed.flat || 0);
  const freeAbove = toPaise(typed.freeAbove || 0);
  const packing = number(typed.packing);
  const gst = number(typed.gst);
  // An empty box would quietly mean free postage, so every rate has to be filled in.
  const rates = typed.rates.map((row) => row.map((v) => (v === '' ? NaN : number(v))));
  if (!Number.isFinite(flat) || !Number.isFinite(freeAbove)) errors.push('The delivery charge and the free delivery amount must be numbers.');
  if (!Number.isInteger(packing) || packing < 0 || packing > 20000) errors.push('The box and packing weight must be in grams, as a whole number.');
  if (!(gst >= 0 && gst <= 100)) errors.push('GST must be a percentage, such as 18.');
  if (!validRates(rates)) errors.push('Every box in the postage table needs an amount in rupees.');
  if (typed.byWeight ? !validPincode(typed.from) || !stateOf(typed.from) : typed.from && !validPincode(typed.from)) {
    errors.push('Enter the 6-digit pincode you post parcels from.');
  }
  if (typed.byWeight) {
    const without = (await listAllProducts()).filter((p) => !p.enquire_only && !productGrams(p));
    if (without.length) errors.push(`These products need a weight first (open each one in Products & stock): ${without.map((p) => p.name).join(', ')}.`);
  }
  if (errors.length) return showSettings(res, { delivery: typed, errors });

  const values = {
    delivery_paise: flat, free_delivery_above_paise: freeAbove, farm_pincode: typed.from,
    packing_g: packing, postage_gst: gst, delivery_rates: JSON.stringify(rates), delivery_mode: typed.byWeight ? 'weight' : 'flat',
  };
  await tx(async () => { for (const [key, value] of Object.entries(values)) await setSetting(key, value); });
  req.flash('ok', typed.byWeight ? 'Saved. Delivery is now charged by weight and pincode.' : 'Saved. Every order now has the same delivery charge.');
  res.redirect('/admin/settings');
});

r.post('/settings', async (req, res) => {
  await setSetting('shop_notice', trimmed(req.body.notice, 300));
  const email = trimmed(req.body.email, 200);
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) await setSetting('contact_email', email);
  const notify = emailList(trimmed(req.body.notify, 500));
  if (notify.length > 5 || !notify.every(validEmail)) {
    req.flash('error', 'Please check the addresses for new orders and questions: up to 5, with a comma between them.');
    return res.redirect('/admin/settings');
  }
  await setSetting('notify_email', notify.join(', '));
  const fssai = String(req.body.fssai || '').replace(/\D/g, '');
  if (fssai && fssai.length !== 14) {
    req.flash('error', 'The FSSAI number has 14 digits. Please check it; the other settings were saved.');
    return res.redirect('/admin/settings');
  }
  await setSetting('fssai_no', fssai);
  const google = trimmed(req.body.google, 300);
  if (google && !googleCode(google)) {
    req.flash('error', 'That does not look like the tag from Google Search Console. Please copy the whole tag; the other settings were saved.');
    return res.redirect('/admin/settings');
  }
  await setSetting('google_code', googleCode(google) || '');
  req.flash('ok', 'Settings saved.');
  res.redirect('/admin/settings');
});

r.post('/settings/test-email', async (req, res) => {
  const problem = await sendTest();
  if (problem) req.flash('error', problem);
  else req.flash('ok', `Test email sent to ${notifyTo(req.settings).join(', ')}. Look in Spam too.`);
  res.redirect('/admin/settings');
});

// ---------- journal ----------
const readPost = (body) => {
  const p = {
    title: trimmed(body.title, 150),
    post_date: String(body.post_date || ''),
    author: trimmed(body.author, 80),
    excerpt: trimmed(body.excerpt, 400),
    body_html: String(body.body_html || ''),
    is_note: !!body.is_note,
    removeCover: !!body.remove_cover,
  };
  const errors = {};
  if (!p.title) errors.title = 'Give the entry a title';
  if (!validDate(p.post_date)) errors.post_date = 'Pick a date';
  if (!p.is_note && !cleanHtml(p.body_html).replace(/<[^>]*>/g, '').trim() && !/<img/.test(p.body_html)) errors.body_html = 'Write something, or tick "Short note"';
  return { p, errors };
};

r.get('/journal', async (req, res) => {
  res.render('admin/journal', { title: 'Journal', posts: await listPosts() });
});

r.get('/journal/new', async (req, res) => {
  res.render('admin/post-form', { title: 'New journal entry', post: { post_date: todayIst(), body_html: '' }, errors: {} });
});

r.post('/journal/new', upload.single('cover'), async (req, res) => {
  const { p, errors } = readPost(req.body);
  if (Object.keys(errors).length) return res.status(422).render('admin/post-form', { title: 'New journal entry', post: p, errors });
  if (req.file) p.cover = await saveImage(req.file);
  const id = await createPost(p);
  const post = await getPost(id);
  req.flash('ok', `"${post.title}" is published.`);
  res.redirect(post.note ? '/admin/journal' : `/journal/${post.slug}`);
});

r.get('/journal/:id', async (req, res) => {
  const post = await getPost(Number(req.params.id));
  if (!post) return res.redirect('/admin/journal');
  res.render('admin/post-form', { title: post.title, post, errors: {} });
});

r.post('/journal/:id', upload.single('cover'), async (req, res) => {
  const id = Number(req.params.id);
  const old = await getPost(id);
  if (!old) return res.redirect('/admin/journal');
  const { p, errors } = readPost(req.body);
  if (Object.keys(errors).length) return res.status(422).render('admin/post-form', { title: old.title, post: { ...old, ...p }, errors });
  if (req.file) p.cover = await saveImage(req.file);
  await updatePost(id, p);
  const post = await getPost(id);
  req.flash('ok', 'Saved.');
  res.redirect(post.note ? '/admin/journal' : `/journal/${post.slug}`);
});

r.post('/journal/:id/delete', async (req, res) => {
  const post = await getPost(Number(req.params.id));
  if (post) {
    await deletePost(post.id);
    req.flash('ok', `"${post.title}" was deleted.`);
  }
  res.redirect('/admin/journal');
});

export { SOLD_STATUSES };
export default r;
