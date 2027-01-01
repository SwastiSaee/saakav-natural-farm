// Small helpers shared by routes and views.

export const rupees = (paise) =>
  '₹' + (paise / 100).toLocaleString('en-IN', { minimumFractionDigits: paise % 100 ? 2 : 0, maximumFractionDigits: 2 });

export const toPaise = (rupeeString) => {
  const n = Number(String(rupeeString).replace(/[,₹\s]/g, ''));
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : NaN;
};

// The database stores UTC; the farm thinks in India time (UTC+5:30, no DST).
const IST_MS = 330 * 60 * 1000;

/** '2026-12-21 10:40:22' (UTC) -> '21 Dec 2026, 4:10 pm' */
export function istDisplay(utcSql, withTime = true) {
  if (!utcSql) return '';
  const d = new Date(utcSql.replace(' ', 'T') + 'Z');
  return d.toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric',
    ...(withTime ? { hour: 'numeric', minute: '2-digit' } : {}),
  });
}

/** IST calendar date 'YYYY-MM-DD' -> UTC sql timestamp for the start of that IST day. */
export function istDayStartUtc(ymd) {
  const d = new Date(ymd + 'T00:00:00Z');
  return sqlTs(new Date(d.getTime() - IST_MS));
}

export function addDays(ymd, n) {
  const d = new Date(ymd + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export const todayIst = () => new Date(Date.now() + IST_MS).toISOString().slice(0, 10);

const sqlTs = (d) => d.toISOString().slice(0, 19).replace('T', ' ');

/** Named report periods, as inclusive IST dates. */
export function presetRange(name) {
  const today = todayIst();
  const [y, m] = today.split('-').map(Number);
  const firstOf = (yy, mm) => `${yy}-${String(mm).padStart(2, '0')}-01`;
  switch (name) {
    case 'this-month': return { from: firstOf(y, m), to: today };
    case 'last-month': {
      const [py, pm] = m === 1 ? [y - 1, 12] : [y, m - 1];
      return { from: firstOf(py, pm), to: addDays(firstOf(y, m), -1) };
    }
    case 'last-3-months': {
      const d = new Date(Date.UTC(y, m - 1 - 3, 1));
      return { from: d.toISOString().slice(0, 10), to: addDays(firstOf(y, m), -1) };
    }
    case 'this-year': return { from: `${y}-01-01`, to: today };
    case 'last-year': return { from: `${y - 1}-01-01`, to: `${y - 1}-12-31` };
    default: return { from: firstOf(y, m), to: today };
  }
}

/** The site's public address. Netlify sets URL, and changes it if the farm gets its own domain. */
export const SITE = (process.env.URL || 'https://saakav-natural-farm.netlify.app').replace(/\/$/, '');

// ---------- validation ----------
export const cleanPhone = (s) => {
  let d = String(s || '').replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return /^[6-9]\d{9}$/.test(d) ? d : null;
};
export const validPincode = (s) => /^[1-9]\d{5}$/.test(String(s || '').trim());
export const validEmail = (s) => !s || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
/** 'a@b.in, c@d.in' -> ['a@b.in', 'c@d.in'] */
export const emailList = (s) => String(s || '').split(/[\s,;]+/).filter(Boolean);
export const trimmed = (s, max = 500) => String(s ?? '').trim().slice(0, max);

export const STATUS_LABELS = {
  awaiting_payment: 'Awaiting payment',
  paid: 'New: to pack',
  packed: 'Packed',
  dispatched: 'Dispatched',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
  expired: 'Not paid',
  refund_due: 'Refund due',
};

export function csvEscape(v) {
  const s = v == null ? '' : String(v);
  // Prefix cells that spreadsheets would treat as formulas.
  const safe = /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
  return /[",\n\r]/.test(safe) ? '"' + safe.replace(/"/g, '""') + '"' : safe;
}

// Wording customers see (STATUS_LABELS is the farm's wording).
export const CUSTOMER_STATUS = {
  awaiting_payment: 'Waiting for payment',
  paid: 'Paid · being packed',
  packed: 'Packed',
  dispatched: 'On its way',
  delivered: 'Delivered',
  cancelled: 'Cancelled',
  expired: 'Not paid',
  refund_due: 'Being refunded',
};

// ---------- a product's "Nutrition and recipes" ----------
const esc = (s) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
/** Plain text for the web: an address starting with https:// becomes a link that shows only the site's name. */
const withLinks = (s) => s.split(/(https?:\/\/[^\s<>"]*[^\s<>".,;:)])/).map((part, i) => {
  if (i % 2 === 0) return esc(part);
  const host = URL.canParse(part) ? new URL(part).host : part;
  return `<a href="${esc(part)}" target="_blank" rel="noopener">${esc(host)}</a>`;
}).join('');

/**
 * The farm types it as plain text: a line ending in ":" is a heading, lines starting with "-" are a
 * list, anything else is a paragraph. A list of "name: number" lines is shown as two columns.
 */
export function notesHtml(text) {
  const out = [];
  let list = [];
  const endList = () => {
    if (!list.length) return;
    const facts = list.every((l) => /^[^:]+: (about )?\d/.test(l));
    out.push(`<ul${facts ? ' class="facts"' : ''}>${list.map((l) => {
      const [, name, rest] = l.match(/^([^:]{1,60}): (.+)$/) || [];
      if (!name) return `<li>${withLinks(l)}</li>`;
      return facts ? `<li><span>${esc(name)}</span> <span>${withLinks(rest)}</span></li>` : `<li><strong>${esc(name)}:</strong> ${withLinks(rest)}</li>`;
    }).join('')}</ul>`);
    list = [];
  };
  for (const line of String(text || '').split('\n').map((l) => l.trim())) {
    if (/^[-•*]\s*\S/.test(line)) { list.push(line.replace(/^[-•*]\s*/, '')); continue; }
    endList();
    if (line) out.push(line.endsWith(':') ? `<h4>${esc(line.slice(0, -1))}</h4>` : `<p>${withLinks(line)}</p>`);
  }
  endList();
  return out.join('');
}
