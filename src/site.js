// Cleaning what admins write, and the journal. (The website's pages are in pages.js.)
// Journal entries live in the posts table; the original ones are copied in by the setup script.
import { parse, NodeType } from 'node-html-parser';
import { one, all, run, nowSql } from './dbclient.js';

// ---------- cleaning what admins save ----------
const BLOCK_TAGS = new Set(['p', 'h1', 'h2', 'h3', 'h4', 'ul', 'ol', 'li', 'blockquote', 'figure', 'figcaption', 'div', 'hr', 'footer']);
const INLINE_TAGS = new Set(['strong', 'b', 'em', 'i', 'u', 'a', 'span', 'small', 'br', 'img', 'time']);
const DROP_WITH_CONTENT = new Set(['script', 'style', 'iframe', 'object', 'embed', 'template', 'noscript', 'svg', 'math', 'form', 'input', 'button', 'select', 'textarea', 'head', 'title', 'meta', 'link']);
const VOID = new Set(['br', 'hr', 'img']);
const CLASSES = new Set([
  'lead', 'muted', 'small-text', 'aka', 'marathi', 'big-link', 'section-title', 'pair', 'inline-photo', 'contact-email',
  'ta-center', 'ta-right', 'c-leaf', 'c-soil', 'c-red', 'c-muted', // alignment and colours from the text toolbar
]);

const escText = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escAttr = (s) => escText(s).replace(/"/g, '&quot;');

export const safeHref = (h) => {
  h = String(h || '').trim();
  if (/^(https?:|mailto:|tel:)/i.test(h)) return h;
  if (/^[/#?]/.test(h) && !h.startsWith('//')) return h;
  return null;
};
export const safeImageUrl = (u) => {
  u = String(u || '').trim();
  if (/^\/(images|photos|uploads)\/[\w./-]+$/.test(u) && !u.includes('..')) return u;
  if (/^https:\/\/[\w.-]+\/[\w./%-]*$/.test(u)) return u;
  return null;
};

function cleanNode(node, inlineOnly) {
  if (node.nodeType === NodeType.TEXT_NODE) return escText(node.text);
  if (node.nodeType !== NodeType.ELEMENT_NODE) return '';
  const tag = (node.rawTagName || '').toLowerCase();
  if (DROP_WITH_CONTENT.has(tag)) return '';
  const inner = () => node.childNodes.map((c) => cleanNode(c, inlineOnly)).join('');
  const allowed = INLINE_TAGS.has(tag) || (!inlineOnly && BLOCK_TAGS.has(tag));
  if (!allowed) return inner(); // unknown wrapper: keep its text, drop the tag

  const attrs = [];
  const cls = String(node.getAttribute('class') || '').split(/\s+/).filter((c) => CLASSES.has(c));
  if (cls.length) attrs.push(`class="${cls.join(' ')}"`);
  const lang = node.getAttribute('lang');
  if (lang && /^[a-z]{2,3}(-[A-Za-z]{2,4})?$/.test(lang)) attrs.push(`lang="${lang}"`);
  if (tag === 'a') {
    const href = safeHref(node.getAttribute('href'));
    if (!href) return inner();
    attrs.push(`href="${escAttr(href)}"`);
    if (/^https?:/i.test(href)) attrs.push('rel="noopener"');
  }
  if (tag === 'img') {
    const src = safeImageUrl(node.getAttribute('src'));
    if (!src) return '';
    attrs.push(`src="${escAttr(src)}"`, `alt="${escAttr(node.getAttribute('alt') || '')}"`, 'loading="lazy"');
  }
  if (tag === 'time') {
    const dt = node.getAttribute('datetime');
    if (dt && /^[\d-]{4,10}$/.test(dt)) attrs.push(`datetime="${dt}"`);
  }
  const open = `<${tag}${attrs.length ? ' ' + attrs.join(' ') : ''}>`;
  return VOID.has(tag) ? open : `${open}${inner()}</${tag}>`;
}

// Cleans admin-written HTML down to text, simple formatting, links, lists and photos.
export function cleanHtml(html, { inline = false } = {}) {
  const root = parse(String(html || ''), { comment: false, blockTextElements: { script: true, style: true } });
  return root.childNodes.map((c) => cleanNode(c, inline)).join('').trim();
}

// ---------- journal ----------
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const dateLabelFor = (d) => {
  const [y, m, day] = String(d).split('-').map(Number);
  return `${day} ${MONTHS[m - 1]} ${y}`;
};
export const validDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(String(d || '')) && !Number.isNaN(Date.parse(d));

export const slugify = (t) => String(t).toLowerCase().normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/[\s_-]+/g, '-').slice(0, 60) || 'entry';

const POST_COLS = 'id, slug, title, post_date, date_label, author, cover, excerpt, is_note';
const shape = (p) => p && ({ ...p, date: p.post_date, dateLabel: p.date_label, note: !!p.is_note });

export const listPosts = async (limit = 200) =>
  (await all(`SELECT ${POST_COLS} FROM posts ORDER BY post_date DESC, id DESC LIMIT ?`, limit)).map(shape);
export const getPostBySlug = async (slug) =>
  shape(await one('SELECT * FROM posts WHERE slug = ? AND is_note = 0', String(slug || '')));
export const getPost = async (id) => shape(await one('SELECT * FROM posts WHERE id = ?', id));

async function uniqueSlug(title, exceptId = 0) {
  const base = slugify(title);
  for (let i = 1; ; i++) {
    const slug = i === 1 ? base : `${base}-${i}`;
    const row = await one('SELECT id FROM posts WHERE slug = ? AND id <> ?', slug, exceptId);
    if (!row) return slug;
  }
}

function postFields(p) {
  return {
    title: String(p.title || '').trim().slice(0, 150),
    post_date: p.post_date,
    author: String(p.author || '').trim().slice(0, 80) || null,
    excerpt: String(p.excerpt || '').trim().slice(0, 400) || null,
    body_html: cleanHtml(p.body_html || ''),
    is_note: p.is_note ? 1 : 0,
  };
}

export async function createPost(p) {
  const f = postFields(p);
  const slug = p.slug || (await uniqueSlug(f.title));
  const row = await one(
    `INSERT INTO posts (slug, title, post_date, date_label, author, cover, excerpt, body_html, is_note, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
    slug, f.title, f.post_date, p.date_label || dateLabelFor(f.post_date), f.author, p.cover || null, f.excerpt, f.body_html, f.is_note, nowSql(), nowSql());
  return row.id;
}

export async function updatePost(id, p) {
  const old = await getPost(id);
  if (!old) return false;
  const f = postFields(p);
  // Keep a hand-written label like "July 2024" unless the date itself was changed.
  const label = f.post_date === old.post_date ? old.date_label : dateLabelFor(f.post_date);
  const cover = p.removeCover ? null : (p.cover || old.cover);
  await run(
    `UPDATE posts SET title = ?, post_date = ?, date_label = ?, author = ?, cover = ?, excerpt = ?, body_html = ?, is_note = ?, updated_at = ? WHERE id = ?`,
    f.title, f.post_date, label, f.author, cover, f.excerpt, f.body_html, f.is_note, nowSql(), id);
  return true;
}

export const deletePost = (id) => run('DELETE FROM posts WHERE id = ?', id);

// The entries carried over from the old site, written as HTML (used by the setup script).
export function journalBodyHtml(body) {
  const e = escText;
  return body.map((b) => {
    if (b.img) {
      const imgs = `<img src="${e(b.img)}" alt="${e(b.alt || '')}">` + (b.pair ? `<img src="${e(b.pair)}" alt="${e(b.pairAlt || '')}">` : '');
      return `<figure${b.pair ? ' class="pair"' : ''}>${imgs}${b.caption ? `<figcaption lang="mr">${e(b.caption)}</figcaption>` : ''}</figure>`;
    }
    if (b.quote) return `<blockquote><p>${e(b.quote)}</p>${b.by ? `<footer>— ${e(b.by)}</footer>` : ''}</blockquote>`;
    return `<p${b.small ? ' class="small-text muted"' : ''}>${b.lead ? `<strong>${e(b.lead)}</strong> ` : ''}${e(b.p)}</p>`;
  }).join('\n');
}

export async function seedPosts(entries) {
  const have = await one('SELECT COUNT(*) AS n FROM posts');
  if (Number(have.n) > 0) return 0;
  for (const p of [...entries].reverse()) {
    await createPost({
      slug: p.slug, title: p.title, post_date: p.date, date_label: p.dateLabel, author: p.author,
      cover: p.cover, excerpt: p.excerpt, body_html: journalBodyHtml(p.body), is_note: p.note,
    });
  }
  return entries.length;
}
