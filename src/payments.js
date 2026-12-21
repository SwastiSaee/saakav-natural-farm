// Razorpay integration (https://razorpay.com/docs/payments/payment-gateway/web-integration/standard/).
// With no keys set, and outside production, the site uses a "practice payment" button
// so the whole flow can be tried without a Razorpay account.
import crypto from 'node:crypto';

const KEY_ID = process.env.RAZORPAY_KEY_ID || '';
const KEY_SECRET = process.env.RAZORPAY_KEY_SECRET || '';
const WEBHOOK_SECRET = process.env.RAZORPAY_WEBHOOK_SECRET || '';

export const paymentMode = KEY_ID && KEY_SECRET ? 'razorpay' : 'practice';
export const razorpayKeyId = KEY_ID;
export const isTestKey = KEY_ID.startsWith('rzp_test_');

// Online, practice payments are refused unless ALLOW_PRACTICE_PAYMENTS=1 is set on purpose,
// for a trial copy of the site before Razorpay is ready. The site then says so on every page.
export const practiceOnline = paymentMode === 'practice' && process.env.NODE_ENV === 'production';
if (practiceOnline && process.env.ALLOW_PRACTICE_PAYMENTS !== '1') {
  throw new Error('RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET must be set in production (or ALLOW_PRACTICE_PAYMENTS=1 for a trial site)');
}

export async function createRazorpayOrder(order) {
  const res = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Basic ' + Buffer.from(`${KEY_ID}:${KEY_SECRET}`).toString('base64'),
    },
    body: JSON.stringify({
      amount: order.total_paise,
      currency: 'INR',
      receipt: order.order_no,
      notes: { order_id: String(order.id) },
    }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Razorpay order failed: ${body?.error?.description || res.status}`);
  return body; // { id: 'order_...', amount, currency, ... }
}

function safeEqualHex(a, b) {
  const ab = Buffer.from(String(a), 'utf8');
  const bb = Buffer.from(String(b), 'utf8');
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
}

/** Checks the signature Razorpay Checkout returns to the browser. */
export function verifyPaymentSignature(rzpOrderId, paymentId, signature) {
  if (!KEY_SECRET || !rzpOrderId || !paymentId || !signature) return false;
  const expected = crypto.createHmac('sha256', KEY_SECRET).update(`${rzpOrderId}|${paymentId}`).digest('hex');
  return safeEqualHex(expected, signature);
}

/** Checks a webhook call really came from Razorpay. rawBody must be the exact bytes received. */
export function verifyWebhook(rawBody, signature) {
  if (!WEBHOOK_SECRET || !signature) return false;
  const expected = crypto.createHmac('sha256', WEBHOOK_SECRET).update(rawBody).digest('hex');
  return safeEqualHex(expected, signature);
}
export const webhookConfigured = !!WEBHOOK_SECRET;
