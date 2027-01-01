// "How to reach us", a map and "Places to see nearby" on the Visit & contact page, put in place once
// (January 2027, at the farm's request).
//
// It goes below whatever is on the page, and only if the page has no directions or map of its own. The
// page is saved as a version first, so this can be undone from the page's history. After it has run, the
// setting `visit_notes` stops it from running again: from then on the farm edits it with "Edit this page".
//
// Distances are approximate, by road from the village, put together from onefivenine.com, rome2rio.com,
// Wikipedia and maharashtratourism.gov.in.
import { one, run, tx, nowSql, usingPostgres } from './dbclient.js';
import { setSetting } from './db.js';
import { eachBlock, makeBlock, makeCol, makeRow, makeSection, hasType } from '../public/js/blocks.js';

const place = (name, search, km, about) => `<li><strong><a href="https://www.google.com/maps/search/?api=1&amp;query=${search.replace(/ /g, '+')}">${name}</a> (${km} km):</strong> ${about}</li>`;

export const BY_BUS = '<li><strong>By bus:</strong> come to the Vita or Palus bus stand, and we can pick you up from there. Buses run between Pune and Vita every day.</li>';
export const BY_TRAIN = '<li><strong>By train:</strong> the closest station is Kirloskarvadi, about 15 km away, and we can pick you up from there. Not every train stops there, so check before you book.</li>';
export const PICK_UP = '<li><strong>Picking you up:</strong> local taxis are hard to find, so please tell us a day or two before you come. We can meet you at Vita bus stand, Palus bus stand or Kirloskarvadi station.</li>';

const REACH = `<h2>How to reach us</h2>
<p>We are in Alsand, Maharashtra, about 12 km from Vita. Look for “Sakav Natural Farm” on Google Maps. Please write to us before you come, so that we are home to welcome you.</p>
<ul>
<li><strong>By car:</strong> come to Vita first, then on to Alsand. Pune to Vita is about 180 km, or 3 to 4 hours.</li>
${BY_BUS}
${BY_TRAIN}
${PICK_UP}
</ul>`;

const NEARBY = `<h2>Places to see nearby</h2>
<p>Distances are from Alsand and are approximate. Please check the timings before you go.</p>
<ul>
${[
    place('Sagareshwar Wildlife Sanctuary', 'Sagareshwar Wildlife Sanctuary', 20, 'a hill forest planted by people, home to blackbuck, sambar and spotted deer. Best from August to February. Usually closed on Tuesdays.'),
    place('Sagareshwar temples', 'Sagareshwar Temple Devrashtre', 20, 'an old Shiva temple with about 50 small ones around it, close to the sanctuary.'),
    place('Revansiddha temple, Renavi', 'Revansiddha Temple Renavi', 20, 'an old Shiva temple, past Vita.'),
    place('Audumbar', 'Audumbar Datta Temple', 30, 'a well-loved Datta temple on the bank of the Krishna river.'),
    place('Mayani bird sanctuary', 'Mayani Bird Sanctuary', 35, 'a lake where flamingos and other birds come in winter, best from November to January.'),
    place('Aundh', 'Shri Bhavani Museum Aundh', 65, 'the hilltop Yamai temple and the Shri Bhavani Museum of paintings and sculpture. The museum is closed on Mondays.'),
  ].join('\n')}
</ul>`;

const hasDirections = (doc) => hasType(doc, 'map') || [...eachBlock(doc)].some(({ blk }) => /how to reach|places to see nearby/i.test(JSON.stringify(blk)));

const done = () => one("SELECT value FROM settings WHERE key = 'visit_notes'");

/** clean(doc, kind) is cleanDoc from pages.js, passed in so the two files do not import each other. */
export async function addVisitNotes(clean) {
  if (await done()) return;
  await tx(async () => {
    if (usingPostgres) await run('SELECT pg_advisory_xact_lock(727005)'); // two servers starting at once
    if (await done()) return;

    const p = await one("SELECT id, kind, draft, published FROM pages WHERE deleted_at IS NULL AND slug = 'contact'");
    if (p) {
      const add = (json) => {
        if (!json) return json;
        const doc = JSON.parse(json);
        if (hasDirections(doc)) return json;
        doc.sections.push(makeSection([makeRow([makeCol([
          makeBlock('text', { html: REACH }),
          makeBlock('map', { q: 'Sakav Natural Farm, Alsand, Maharashtra' }),
          makeBlock('text', { html: NEARBY }),
        ])])], { width: 'narrow' }));
        return JSON.stringify(clean(doc, p.kind));
      };
      const published = add(p.published);
      const draft = add(p.draft);
      if (published !== p.published || draft !== p.draft) {
        // A higher rev tells an editor left open that the page has changed since.
        await run('UPDATE pages SET published = ?, draft = ?, rev = rev + 1, updated_at = ? WHERE id = ?', published, draft, nowSql(), p.id);
      }
      if (published !== p.published) {
        const note = 'INSERT INTO page_versions (page_id, doc, note, author, created_at) VALUES (?, ?, ?, ?, ?)';
        await run(note, p.id, p.published, 'Before the directions', null, nowSql());
        await run(note, p.id, published, 'With directions and places nearby', null, nowSql());
      }
    }
    await setSetting('visit_notes', nowSql());
  });
}
