// Order and stock logic. Stock is held when the customer goes to pay, and
// released again if they do not pay within HOLD_MINUTES.
//
// Every change that matters is a conditional UPDATE ("... WHERE stock >= ?",
// "... WHERE status = 'awaiting_payment'") and checks how many rows changed, so two
// people buying the last packet at the same moment, or the payment webhook and the
// browser arriving together, cannot both win. This holds on SQLite and on Postgres.
import crypto from 'node:crypto';
import { one, all, run, tx, nowSql } from './dbclient.js';
import { getSettings } from './db.js';

export const HOLD_MINUTES = Number(process.env.ORDER_HOLD_MINUTES || 15);

// Orders that count as real sales in reports.
export const SOLD_STATUSES = ['paid', 'packed', 'dispatched', 'delivered'];
export const ADMIN_SETTABLE = ['paid', 'packed', 'dispatched', 'delivered'];
const placeholders = (arr) => arr.map(() => '?').join(', ');

export class StockError extends Error {
  constructor(problems) {
    super('Some items are no longer available in that quantity');
    this.problems = problems; // [{ product_id, name, wanted, available }]
  }
}

async function logStock(productId, change, reason, orderId) {
  const { stock } = await one('SELECT stock FROM products WHERE id = ?', productId);
  await run('INSERT INTO stock_log (product_id, change, stock_after, reason, order_id, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    productId, change, stock, reason, orderId ?? null, nowSql());
}

/** Take qty from stock only if that many are there. Returns true if it worked. */
async function takeStock(productId, qty) {
  const r = await run('UPDATE products SET stock = stock - ?, updated_at = ? WHERE id = ? AND stock >= ?', qty, nowSql(), productId, qty);
  return r.changes === 1;
}

export async function deliveryFor(subtotalPaise, settings) {
  const s = settings || await getSettings();
  const flat = Number(s.delivery_paise) || 0;
  const freeAbove = Number(s.free_delivery_above_paise) || 0;
  if (freeAbove > 0 && subtotalPaise >= freeAbove) return 0;
  return flat;
}

/**
 * Check stock and hold it for this order. Throws StockError if any item is short.
 * items: [{ product_id, qty }]
 */
export function placeOrder(items, details, customerId = null) {
  return tx(async () => {
    const problems = [];
    const lines = [];
    for (const { product_id, qty } of items) {
      const p = await one('SELECT * FROM products WHERE id = ?', product_id);
      if (!p || !p.active || p.enquire_only) { problems.push({ product_id, name: p?.name ?? 'Removed item', wanted: qty, available: 0 }); continue; }
      if (p.stock < qty) { problems.push({ product_id, name: p.name, wanted: qty, available: p.stock }); continue; }
      lines.push({ p, qty });
    }
    if (problems.length || !lines.length) throw new StockError(problems);

    const subtotal = lines.reduce((s, l) => s + l.p.price_paise * l.qty, 0);
    const delivery = await deliveryFor(subtotal);
    const { id: orderId } = await one(
      `INSERT INTO orders (access_key, customer_id, name, phone, email, address_line, city, pincode, notes,
         subtotal_paise, delivery_paise, total_paise, status, created_at, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'awaiting_payment', ?, ?) RETURNING id`,
      crypto.randomBytes(12).toString('hex'), customerId, details.name, details.phone, details.email || null, details.address_line, details.city,
      details.pincode, details.notes || null, subtotal, delivery, subtotal + delivery, nowSql(), nowSql(HOLD_MINUTES)
    );
    const yymm = new Date().toISOString().slice(2, 7).replace('-', '');
    await run('UPDATE orders SET order_no = ? WHERE id = ?', `SNF-${yymm}-${String(orderId).padStart(4, '0')}`, orderId);

    for (const { p, qty } of lines) {
      // Someone else may have bought it since we looked: the whole order is rolled back.
      if (!(await takeStock(p.id, qty))) {
        const cur = await one('SELECT stock FROM products WHERE id = ?', p.id);
        throw new StockError([{ product_id: p.id, name: p.name, wanted: qty, available: cur?.stock ?? 0 }]);
      }
      await logStock(p.id, -qty, 'order', orderId);
      await run('INSERT INTO order_items (order_id, product_id, product_name, unit, price_paise, qty) VALUES (?, ?, ?, ?, ?, ?)',
        orderId, p.id, p.name, p.unit, p.price_paise, qty);
    }
    return getOrder(orderId);
  });
}

async function restoreStock(orderId, reason) {
  for (const it of await orderItems(orderId)) {
    await run('UPDATE products SET stock = stock + ?, updated_at = ? WHERE id = ?', it.qty, nowSql(), it.product_id);
    await logStock(it.product_id, it.qty, reason, orderId);
  }
}

/** Try to take stock again for an order whose hold had expired. Returns true if it worked. */
async function retakeStock(orderId) {
  const items = await orderItems(orderId);
  const taken = [];
  for (const it of items) {
    if (!(await takeStock(it.product_id, it.qty))) {
      for (const t of taken) await run('UPDATE products SET stock = stock + ? WHERE id = ?', t.qty, t.product_id);
      return false;
    }
    taken.push(it);
  }
  for (const it of items) await logStock(it.product_id, -it.qty, 'payment_late', orderId);
  return true;
}

export async function attachRazorpayOrder(orderId, rzpOrderId) {
  await run('UPDATE orders SET razorpay_order_id = ? WHERE id = ?', rzpOrderId, orderId);
}

/**
 * Record a successful payment. Safe to call twice (browser callback and webhook).
 * Returns the updated order.
 */
export function markPaid(orderId, paymentId) {
  return tx(async () => {
    const o = await one('SELECT * FROM orders WHERE id = ?', orderId);
    if (!o) throw new Error('Order not found');
    const now = nowSql();
    const paid = await run(
      "UPDATE orders SET status = 'paid', razorpay_payment_id = ?, paid_at = ? WHERE id = ? AND status = 'awaiting_payment'",
      paymentId, now, orderId
    );
    if (paid.changes === 1) return getOrder(orderId);

    // Paid after the stock hold ran out (or after the customer pressed cancel). Claim the
    // order first so a second call does nothing, then take the stock again if it is still
    // there; otherwise flag it so the farm refunds the customer.
    const claimed = await run(
      "UPDATE orders SET razorpay_payment_id = ?, paid_at = ? WHERE id = ? AND status IN ('expired', 'cancelled') AND paid_at IS NULL",
      paymentId, now, orderId
    );
    if (claimed.changes === 1) {
      const ok = await retakeStock(orderId);
      await run(`UPDATE orders SET status = ?, admin_note = COALESCE(admin_note || ' ', '') || ? WHERE id = ?`,
        ok ? 'paid' : 'refund_due',
        ok ? 'Paid after the hold expired; stock was still available.' : 'Paid after the hold expired and stock ran out: refund this payment.',
        orderId);
    }
    return getOrder(orderId);
  });
}

/** Give one unpaid order's stock back, if it is still waiting for payment. */
function releaseHold(orderId) {
  return tx(async () => {
    const r = await run("UPDATE orders SET status = 'expired' WHERE id = ? AND status = 'awaiting_payment'", orderId);
    if (r.changes === 1) await restoreStock(orderId, 'order_expired');
    return r.changes === 1;
  });
}

/** Release stock held by orders nobody paid for. Cheap; called before pages that show stock. */
export async function expireStaleOrders() {
  const stale = await all("SELECT id FROM orders WHERE status = 'awaiting_payment' AND expires_at < ?", nowSql());
  let n = 0;
  for (const o of stale) if (await releaseHold(o.id)) n++;
  return n;
}

/** Customer gave up on paying: release the hold straight away. */
export async function abandonOrder(orderId) {
  await releaseHold(orderId);
}

export function cancelOrder(orderId, note) {
  return tx(async () => {
    const o = await one('SELECT * FROM orders WHERE id = ?', orderId);
    if (!o) throw new Error('Order not found');
    if (['cancelled', 'expired'].includes(o.status)) return getOrder(orderId);
    const wasPaid = !!o.paid_at;
    const text = [note, wasPaid ? 'Cancelled after payment: refund from the Razorpay dashboard.' : null].filter(Boolean).join(' ');
    const r = await run(
      `UPDATE orders SET status = 'cancelled', admin_note = TRIM(COALESCE(admin_note, '') || ' ' || ?) WHERE id = ? AND status = ?`,
      text, orderId, o.status
    );
    if (r.changes === 1 && o.status !== 'refund_due') await restoreStock(orderId, 'order_cancelled');
    return getOrder(orderId);
  });
}

export async function setOrderStatus(orderId, status) {
  if (!ADMIN_SETTABLE.includes(status)) throw new Error('Not allowed');
  const r = await run(`UPDATE orders SET status = ? WHERE id = ? AND status IN (${placeholders(SOLD_STATUSES)})`,
    status, orderId, ...SOLD_STATUSES);
  if (r.changes !== 1) throw new Error('Only paid orders can move along');
}

export async function setAdminNote(orderId, note) {
  await run('UPDATE orders SET admin_note = ? WHERE id = ?', note || null, orderId);
}

// ---------- reads ----------
export const orderItems = (orderId) => all('SELECT * FROM order_items WHERE order_id = ? ORDER BY id', orderId);

/** Load the items of many orders with a few queries instead of one per order. */
async function withItems(orders) {
  const byOrder = new Map(orders.map((o) => [o.id, (o.items = [])]));
  const ids = [...byOrder.keys()];
  for (let i = 0; i < ids.length; i += 500) {
    const chunk = ids.slice(i, i + 500);
    const items = await all(`SELECT * FROM order_items WHERE order_id IN (${placeholders(chunk)}) ORDER BY id`, ...chunk);
    for (const it of items) byOrder.get(it.order_id).push(it);
  }
  return orders;
}

export async function getOrder(id) {
  const o = await one('SELECT * FROM orders WHERE id = ?', id);
  if (o) o.items = await orderItems(o.id);
  return o;
}
export async function getOrderByRazorpayId(rzpOrderId) {
  const o = await one('SELECT * FROM orders WHERE razorpay_order_id = ?', rzpOrderId);
  if (o) o.items = await orderItems(o.id);
  return o;
}

export async function customerOrders(customerId) {
  return withItems(await all(`SELECT * FROM orders WHERE customer_id = ? AND status NOT IN ('awaiting_payment', 'expired')
                      ORDER BY id DESC`, customerId));
}

/**
 * Orders for the admin list and reports. fromUtc/toUtc are 'YYYY-MM-DD HH:MM:SS' in UTC (to is exclusive).
 * status: 'sold' (paid onwards), 'open', 'all', or a single status.
 */
export async function findOrders({ fromUtc, toUtc, status = 'sold', q, limit = 500 } = {}) {
  const where = [];
  const p = [];
  if (fromUtc) { where.push('o.created_at >= ?'); p.push(fromUtc); }
  if (toUtc) { where.push('o.created_at < ?'); p.push(toUtc); }
  if (status === 'sold') { where.push(`o.status IN (${placeholders(SOLD_STATUSES)})`); p.push(...SOLD_STATUSES); }
  else if (status === 'open') where.push("o.status IN ('paid', 'packed', 'refund_due')");
  else if (status && status !== 'all') { where.push('o.status = ?'); p.push(status); }
  if (q) {
    where.push('(LOWER(o.order_no) LIKE ? OR LOWER(o.name) LIKE ? OR o.phone LIKE ? OR o.pincode LIKE ?)');
    const like = `%${String(q).toLowerCase()}%`;
    p.push(like, like, like, like);
  }
  const sql = `SELECT o.* FROM orders o ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY o.id DESC LIMIT ?`;
  return withItems(await all(sql, ...p, limit));
}

export function salesByProduct(fromUtc, toUtc) {
  return all(
    `SELECT i.product_id, i.product_name, i.unit, CAST(SUM(i.qty) AS INTEGER) AS qty,
            CAST(SUM(i.qty * i.price_paise) AS INTEGER) AS amount_paise
     FROM order_items i JOIN orders o ON o.id = i.order_id
     WHERE o.created_at >= ? AND o.created_at < ? AND o.status IN (${placeholders(SOLD_STATUSES)})
     GROUP BY i.product_id, i.product_name, i.unit ORDER BY amount_paise DESC`,
    fromUtc, toUtc, ...SOLD_STATUSES
  );
}

export function dashboardCounts() {
  const count = (s) => `CAST(COALESCE(SUM(CASE WHEN status = '${s}' THEN 1 ELSE 0 END), 0) AS INTEGER)`;
  return one(`SELECT ${count('paid')} AS to_pack, ${count('packed')} AS to_dispatch,
      ${count('refund_due')} AS refund_due, ${count('awaiting_payment')} AS awaiting FROM orders`);
}

/**
 * When a guest signs in or registers, link the orders this same browser just placed
 * (same phone number) to their account, so they show up under "Your orders".
 */
export async function claimGuestOrders(orderIds, customerId, phone) {
  for (const id of orderIds || []) {
    await run('UPDATE orders SET customer_id = ? WHERE id = ? AND customer_id IS NULL AND phone = ?', customerId, id, phone);
  }
}
