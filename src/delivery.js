// What delivery costs. The farm picks one of two ways in Admin -> Settings:
//   flat:   every order pays the same;
//   weight: by what the parcel weighs and how far it goes, like the post office counter.
//
// India Post does not charge parcels by the kilometre but by zone, and the two pincodes give the
// zone. Its rules, as used here:
//   local: the same pincode as the farm      state: the same state
//   zone:  the same first digit, which is India Post's postal zone      other: anywhere else
// (India Post also charges the "zone" rate between two metro cities. The farm is not in one.)
import { stateOf } from './pincodes.js';
import { validPincode } from './util.js';

export const ZONES = [
  { key: 'local', label: 'Same pincode' },
  { key: 'state', label: 'Same state' },
  { key: 'zone', label: 'Nearby states' },
  { key: 'other', label: 'Rest of India' },
];
/** The heaviest parcel, in grams, for each row of the rates. One more row is for each extra kg. */
export const SLABS = [500, 1000, 1500, 2000, 3000, 4000, 5000];

// Speed Post Parcel, retail, in rupees before GST, from 1 August 2026 (Gazette S.O. 4241(E)).
// Only the starting point: the farm changes the rates in Settings.
const INDIA_POST_RATES = [
  [28, 76, 82, 90],
  [48, 101, 137, 143],
  [60, 130, 182, 228],
  [87, 178, 254, 319],
  [116, 243, 355, 450],
  [145, 298, 441, 560],
  [174, 361, 539, 686],
  [35, 60, 95, 120],
];

export const validRates = (t) => Array.isArray(t) && t.length === SLABS.length + 1
  && t.every((row) => Array.isArray(row) && row.length === ZONES.length && row.every((n) => Number.isFinite(n) && n >= 0));

function readRates(json) {
  try {
    const t = JSON.parse(json);
    if (validRates(t)) return t;
  } catch { /* nothing saved yet */ }
  return INDIA_POST_RATES;
}

/** The delivery settings, from the settings table's text values. */
export const deliverySettings = (s) => ({
  byWeight: s.delivery_mode === 'weight',
  flat: Number(s.delivery_paise) || 0,
  freeAbove: Number(s.free_delivery_above_paise) || 0,
  from: s.farm_pincode,
  packing: Number(s.packing_g) || 0,
  gst: Number(s.postage_gst) || 0,
  rates: readRates(s.delivery_rates),
});

/** '50 g' -> 50, '1.5 kg' -> 1500. null when it does not plainly start with a weight ('1 packet', '2 x 50 g'). */
export function unitGrams(unit) {
  const m = /^\s*(\d+(?:\.\d+)?)\s*(kgs?|kilos?|g|gms?|grams?)\b/i.exec(unit || '');
  return m ? Math.round(Number(m[1]) * (/^k/i.test(m[2]) ? 1000 : 1)) || null : null;
}
/** What one unit of a product weighs: the weight the farm typed, or else the one in "Sold per". */
export const productGrams = (p) => p.weight_g || unitGrams(p.unit);

export function zoneOf(from, to) {
  if (from === to) return 'local';
  const state = stateOf(to);
  if (state && state === stateOf(from)) return 'state';
  return from[0] === to[0] ? 'zone' : 'other';
}

/** Postage in paise with GST, rounded up to a whole rupee. */
export function postage(grams, zone, { rates, gst }) {
  const col = ZONES.findIndex((z) => z.key === zone);
  const row = SLABS.findIndex((max) => grams <= max);
  const top = SLABS.length - 1;
  const rupees = row >= 0 ? rates[row][col]
    : rates[top][col] + Math.ceil((grams - SLABS[top]) / 1000) * rates[top + 1][col];
  // toFixed: 50 x 1.18 must not come out as 59.00000000000001 and be rounded up to 60.
  return Math.ceil(Number((rupees * (100 + gst) / 100).toFixed(4))) * 100;
}

/** How many of these, in any mix, still go at the lowest charge for one parcel. 0 = not worth saying. */
export function fitInOneParcel(products, settings) {
  const d = deliverySettings(settings);
  const sold = products.filter((p) => !p.enquire_only);
  if (!d.byWeight || !sold.length) return 0;
  const n = Math.floor((SLABS[0] - d.packing) / Math.max(...sold.map((p) => productGrams(p) || UNKNOWN_GRAMS)));
  return n > 1 ? n : 0;
}

// Settings and the product form make sure every product sold online has a weight. Should one
// slip through, it counts as this much, so that it is never sent for nothing.
const UNKNOWN_GRAMS = 500;

/**
 * Delivery for a basket. lines: [{ p, qty }]; settings: from getSettings().
 * paise is null while the pincode is needed but not known yet.
 * grams (with packing) and zone are only there when delivery goes by weight.
 */
export function quoteDelivery(lines, subtotalPaise, pincode, settings) {
  const d = deliverySettings(settings);
  const free = d.freeAbove > 0 && subtotalPaise >= d.freeAbove;
  if (!d.byWeight) return { paise: free ? 0 : d.flat, grams: null, zone: null };
  const grams = d.packing + lines.reduce((sum, l) => sum + (productGrams(l.p) || UNKNOWN_GRAMS) * l.qty, 0);
  const zone = validPincode(pincode) ? zoneOf(d.from, String(pincode).trim()) : null;
  return { paise: free ? 0 : zone && postage(grams, zone, d), grams, zone };
}
