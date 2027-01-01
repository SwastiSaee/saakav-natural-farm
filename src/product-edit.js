// Checking and saving what the farm types about products: one at a time on the product's own page,
// or many at once in the list (public/js/editor/products.js).
import { CATEGORIES, getProduct, updateProduct, setStock } from './db.js';
import { deliverySettings, productGrams } from './delivery.js';
import { safeImageUrl } from './site.js';
import { toPaise, trimmed } from './util.js';

/** The form sends "seeds/greens": the section, and the group inside it when there is one. */
function readSection(value) {
  const [key, group] = String(value ?? '').split('/');
  const category = CATEGORIES.find((c) => c.key === key) || CATEGORIES[0];
  return { category: category.key, subgroup: category.groups?.some((g) => g.key === group) ? group : null };
}

export function readProduct(body, settings) {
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
  if (body.stock !== undefined && (String(body.stock).trim() === '' || !Number.isInteger(p.stock) || p.stock < 0)) errors.stock = 'Stock must be 0 or more';
  return { p, errors };
}

/** A saved product the way the forms show it. */
export const asTyped = (p) => ({
  name: p.name, name_local: p.name_local || '', description: p.description || '', details: p.details || '', unit: p.unit,
  price: p.price_paise ? String(p.price_paise / 100) : '', sort: String(p.sort || 0), weight_g: p.weight_g ? String(p.weight_g) : '',
  category: p.category + (p.subgroup ? '/' + p.subgroup : ''), enquire_only: p.enquire_only ? '1' : '', active: p.active ? '1' : '',
});
const FIELDS = ['name', 'name_local', 'description', 'details', 'unit', 'price', 'sort', 'weight_g', 'category', 'enquire_only', 'active'];

/**
 * rows: [{ id, set: { price: '30', image: '/photos/…' } }] with only what was changed. The rest is read afresh,
 * so stock sold meanwhile, or a change someone else made, is not undone. Good rows are saved even if others have mistakes.
 */
export async function saveProducts(rows, settings) {
  const saved = [];
  const problems = {};
  for (const { id, set = {} } of (Array.isArray(rows) ? rows : []).slice(0, 100)) {
    const now = await getProduct(Number(id));
    if (!now) { problems[id] = { name: 'This product no longer exists' }; continue; }
    const typed = { ...asTyped(now), ...(set.stock !== undefined ? { stock: set.stock } : {}) };
    for (const k of FIELDS) if (set[k] !== undefined) typed[k] = set[k];
    const { p, errors } = readProduct(typed, settings);
    if (Object.keys(errors).length) { problems[id] = errors; continue; }
    await updateProduct(now.id, { ...p, image: safeImageUrl(set.image) });
    if (set.stock !== undefined) await setStock(now.id, p.stock);
    saved.push(now.id);
  }
  return { saved, problems };
}
