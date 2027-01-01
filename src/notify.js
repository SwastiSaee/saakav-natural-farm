// Emails to the farm: a paid order, a question sent with "Ask us", or a review to decide on.
//
// They go out through the farm's own Gmail account, so customers' details stay with the farm. Needs that
// account's app password in GMAIL_APP_PASSWORD (README, "Emails to the farm"); without it nothing is sent,
// and everything is still in Farm admin. An email that fails is tried again by the timed job
// (netlify/functions/keep-awake.mjs) for a day. It never gets in the way of the customer's order.
import nodemailer from 'nodemailer';
import { all, one, run, nowSql } from './dbclient.js';
import { getSettings } from './db.js';
import { getOrder } from './orders.js';
import { ensurePages } from './pages.js';
import { paymentMode } from './payments.js';
import { SITE, emailList, rupees } from './util.js';

const USER = 'saakavnaturalfarm@gmail.com'; // the account the app password was made in
const PASSWORD = (process.env.GMAIL_APP_PASSWORD || '').replace(/\s/g, ''); // Google shows it in groups of four
export const mailReady = !!PASSWORD;

const port = Number(process.env.SMTP_PORT || 465);
const mailer = mailReady && nodemailer.createTransport({
  host: process.env.SMTP_HOST || 'smtp.gmail.com', port, secure: port === 465,
  auth: { user: USER, pass: PASSWORD },
  connectionTimeout: 4000, greetingTimeout: 4000, socketTimeout: 6000, // the customer may be waiting for the next page
});

/** Who gets the emails: the addresses in Settings, or else the address shown on the site. */
export const notifyTo = (settings) => { const list = emailList(settings.notify_email); return list.length ? list : [settings.contact_email]; };

async function send({ subject, text, replyTo }) {
  const practice = paymentMode === 'practice' ? '[Practice] ' : '';
  const sending = mailer.sendMail({
    from: { name: 'Sākav website', address: USER }, to: notifyTo(await getSettings()), replyTo,
    subject: practice + subject, text,
  });
  // A mail server that answers very slowly counts as failed, so the customer's page is not held up.
  let timer;
  const tooSlow = new Promise((_, no) => { timer = setTimeout(() => no(new Error('took too long')), 8000); });
  try { await Promise.race([sending, tooSlow]); } finally { clearTimeout(timer); sending.catch(() => {}); }
}

/** Claims the row first, so the customer's browser and Razorpay's webhook together send one email, not two. */
async function sendOnce(table, id, compose) {
  if (!mailReady) return false;
  try {
    const mine = await run(`UPDATE ${table} SET notified_at = ? WHERE id = ? AND notified_at IS NULL`, nowSql(), id);
    if (mine.changes !== 1) return false;
    try {
      await send(await compose(id));
      return true;
    } catch (err) {
      await run(`UPDATE ${table} SET notified_at = NULL WHERE id = ?`, id);
      throw err;
    }
  } catch (err) {
    console.error(`Email about ${table} ${id} was not sent: ${err.code || err.message}`);
    return false;
  }
}

async function orderEmail(id) {
  const o = await getOrder(id);
  const refund = o.status === 'refund_due';
  return {
    subject: refund ? `Refund needed: order ${o.order_no}, ${rupees(o.total_paise)}` : `New order ${o.order_no}: ${rupees(o.total_paise)}`,
    text: [
      refund ? 'This order was paid after its items had sold out. Please refund it from the Razorpay dashboard.' : 'A new order has been paid for.',
      '', `${o.order_no} from ${o.name}, ${o.city}`,
      ...o.items.map((i) => `- ${i.product_name} (${i.unit}) x ${i.qty}`),
      `Total: ${rupees(o.total_paise)}, with ${o.delivery_paise ? rupees(o.delivery_paise) : 'free'} delivery`,
      ...(o.notes ? ['', `Their note: ${o.notes}`] : []),
      '', `See the address and phone number in Farm admin: ${SITE}/admin/orders/${o.id}`,
    ].join('\n'),
  };
}

async function questionEmail(id) {
  const q = await one('SELECT * FROM questions WHERE id = ?', id);
  return {
    subject: `Question about ${q.product_name}`,
    replyTo: q.email || undefined,
    text: [
      `${q.name} asked about ${q.product_name}:`, '', q.message, '',
      ...(q.phone ? [`Mobile: ${q.phone}`] : []), ...(q.email ? [`Email: ${q.email} (press Reply to answer)`] : []),
      '', `All questions are in Farm admin: ${SITE}/admin/questions`,
    ].join('\n'),
  };
}

async function reviewEmail(id) {
  const v = await one('SELECT * FROM reviews WHERE id = ?', id);
  return {
    subject: `New review from ${v.name}`,
    text: [
      `${v.name}${v.about ? ` (${v.about})` : ''} wrote:`, '', v.quote, '',
      `It is not on the site yet. To show it, or not, open Farm admin: ${SITE}/admin/reviews`,
    ].join('\n'),
  };
}

/** After a payment. Does nothing for an order that is not paid, or that the farm has been told about. */
export const tellFarmAboutOrder = async (order) => (['paid', 'refund_due'].includes(order?.status) ? sendOnce('orders', order.id, orderEmail) : false);
export const tellFarmAboutQuestion = (id) => sendOnce('questions', id, questionEmail);
export const tellFarmAboutReview = (id) => sendOnce('reviews', id, reviewEmail);

/** Tries again with emails from the last day that did not go out. Returns how many went. */
export async function sendWaiting() {
  if (!mailReady) return 0;
  await ensurePages();
  const since = nowSql(-24 * 60);
  const orders = await all("SELECT id FROM orders WHERE notified_at IS NULL AND paid_at >= ? AND status IN ('paid', 'refund_due') ORDER BY id LIMIT 5", since);
  const questions = await all('SELECT id FROM questions WHERE notified_at IS NULL AND created_at >= ? ORDER BY id LIMIT 5', since);
  const reviews = await all('SELECT id FROM reviews WHERE waiting = 1 AND notified_at IS NULL AND created_at >= ? ORDER BY id LIMIT 5', since);
  const waiting = [...orders.map((o) => ['orders', o.id, orderEmail]), ...questions.map((q) => ['questions', q.id, questionEmail]), ...reviews.map((v) => ['reviews', v.id, reviewEmail])];
  const stopAt = Date.now() + 12_000; // the timed job may run for 30 seconds at most; the rest go next time
  let n = 0;
  for (const w of waiting) if (Date.now() < stopAt && await sendOnce(...w)) n++;
  return n;
}

/** For the button in Settings. Returns what went wrong in plain words, or null. */
export async function sendTest() {
  if (!mailReady) return 'Emails are not switched on yet.';
  try {
    await send({ subject: 'Test email from the website', text: `It works. New orders, questions and reviews will come to this address.\n\n${SITE}/admin` });
    return null;
  } catch (err) {
    console.error(`Test email was not sent: ${err.code || err.message}`);
    return err.code === 'EAUTH' ? `Gmail did not accept the app password. Please check it in Netlify. It has to be made in the farm's own Gmail account, ${USER}.` : 'The email could not be sent just now. Please try again in a few minutes.';
  }
}
