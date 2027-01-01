// What customers have said about the farm, shown as quotes by the "Customer reviews" block. They are about
// the farm, not about one product. The farm types them in Farm admin → Reviews, or customers send them
// from /review. Those wait (waiting = 1, shown = 0) until the farm has decided.
import { all, one, run, tx, nowSql, usingPostgres } from './dbclient.js';
import { setSetting } from './db.js';
import { ensurePages } from './pages.js';
import { trimmed } from './util.js';
import { hasType, makeBlock, makeCol, makeRow, makeSection } from '../public/js/blocks.js';

const MAX_AN_HOUR = 20; // more than that is a machine, not customers

/** The ones to decide on first, then the newest. */
export async function listReviews({ shown = false } = {}) {
  await ensurePages();
  return all(`SELECT * FROM reviews ${shown ? 'WHERE shown = 1 AND waiting = 0 ' : ''}ORDER BY waiting DESC, id DESC LIMIT 200`);
}
export async function countWaitingReviews() {
  await ensurePages();
  return Number((await one('SELECT COUNT(*) AS n FROM reviews WHERE waiting = 1')).n);
}
/** From a customer. Returns its id, or null when far too many are coming in. */
export async function sendReview(v) {
  await ensurePages();
  const { n } = await one('SELECT COUNT(*) AS n FROM reviews WHERE waiting = 1 AND created_at >= ?', nowSql(-60));
  if (Number(n) >= MAX_AN_HOUR) return null;
  return (await one('INSERT INTO reviews (quote, name, about, shown, waiting, created_at) VALUES (?, ?, ?, 0, 1, ?) RETURNING id', v.quote, v.name, v.about || null, nowSql())).id;
}

/** The page draws the quotation marks itself, so any typed around the whole text are taken off. */
const unquote = (s) => s.replace(/^["“”'‘’]([\s\S]*)["“”'‘’]$/, '$1').trim();
export function readReview(body) {
  const v = { quote: unquote(trimmed(body.quote, 800).replace(/\r\n?/g, '\n')), name: trimmed(body.name, 80), about: trimmed(body.about, 120), shown: body.shown ? 1 : 0 };
  return { v, error: !v.quote ? 'Please write what the customer said.' : !v.name ? 'Please add a name, or something like "A customer from Pune".' : null };
}
export const addReview = (v) => run('INSERT INTO reviews (quote, name, about, shown, created_at) VALUES (?, ?, ?, ?, ?)', v.quote, v.name, v.about || null, v.shown, nowSql());
export const updateReview = (id, v) => run('UPDATE reviews SET quote = ?, name = ?, about = ?, shown = ?, waiting = 0 WHERE id = ?', v.quote, v.name, v.about || null, v.shown, id);
export const deleteReview = (id) => run('DELETE FROM reviews WHERE id = ?', id);

/**
 * Puts the block on the home and shop pages, once. Nothing shows there until the farm has added a review,
 * and the block can be moved or taken out with "Edit this page".
 * clean(doc, kind) is cleanDoc from pages.js.
 */
export async function addReviewBlocks(clean) {
  const key = 'review_blocks';
  const done = () => one('SELECT value FROM settings WHERE key = ?', key);
  if (await done()) return;
  await tx(async () => {
    if (usingPostgres) await run('SELECT pg_advisory_xact_lock(727007)'); // two servers starting at once
    if (await done()) return;
    for (const p of await all("SELECT id, kind, draft, published FROM pages WHERE deleted_at IS NULL AND kind IN ('home', 'shop')")) {
      const add = (json) => {
        if (!json) return json;
        const doc = JSON.parse(json);
        if (hasType(doc, 'reviews')) return json;
        // After the products; on the shop page that is the end of the shop.
        const i = doc.sections.findIndex((s) => hasType({ sections: [s] }, p.kind === 'shop' ? 'shop' : 'products'));
        const at = i >= 0 ? i + 1 : Math.max(0, doc.sections.length - 1);
        doc.sections.splice(at, 0, makeSection([makeRow([makeCol([makeBlock('reviews', { title: 'What people say' })])])]));
        return JSON.stringify(clean(doc, p.kind));
      };
      const published = add(p.published);
      const draft = add(p.draft);
      if (published === p.published && draft === p.draft) continue;
      // A higher rev tells an editor left open that the page has changed since.
      await run('UPDATE pages SET published = ?, draft = ?, rev = rev + 1, updated_at = ? WHERE id = ?', published, draft, nowSql(), p.id);
      const version = 'INSERT INTO page_versions (page_id, doc, note, author, created_at) VALUES (?, ?, ?, ?, ?)';
      if (published !== p.published) {
        await run(version, p.id, p.published, 'Before the customer reviews', null, nowSql());
        await run(version, p.id, published, 'With a place for customer reviews', null, nowSql());
      }
    }
    await setSetting(key, nowSql());
  });
}
