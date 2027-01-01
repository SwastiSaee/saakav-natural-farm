// Products, customers, admins and settings. Order logic is in orders.js.
// The SQL runs on SQLite locally and Postgres (Supabase) online: see dbclient.js.
import { one, all, run, tx, nowSql } from './dbclient.js';

// title is for search results; inTitle is added to a product's name there when the name does not say it.
export const CATEGORIES = [
  { key: 'processed', label: 'From the farm kitchen', short: 'Processed', title: 'Farm-made powders, flours and dried foods', blurb: 'Dried, powdered and milled on the farm in small batches.' },
  { key: 'seasonal', label: 'Seasonal produce', short: 'Seasonal', title: 'Seasonal farm produce', blurb: 'Fresh from the fields when it is ready.' },
  {
    key: 'seeds', label: 'Seeds', short: 'Seeds', title: 'Seeds for home gardens', inTitle: 'Seeds',
    blurb: 'Reliable seeds from our own crops, grown, saved and stored on the farm without any chemicals.',
    bulk: 'They are all meant for home growing and gardening. If you want to buy in bulk, please contact us separately at',
    parcelLine: true, // say how many packets go for one delivery charge
    groups: [
      { key: 'pulses', label: 'Pulses and peas' },
      { key: 'climbers', label: 'Climbing beans' },
      { key: 'vegetables', label: 'Vegetables' },
      { key: 'greens', label: 'Leafy greens' },
      { key: 'grains', label: 'Grains and oilseeds' },
      { key: 'flowers', label: 'Flowers and herbs' },
    ],
  },
  { key: 'crochet', label: 'Crochet', short: 'Crochet', title: 'Handmade crochet', inTitle: 'Crochet', blurb: 'Woven with love by Pallavi and Swasti. Most pieces are one of a kind.' },
];
export const categoryKeys = CATEGORIES.map((c) => c.key);
/** A section's products in its groups, in order; whatever has no group comes last. */
export function inGroups(category, products) {
  if (!category.groups) return [{ products }];
  const known = new Set(category.groups.map((g) => g.key));
  return [...category.groups.map((g) => ({ ...g, products: products.filter((p) => p.subgroup === g.key) })),
    { key: 'other', label: `Other ${category.label.toLowerCase()}`, products: products.filter((p) => !known.has(p.subgroup)) }]
    .filter((g) => g.products.length);
}

// ---------- settings ----------
const SETTING_DEFAULTS = {
  delivery_paise: '0',            // flat delivery charge
  free_delivery_above_paise: '0', // 0 = never free
  delivery_mode: 'flat',          // or 'weight': by weight and pincode, see delivery.js
  farm_pincode: '',               // where parcels are posted from; only the farm sees it
  packing_g: '100',               // the box and packing, added to every parcel
  postage_gst: '18',              // percent
  delivery_rates: '',             // JSON; empty = the India Post rates in delivery.js
  shop_notice: '',                // short message shown at the top of the shop
  contact_email: 'saakavnaturalfarm@gmail.com',
  notify_email: '',               // who gets emails about orders and questions; empty = contact_email
  google_code: '',                // from Google Search Console, to show that the site is the farm's
  fssai_no: '',                   // 14-digit FSSAI registration/licence number; shown on the site once set
};
/** All settings at once (one query per page). */
export async function getSettings() {
  const rows = await all('SELECT key, value FROM settings');
  return { ...SETTING_DEFAULTS, ...Object.fromEntries(rows.map((r) => [r.key, r.value])) };
}
export async function getSetting(key) {
  const row = await one('SELECT value FROM settings WHERE key = ?', key);
  return row ? row.value : SETTING_DEFAULTS[key];
}
export async function setSetting(key, value) {
  await run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', key, String(value));
}

// ---------- products ----------
const CAT_ORDER = `CASE category ${categoryKeys.map((k, i) => `WHEN '${k}' THEN ${i}`).join(' ')} ELSE 9 END`;
export const listShopProducts = (category) => category
  ? all('SELECT * FROM products WHERE active = 1 AND category = ? ORDER BY sort, name', category)
  : all(`SELECT * FROM products WHERE active = 1 ORDER BY ${CAT_ORDER}, sort, name`);
export const listAllProducts = () =>
  all(`SELECT * FROM products ORDER BY active DESC, ${CAT_ORDER}, sort, name`);
export const getProduct = (id) => one('SELECT * FROM products WHERE id = ?', id);
export const getProductsByIds = async (ids) =>
  ids.length ? all(`SELECT * FROM products WHERE id IN (${ids.map(() => '?').join(',')})`, ...ids) : [];

export function createProduct(p) {
  return tx(async () => {
    const { id } = await one(
      `INSERT INTO products (name, name_local, description, unit, price_paise, stock, active, image, sort, category, enquire_only, weight_g, details, subgroup)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
      p.name, p.name_local || null, p.description || '', p.unit, p.price_paise || 0, p.stock || 0,
      p.active ? 1 : 0, p.image || null, p.sort || 0, p.category || 'processed', p.enquire_only ? 1 : 0, p.weight_g || null, p.details || null, p.subgroup || null
    );
    if (p.stock) await run('INSERT INTO stock_log (product_id, change, stock_after, reason, created_at) VALUES (?, ?, ?, ?, ?)', id, p.stock, p.stock, 'manual', nowSql());
    return id;
  });
}

export async function updateProduct(id, p) {
  await run(
    `UPDATE products SET name = ?, name_local = ?, description = ?, unit = ?, price_paise = ?, active = ?,
       image = COALESCE(?, image), sort = ?, category = ?, enquire_only = ?, weight_g = ?, details = ?, subgroup = ?, updated_at = ? WHERE id = ?`,
    p.name, p.name_local || null, p.description || '', p.unit, p.price_paise || 0, p.active ? 1 : 0,
    p.image || null, p.sort || 0, p.category || 'processed', p.enquire_only ? 1 : 0, p.weight_g || null, p.details || null, p.subgroup || null, nowSql(), id
  );
}

/** Admin sets stock to an exact number (what they counted). */
export function setStock(id, newStock) {
  return tx(async () => {
    const cur = await one('SELECT stock FROM products WHERE id = ?', id);
    if (!cur) throw new Error('Product not found');
    const change = newStock - cur.stock;
    if (change === 0) return;
    await run('UPDATE products SET stock = ?, updated_at = ? WHERE id = ?', newStock, nowSql(), id);
    await run('INSERT INTO stock_log (product_id, change, stock_after, reason, created_at) VALUES (?, ?, ?, ?, ?)', id, change, newStock, 'manual', nowSql());
  });
}

export const stockHistory = (productId, limit = 20) =>
  all(`SELECT l.*, o.order_no FROM stock_log l LEFT JOIN orders o ON o.id = l.order_id
       WHERE l.product_id = ? ORDER BY l.id DESC LIMIT ?`, productId, limit);

// ---------- customers ----------
export const getCustomer = (id) => one('SELECT * FROM customers WHERE id = ?', id);
export const getCustomerByPhone = (phone) => one('SELECT * FROM customers WHERE phone = ?', phone);
export async function createCustomer(c) {
  const { id } = await one(
    'INSERT INTO customers (name, phone, email, password_hash, created_at) VALUES (?, ?, ?, ?, ?) RETURNING id',
    c.name, c.phone, c.email || null, c.password_hash, nowSql()
  );
  return id;
}
export async function saveCustomerAddress(id, a) {
  await run('UPDATE customers SET name = ?, email = ?, address_line = ?, city = ?, pincode = ? WHERE id = ?',
    a.name, a.email || null, a.address_line, a.city, a.pincode, id);
}

// ---------- admins ----------
export const getAdminByUsername = (u) => one('SELECT * FROM admins WHERE username = ?', u);
export const getAdminById = (id) => one('SELECT * FROM admins WHERE id = ?', id);
// Ties a sign-in to the admin's current password: changing the password signs out every session.
export const adminSessionKey = (a) => String(a.password_hash).slice(-16);
export async function upsertAdmin(username, password_hash) {
  await run('INSERT INTO admins (username, password_hash) VALUES (?, ?) ON CONFLICT (username) DO UPDATE SET password_hash = excluded.password_hash',
    username, password_hash);
}
