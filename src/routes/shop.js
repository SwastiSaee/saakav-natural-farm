import { Router } from 'express';
import crypto from 'node:crypto';
import { getProduct, getProductsByIds, saveCustomerAddress } from '../db.js';
import { safeNext } from '../auth.js';
import { getPostBySlug } from '../site.js';
import {
  placeOrder, StockError, attachRazorpayOrder, markPaid, abandonOrder, getOrder,
  expireStaleOrders, HOLD_MINUTES,
} from '../orders.js';
import {
  paymentMode, razorpayKeyId, createRazorpayOrder, verifyPaymentSignature,
} from '../payments.js';
import { quoteDelivery, deliverySettings } from '../delivery.js';
import { cleanPhone, validPincode, validEmail, trimmed, rupees } from '../util.js';
import { addQuestion } from '../questions.js';
import { readReview, sendReview } from '../reviews.js';
import { productPath, productTitle, productDescription, productData, categoryOf } from '../search.js';
import { tellFarmAboutOrder, tellFarmAboutQuestion, tellFarmAboutReview } from '../notify.js';

const r = Router();
const MAX_QTY = 50;

/** The pincode the customer typed in the basket, or else the one in their saved address. */
const knownPincode = (req) => req.session.pincode || req.session.lastDetails?.pincode || req.customer?.pincode || '';

/**
 * Cart lines with current product data, plus any problems (sold out, not enough stock).
 * delivery is null when it depends on the pincode and that is not known yet.
 */
async function readCart({ session, settings }, pincode) {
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
  return {
    lines, problems, subtotal, delivery: quoteDelivery(lines, subtotal, pincode, settings).paise,
    byWeight: deliverySettings(settings).byWeight, pincode: validPincode(pincode) ? pincode : '',
  };
}

// The order page link carries a secret key, so guests can come back to it without logging in.
const orderLink = (o) => `/order/${o.order_no}?k=${o.access_key}`;

async function ownOrder(req) {
  const o = await getOrder(Number(req.params.id));
  if (!o) return null;
  const ok = (req.session.orderIds || []).includes(o.id) || (req.customer && o.customer_id === req.customer.id);
  return ok ? o : null;
}

// ---------- journal entries ----------
// (The farm's own pages, the shop page and the journal page are in routes/pages.js.)
r.get('/journal/:slug', async (req, res) => {
  const post = await getPostBySlug(req.params.slug);
  if (!post) return res.status(404).render('error', { title: 'Page not found', message: 'We could not find that journal entry.' });
  res.render('post', { title: post.title, description: post.excerpt, post, canonical: `/journal/${post.slug}`, photo: post.cover });
});

// ---------- a product's own page ----------
r.get('/shop/:name', async (req, res) => {
  await expireStaleOrders();
  const p = await getProduct(Number(req.params.name.match(/(?:^|-)(\d+)$/)?.[1]));
  if (!p || !p.active) return res.status(404).render('error', { title: 'Not in the shop', message: 'We do not have that in the shop just now.' });
  const here = productPath(p);
  if (req.path !== here) return res.redirect(here); // the product has been renamed since
  res.render('product', { title: productTitle(p), description: productDescription(p), canonical: here, photo: p.image, data: productData(p), p, here, category: categoryOf(p) });
});

// ---------- "Ask us", on products marked "Price on request" ----------
async function askable(req) {
  const p = await getProduct(Number(req.params.id));
  return p && p.active && p.enquire_only ? p : null;
}
const askBack = (p) => `/shop?c=${p.category}#p${p.id}`;

r.get('/ask/:id', async (req, res) => {
  const product = await askable(req);
  if (!product) return res.redirect('/shop');
  const known = req.customer || req.session.lastDetails || {};
  res.render('ask', { title: `Ask about ${product.name}`, product, back: askBack(product), form: { name: known.name, phone: known.phone, email: known.email }, errors: {} });
});

r.post('/ask/:id', async (req, res) => {
  const product = await askable(req);
  if (!product) return res.redirect('/shop');
  const q = {
    message: trimmed(req.body.message, 1000).replace(/\r\n?/g, '\n'), name: trimmed(req.body.name, 100),
    phone: cleanPhone(req.body.phone), email: trimmed(req.body.email, 200),
  };
  const errors = {};
  if (q.message.length < 3) errors.message = 'Please write your question';
  if (q.name.length < 2) errors.name = 'Please enter your name';
  if (!q.phone && trimmed(req.body.phone)) errors.phone = 'Please enter a 10-digit mobile number';
  if (!validEmail(q.email)) errors.email = 'This email does not look right';
  if (!q.email && !trimmed(req.body.phone)) errors.phone = 'Please enter your mobile number or your email';
  const again = (status) => res.status(status).render('ask', { title: `Ask about ${product.name}`, product, back: askBack(product), form: req.body, errors });
  if (Object.keys(errors).length) return again(422);

  // A machine fills in the box people cannot see. It gets the same answer, and nothing is saved.
  if (!req.body.leave_empty) {
    const id = await addQuestion(product, q);
    if (!id) { errors.form = 'We are getting a lot of questions just now. Please try again in an hour.'; return again(429); }
    await tellFarmAboutQuestion(id);
  }
  req.flash('ok', `Thank you. We have your question about ${product.name} and will write back soon.`);
  res.redirect(askBack(product));
});

// ---------- a review from a customer; the farm decides whether it is shown ----------
r.get('/review', (req, res) => {
  const known = req.customer || req.session.lastDetails || {};
  res.render('review', { title: 'Write a review', form: { name: known.name?.split(' ')[0] }, errors: {} });
});

r.post('/review', async (req, res) => {
  const { v } = readReview(req.body);
  const errors = {};
  if (v.quote.length < 5) errors.quote = 'Please write a few words';
  if (v.name.length < 2) errors.name = 'Please enter your name';
  const again = (status) => res.status(status).render('review', { title: 'Write a review', form: req.body, errors });
  if (Object.keys(errors).length) return again(422);
  if (!req.body.leave_empty) { // only a machine fills in the box people cannot see
    const id = await sendReview(v);
    if (!id) { errors.form = 'We are getting a lot of messages just now. Please try again in an hour.'; return again(429); }
    await tellFarmAboutReview(id);
  }
  req.flash('ok', 'Thank you for your review. We will read it soon.');
  res.redirect('/shop');
});

// ---------- basket ----------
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
  res.render('cart', { title: 'Your basket', ...(await readCart(req, knownPincode(req))) });
});

// Only asked for when delivery depends on it.
r.post('/cart/pincode', (req, res) => {
  const pincode = trimmed(req.body.pincode, 10).replace(/\s/g, '');
  if (validPincode(pincode)) req.session.pincode = pincode;
  else req.flash('error', 'Please enter a 6-digit pincode.');
  res.redirect('/cart');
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
  const c = req.customer;
  let form = req.session.lastDetails || (c ? {
    name: c.name, phone: c.phone, email: c.email, address_line: c.address_line, city: c.city, pincode: c.pincode,
  } : {});
  // A different pincode was typed in the basket, so the saved address is not where this one goes.
  const typed = req.session.pincode;
  if (typed && typed !== form.pincode) form = { ...form, address_line: '', city: '', pincode: typed };
  const cart = await readCart(req, form.pincode);
  if (!cart.lines.length || cart.problems.length) return res.redirect('/cart');
  res.render('checkout', { title: 'Checkout', ...cart, form, errors: {} });
});

// What delivery costs to a pincode, for the checkout page while the customer types it (js/checkout.js).
r.get('/checkout/delivery', async (req, res) => {
  const { lines, subtotal, delivery } = await readCart(req, trimmed(req.query.pincode, 10));
  res.set('Cache-Control', 'no-store');
  if (!lines.length || delivery === null) return res.status(422).json({});
  res.json({ delivery: delivery ? rupees(delivery) : 'Free', total: rupees(subtotal + delivery) });
});

function readDetails(body) {
  const d = {
    name: trimmed(body.name, 100),
    phone: cleanPhone(body.phone),
    email: trimmed(body.email, 200),
    address_line: trimmed(body.address_line, 400),
    city: trimmed(body.city, 100),
    pincode: trimmed(body.pincode, 10).replace(/\s/g, ''),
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
  const { d, errors } = readDetails(req.body);
  const cart = await readCart(req, d.pincode);
  if (!cart.lines.length) return res.redirect('/cart');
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
  req.session.pincode = null;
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
  await tellFarmAboutOrder(updated);
  res.json({ ok: true, next: paidRedirect(req, updated) });
});

// Practice mode only: stands in for Razorpay while no keys are set.
r.post('/pay/:id/practice', async (req, res) => {
  if (paymentMode !== 'practice') return res.status(404).end();
  const order = await ownOrder(req);
  if (!order) return res.redirect('/cart');
  const updated = await markPaid(order.id, 'practice_' + crypto.randomBytes(6).toString('hex'));
  await tellFarmAboutOrder(updated);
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
