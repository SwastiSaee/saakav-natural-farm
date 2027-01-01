// Small corrections to the wording of live pages, each made once.
//
// A line is changed only if it still reads exactly as before, so anything the farm has written stays. The
// page is saved as a version first, and the setting named `key` stops the change from being made again.
import { one, run, tx, nowSql, usingPostgres } from './dbclient.js';
import { setSetting } from './db.js';
import { eachBlock } from '../public/js/blocks.js';
import { BY_BUS, BY_TRAIN, PICK_UP } from './visit-notes.js';

const ACCOUNT = '<li><strong>If you create an account:</strong>';
const QUESTION = '<li><strong>When you ask us a question:</strong> your name, your mobile number or email address, and what you wrote.</li>';
const FIXES = [
  { // the farm can fetch people from these three places; local taxis are hard to find
    key: 'fix_visit_pickup', slug: 'contact', note: 'the pick-up places',
    swaps: [
      ['<li><strong>By bus:</strong> buses run between Pune and Vita every day. From Vita, take a local bus or a taxi to Alsand.</li>', BY_BUS],
      ['<li><strong>By train:</strong> the closest stations are Kirloskarvadi (about 15 km) and Takari (about 17 km). Not every train stops there, so check before you book.</li>', BY_TRAIN],
      ['<li><strong>Need a lift?</strong> If you are coming by bus or train, tell us a day or two before. We can pick you up from somewhere close by.</li>', PICK_UP],
    ],
  },
  { // "Ask us" is now a form on the site, and the farm gets emails about orders
    key: 'fix_privacy_questions', slug: 'privacy', note: 'questions and emails',
    swaps: [
      [ACCOUNT, `${QUESTION}\n${ACCOUNT}`],
      ['<li>The companies that host this website and its database, who store the information for us securely.</li>', '<li>The companies that host this website, its database and our email, who store the information for us securely.</li>'],
    ],
  },
  { // customers can send a review from the site
    key: 'fix_privacy_reviews', slug: 'privacy', note: 'reviews',
    swaps: [[QUESTION, `${QUESTION}\n<li><strong>When you send us a review:</strong> your name and what you wrote. We may show both on this website. Write to us if you want yours taken off.</li>`]],
  },
];

/** clean(doc, kind) is cleanDoc from pages.js, passed in so the two files do not import each other. */
export async function fixTexts(clean) {
  for (const { key, slug, note, swaps } of FIXES) {
    const done = () => one('SELECT value FROM settings WHERE key = ?', key);
    if (await done()) continue;
    await tx(async () => {
      if (usingPostgres) await run('SELECT pg_advisory_xact_lock(727006)'); // two servers starting at once
      if (await done()) return;
      const p = await one('SELECT id, kind, draft, published FROM pages WHERE deleted_at IS NULL AND slug = ?', slug);
      if (p) {
        const fix = (json) => {
          if (!json) return json;
          const doc = JSON.parse(json);
          let changed = false;
          for (const { blk } of eachBlock(doc)) {
            if (blk.type !== 'text') continue;
            for (const [from, to] of swaps) {
              if (!blk.html.includes(from) || blk.html.includes(to)) continue;
              blk.html = blk.html.replace(from, () => to);
              changed = true;
            }
          }
          return changed ? JSON.stringify(clean(doc, p.kind)) : json;
        };
        const published = fix(p.published);
        const draft = fix(p.draft);
        if (published !== p.published || draft !== p.draft) {
          // A higher rev tells an editor left open that the page has changed since.
          await run('UPDATE pages SET published = ?, draft = ?, rev = rev + 1, updated_at = ? WHERE id = ?', published, draft, nowSql(), p.id);
        }
        if (published !== p.published) {
          const version = 'INSERT INTO page_versions (page_id, doc, note, author, created_at) VALUES (?, ?, ?, ?, ?)';
          await run(version, p.id, p.published, `Before correcting ${note}`, null, nowSql());
          await run(version, p.id, published, `With ${note} corrected`, null, nowSql());
        }
      }
      await setSetting(key, nowSql());
    });
  }
}
