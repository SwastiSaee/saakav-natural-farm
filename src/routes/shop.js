import { Router } from 'express';
import crypto from 'node:crypto';
import { listShopProducts, getProduct, getProductsByIds, saveCustomerAddress, CATEGORIES, categoryKeys } from '../db.js';
import { safeNext } from '../auth.js';
import { listPosts, getPostBySlug } from '../site.js';
import {
  placeOrder, StockError, attachRazorpayOrder, markPaid, abandonOrder, getOrder,
  expireStaleOrders, deliveryFor, HOLD_MINUTES,
} from '../orders.js';
import {
  paymentMode, razorpayKeyId, createRazorpayOrder, verifyPaymentSignature,
} from '../payments.js';
import { cleanPhone, validPincode, validEmail, trimmed } from '../util.js';

const r = Router();
const MAX_QTY = 50;

/** Cart lines with current product data, plus any problems (sold out, not enough stock). */
async function readCart(session) {
  const ids = Object.keys(session.cart).map(Number);
  const products = new Map((await getProductsByIds(ids)).map((p) => [p.id, p]));
  const lines = [];
  const problems = [];
  for (const id of ids) {
    const p = products.get(id);
    const qty = session.cart[id];
    if (!p || !p.active || p.enquire_only) { delete session.cart[id]; continue; }
    if (p.stock === 0) problems.push(`${p.name} is out of stock`);
    else if (p.stock < qty) problems.push(`Only ${p.stock} of ${p.name} left`);
    lines.push({ p, qty, total: p.price_paise * qty, short: p.stock < qty });
  }
  const subtotal = lines.reduce((s, l) => s + l.total, 0);
  return { lines, problems, subtotal, delivery: lines.length ? await deliveryFor(subtotal) : 0 };
}

// The order page link carries a secret key, so guests can come back to it without logging in.
const orderLink = (o) => `/order/${o.order_no}?k=${o.access_key}`;

async function ownOrder(req) {
  const o = await getOrder(Number(req.params.id));
  if (!o) return null;
  const ok = (req.session.orderIds || []).includes(o.id) || (req.customer && o.customer_id === req.customer.id);
  return ok ? o : null;
}

// ---------- farm pages ----------
r.get('/', async (req, res) => {
  await expireStaleOrders();
  const featured = (await listShopProducts()).filter((p) => !p.enquire_only && p.stock > 0).slice(0, 4);
  res.render('home', { featured, latest: await listPosts(2) });
});
r.get('/about', async (req, res) => res.render('about', { title: 'About us' }));
r.get('/ninho', async (req, res) => res.render('ninho', { title: 'Ninho, our home' }));
r.get('/journal', async (req, res) => res.render('journal', { title: 'Journal', posts: await listPosts() }));
r.get('/journal/:slug', async (req, res) => {
  const post = await getPostBySlug(req.params.slug);
  if (!post) return res.status(404).render('error', { title: 'Page not found', message: 'We could not find that journal entry.' });
  res.render('post', { title: post.title, post });
});
r.get('/contact', async (req, res) => res.render('contact', { title: 'Visit & contact' }));

// Policy pages (Razorpay asks for these before it allows live payments). Admins can edit them on the page.
const POLICIES = {
  shipping: 'Shipping & delivery',
  refunds: 'Cancellations & refunds',
  privacy: 'Privacy',
  terms: 'Terms & conditions',
};
for (const [slug, title] of Object.entries(POLICIES)) {
  r.get('/' + slug, async (req, res) => res.render('policies/' + slug, { title }));
}

// ---------- shop ----------
r.get('/shop', async (req, res) => {
  await expireStaleOrders();
  const cat = categoryKeys.includes(req.query.c) ? req.query.c : null;
  const all = await listShopProducts();
  const present = CATEGORIES.filter((c) => all.some((p) => p.category === c.key));
  const shown = cat ? all.filter((p) => p.category === cat) : all;
  const groups = (cat ? CATEGORIES.filter((c) => c.key === cat) : present)
    .map((c) => ({ ...c, products: shown.filter((p) => p.category === c.key) }))
    .filter((g) => g.products.length);
  res.render('shop', { title: 'Shop', groups, present, cat, here: req.originalUrl });
});

r.post('/cart/add', async (req, res) => {
  const id = Number(req.body.product_id);
  const qty = Math.max(1, Math.min(MAX_QTY, Number(req.body.qty) || 1));
  const p = await getProduct(id);
  const back = safeNext(req.body.back, '/shop').split('#')[0];
  if (!p || !p.active || p.enquire_only) { req.flash('error', 'That product is not available to order online.'); return res.redirect(back); }
  const inCart = req.session.cart[id] || 0;
  if (p.stock <= 0) {
    req.flash('error', `Sorry, ${p.name} is out of stock.`);
  } else if (inCart + qty > p.stock) {
    req.session.cart[id] = p.stock;
    req.flash('error', `Only ${p.stock} of ${p.name} available. Your basket has all of them.`);
  } else {
    req.session.cart[id] = inCart + qty;
    req.flash('ok', `Added ${p.name} to your basket.`);
  }
  res.redirect(`${back}#p${id}`);
});

r.get('/cart', async (req, res) => {
  await expireStaleOrders();
  res.render('cart', { title: 'Your basket', ...(await readCart(req.session)) });
});

r.post('/cart/update', async (req, res) => {
  const id = Number(req.body.product_id);
  const qty = Math.max(0, Math.min(MAX_QTY, Math.floor(Number(req.body.qty) || 0)));
  if (qty === 0) delete req.session.cart[id];
  else req.session.cart[id] = qty;
  res.redirect('/cart');
});

r.get('/checkout', async (req, res) => {
  await expireStaleOrders();
  const cart = await readCart(req.session);
  if (!cart.lines.length) return res.redirect('/cart');
  if (cart.problems.length) return res.redirect('/cart');
  const c = req.customer;
  const form = req.session.lastDetails || (c ? {
    name: c.name, phone: c.phone, email: c.email, address_line: c.address_line, city: c.city, pincode: c.pincode,
  } : {});
  res.render('checkout', { title: 'Checkout', ...cart, form, errors: {} });
});

function readDetails(body) {
  const d = {
    name: trimmed(body.name, 100),
    phone: cleanPhone(body.phone),
    email: trimmed(body.email, 200),
    address_line: trimmed(body.address_line, 400),
    city: trimmed(body.city, 100),
    pincode: trimmed(body.pincode, 6),
    notes: trimmed(body.notes, 500),
  };
  const errors = {};
  if (d.name.length < 2) errors.name = 'Please enter your name';
  if (!d.phone) errors.phone = 'Please enter a 10-digit mobile number';
  if (!validEmail(d.email)) errors.email = 'This email does not look right';
  if (d.address_line.length < 8) errors.address_line = 'Please enter your full address';
  if (d.city.length < 2) errors.city = 'Please enter your town or city';
  if (!validPincode(d.pincode)) errors.pincode = 'Please enter a 6-digit pincode';
  return { d, errors };
}

r.post('/checkout', async (req, res) => {
  const cart = await readCart(req.session);
  if (!cart.lines.length) return res.redirect('/cart');
  const { d, errors } = readDetails(req.body);
  if (Object.keys(errors).length) {
    return res.status(422).render('checkout', { title: 'Checkout', ...cart, form: { ...req.body }, errors });
  }

  let order;
  try {
    order = await placeOrder(cart.lines.map((l) => ({ product_id: l.p.id, qty: l.qty })), d, req.customer?.id ?? null);
  } catch (err) {
    if (err instanceof StockError) {
      req.flash('error', 'Some items sold out while you were checking out. Please look at your basket again.');
      return res.redirect('/cart');
    }
    throw err;
  }

  req.session.lastDetails = { ...d, notes: '' };
  if (req.customer && req.body.save_details) await saveCustomerAddress(req.customer.id, d);
  req.session.orderIds = [...(req.session.orderIds || []).slice(-9), order.id];

  if (paymentMode === 'razorpay') {
    try {
      const rzp = await createRazorpayOrder(order);
      await attachRazorpayOrder(order.id, rzp.id);
    } catch (err) {
      console.error(err);
      await abandonOrder(order.id);
      req.flash('error', 'We could not start the payment just now. Nothing was charged. Please try again in a minute.');
      return res.redirect('/checkout');
    }
  }
  res.redirect(`/pay/${order.id}`);
});

r.get('/pay/:id', async (req, res) => {
  await expireStaleOrders();
  const order = await ownOrder(req);
  if (!order) return res.redirect('/cart');
  if (order.status !== 'awaiting_payment') return res.redirect(orderLink(order));
  res.render('pay', {
    title: 'Payment', order, razorpayKeyId, holdMinutes: HOLD_MINUTES,
  });
});

function paidRedirect(req, order) {
  req.session.cart = {};
  return orderLink(order);
}

// Razorpay Checkout calls this from the browser after a successful payment.
r.post('/pay/:id/verify', async (req, res) => {
  const order = await ownOrder(req);
  if (!order) return res.status(404).json({ ok: false });
  const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;
  if (razorpay_order_id !== order.razorpay_order_id ||
      !verifyPaymentSignature(razorpay_order_id, razorpay_payment_id, razorpay_signature)) {
    return res.status(400).json({ ok: false, message: 'Payment could not be verified. If money was taken, contact us with your order number.' });
  }
  const updated = await markPaid(order.id, razorpay_payment_id);
  res.json({ ok: true, next: paidRedirect(req, updated) });
});

// Practice mode only: stands in for Razorpay while no keys are set.
r.post('/pay/:id/practice', async (req, res) => {
  if (paymentMode !== 'practice') return res.status(404).end();
  const order = await ownOrder(req);
  if (!order) return res.redirect('/cart');
  const updated = await markPaid(order.id, 'practice_' + crypto.randomBytes(6).toString('hex'));
  res.redirect(paidRedirect(req, updated));
});

r.post('/pay/:id/cancel', async (req, res) => {
  const order = await ownOrder(req);
  if (order) await abandonOrder(order.id);
  req.flash('ok', 'Payment cancelled. Your basket is still here.');
  res.redirect('/cart');
});

r.get('/order/:no', async (req, res) => {
  const o = await getOrder(Number(String(req.params.no).split('-').pop()));
  const allowed = o && o.order_no === req.params.no &&
    (req.query.k === o.access_key || (req.customer && o.customer_id === req.customer.id));
  if (!allowed) return res.status(404).render('error', { title: 'Order not found', message: 'We could not find that order. Please use the link from your order page.' });
  res.render('order', { title: `Order ${o.order_no}`, order: o, link: orderLink(o) });
});

export default r;
