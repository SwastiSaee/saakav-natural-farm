// Optional customer accounts. Nobody has to sign in to order; an account just
// remembers delivery details and lists past orders.
import { Router } from 'express';
import { getCustomerByPhone, createCustomer, saveCustomerAddress } from '../db.js';
import { customerOrders, claimGuestOrders } from '../orders.js';
import { hashPassword, checkPasswordOrDummy, tooManyAttempts, recordFailure, clearFailures, safeNext } from '../auth.js';
import { cleanPhone, validEmail, trimmed } from '../util.js';

const r = Router();

r.get('/', async (req, res) => {
  if (!req.customer) return res.redirect('/account/login?next=/account');
  res.render('account/orders', { title: 'Your orders', orders: await customerOrders(req.customer.id) });
});

r.get('/login', async (req, res) => {
  if (req.customer) return res.redirect(safeNext(req.query.next, '/account'));
  res.render('account/login', { title: 'Sign in', next: safeNext(req.query.next, ''), error: null, phone: '' });
});

r.post('/login', async (req, res) => {
  const phone = cleanPhone(req.body.phone);
  const next = safeNext(req.body.next, '/account');
  const key = `c:${req.ip}:${phone}`;
  const fail = (error) => res.status(401).render('account/login', { title: 'Sign in', next, error, phone: req.body.phone || '' });
  if (tooManyAttempts(key)) return fail('Too many attempts. Please wait 15 minutes and try again.');
  const c = phone ? await getCustomerByPhone(phone) : null;
  const ok = await checkPasswordOrDummy(String(req.body.password || ''), c?.password_hash);
  if (!ok) { recordFailure(key); return fail('That phone number and password do not match.'); }
  clearFailures(key);
  req.session.customerId = c.id;
  req.session.lastDetails = null;
  await claimGuestOrders(req.session.orderIds, c.id, c.phone);
  res.redirect(next);
});

r.get('/register', async (req, res) => {
  if (req.customer) return res.redirect('/account');
  const d = req.session.lastDetails || {};
  res.render('account/register', {
    title: 'Create an account', next: safeNext(req.query.next, ''), errors: {},
    form: { name: d.name || '', phone: d.phone || '', email: d.email || '' },
  });
});

r.post('/register', async (req, res) => {
  const form = { name: trimmed(req.body.name, 100), phone: req.body.phone || '', email: trimmed(req.body.email, 200) };
  const next = safeNext(req.body.next, '/account');
  const phone = cleanPhone(form.phone);
  const password = String(req.body.password || '');
  const errors = {};
  if (form.name.length < 2) errors.name = 'Please enter your name';
  if (!phone) errors.phone = 'Please enter a 10-digit mobile number';
  else if (await getCustomerByPhone(phone)) errors.phone = 'This number already has an account. Try signing in.';
  if (!validEmail(form.email)) errors.email = 'This email does not look right';
  if (password.length < 8) errors.password = 'Use at least 8 characters';
  if (Object.keys(errors).length) return res.status(422).render('account/register', { title: 'Create an account', next, errors, form });

  const id = await createCustomer({ name: form.name, phone, email: form.email, password_hash: await hashPassword(password) });
  req.session.customerId = id;
  await claimGuestOrders(req.session.orderIds, id, phone);
  // A guest who just ordered keeps the address they typed.
  const last = req.session.lastDetails;
  if (last && last.phone === phone) await saveCustomerAddress(id, { ...last, name: form.name, email: form.email || last.email });
  req.flash('ok', 'Your account is ready. Your details will be filled in at checkout.');
  res.redirect(next);
});

r.post('/logout', async (req, res) => {
  req.session.customerId = null;
  req.session.lastDetails = null;
  res.redirect('/');
});

export default r;
