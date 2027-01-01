// Razorpay calls this server-to-server, so an order is marked paid even if the
// customer closes the browser before returning to the site.
// Set it up in the Razorpay dashboard (Settings -> Webhooks) for the events
// payment.captured and order.paid, with RAZORPAY_WEBHOOK_SECRET as the secret.
// It needs a public URL, so it only works once the site is online.
import express, { Router } from 'express';
import { verifyWebhook } from '../payments.js';
import { getOrderByRazorpayId, markPaid } from '../orders.js';
import { tellFarmAboutOrder } from '../notify.js';

const r = Router();

r.post('/razorpay', express.raw({ type: 'application/json', limit: '100kb' }), async (req, res) => {
  const raw = req.body instanceof Buffer ? req.body : Buffer.alloc(0);
  if (!verifyWebhook(raw, req.get('x-razorpay-signature'))) return res.status(400).send('bad signature');

  let event;
  try { event = JSON.parse(raw.toString('utf8')); } catch { return res.status(400).send('bad json'); }

  const payment = event?.payload?.payment?.entity;
  if (['payment.captured', 'order.paid'].includes(event.event) && payment?.order_id) {
    const order = await getOrderByRazorpayId(payment.order_id);
    if (order && payment.amount === order.total_paise) await tellFarmAboutOrder(await markPaid(order.id, payment.id));
    else if (order) console.error(`Webhook amount mismatch for ${order.order_no}`);
  }
  res.json({ ok: true });
});

export default r;
