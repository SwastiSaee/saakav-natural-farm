// The photos from the farm's old Google Site, put in place once (December 2026).
//
// Only empty spots are filled: a product that already has a photo keeps it, and a page the farm has
// changed keeps its changes. Each page gets a saved version first, so this can be undone from the
// page's history. After it has run, the setting `old_site_photos` stops it from running again.
import { one, all, run, tx, nowSql, usingPostgres } from './dbclient.js';
import { setSetting } from './db.js';
import { eachBlock, makeBlock, makeCol, makeRow, makeSection, hasType } from '../public/js/blocks.js';

const P = '/images/products/';
const PRODUCTS = {
  'Turmeric (Haldi)': 'turmeric', 'Dried Green Chili': 'green-chili', 'Dried Onion': 'dried-onion',
  'Drumstick Powder': 'drumstick-powder', 'Sweet Potato Flour (Orange)': 'sweet-potato-orange',
  'Sweet Potato Flour (White)': 'sweet-potato-white', 'Sweet Potato Flour (Red)': 'sweet-potato-red',
  'Dried Shenni': 'dried-shenni', 'Cassava Flour': 'cassava-flour', 'Green Tea Powder': 'green-tea-powder',
  'Moringa Powder': 'moringa-powder', 'Desi Garlic Powder': 'garlic-powder', 'Ginger Powder': 'ginger-powder',
  'Carrot seeds': 'carrot-seeds',
  'Doily (design 1)': 'doily-1', 'Bag Charms': 'bag-charms', 'Tree of Life': 'tree-of-life',
  'Cardigan (design 1)': 'cardigan-1', Potli: 'potli', 'Doily (design 2)': 'doily-2', 'Ear Warmer': 'ear-warmer',
  'Raakhi / Bracelets': 'raakhi', 'Coaster (design 1)': 'coaster-1', Ganesha: 'ganesha',
  'Coaster (design 2)': 'coaster-2', 'Sweater (design 1)': 'sweater-1', 'Sweater (design 2)': 'sweater-2',
  'Personalized Keychain': 'keychain', 'Phone Cover': 'phone-cover', 'Cardigan (design 2)': 'cardigan-2',
};
/** The old site's photo for a product, by its name. Used when the shop is first filled. */
export const productPhoto = (name) => (Object.hasOwn(PRODUCTS, name) ? `${P}${PRODUCTS[name]}.jpg` : null);

const EARLY = '/images/journal/ninho-early.jpg';
const HOUSE = { src: '/images/ninho/house.jpg', alt: 'Ninho, the stone house with a clay-tiled roof, among trees under a cloudy sky' };
// Each photo goes under the part of the Ninho page it belongs to.
const NINHO = [
  [/The Foundation/, 'foundation', 'The stone foundation of the house, just after it was built'],
  [/Walls and Structure/, 'walls', 'The stone walls going up, with a mason at work on top'],
  [/The Stairwell/, 'stairwell', 'The old wooden staircase inside the house'],
  [/Traditional Tiles/, 'tiles', 'Clay roof tiles seen from inside'],
  [/Mud Flooring/, 'mud-floor', 'The smooth mud floor, with a broom resting on it'],
  [/Devly/, 'devlya', 'A bird’s nest inside a small house-shaped space in the wall'],
];
const FAMILY = [
  { src: '/images/family/saee-hills.jpg', alt: 'Saee on a green hilltop beside a pool of water', caption: 'Saee' },
  { src: '/images/family/saee-medal.jpg', alt: 'Saee in a maroon sari, wearing a medal', caption: 'Saee' },
  { src: '/images/family/swasti-flag.jpg', alt: 'Swasti holding the Indian flag, wearing a medal', caption: 'Swasti' },
];

const uses = (doc, src) => JSON.stringify(doc).includes(`"${src}"`);

/** Puts the finished house where the photo from its building days was. */
function showHouse(doc) {
  for (const { blk } of eachBlock(doc)) if (blk.type === 'photo' && blk.src === EARLY) Object.assign(blk, HOUSE);
}

const CHANGES = {
  home: showHouse,
  ninho(doc) {
    showHouse(doc);
    for (const [heading, file, alt] of NINHO) {
      const src = `/images/ninho/${file}.jpg`;
      if (uses(doc, src)) continue;
      const at = [...eachBlock(doc)].find(({ blk }) => blk.type === 'text' && heading.test(blk.html));
      if (!at) continue; // the farm has taken this part out
      const i = at.col.blocks.indexOf(at.blk);
      const next = at.col.blocks[i + 1];
      if (next?.type === 'photo' && next.src !== '/images/journal/stone-wall.jpg') continue; // it has its own photo
      at.col.blocks.splice(i + 1, 0, makeBlock('photo', { src, alt, shape: 'landscape' }));
    }
  },
  about(doc) {
    const first = doc.sections[0]?.rows[0]?.cols[0];
    if (first && !uses(doc, '/images/family/together.jpg')) {
      first.blocks.push(makeBlock('photo', { src: '/images/family/together.jpg', alt: 'Pallavi, Vitthal, Saee and Swasti resting on a walk' }));
    }
    const at = doc.sections.findIndex((s) => hasType({ sections: [s] }, 'cards') && JSON.stringify(s).includes('/images/family/'));
    if (at >= 0 && !hasType(doc, 'gallery')) {
      doc.sections.splice(at + 1, 0, makeSection([makeRow([makeCol([makeBlock('gallery', { per: '3', shape: 'landscape', items: FAMILY })])])], { width: 'narrow', pad: 's' }));
    }
  },
};

const done = () => one("SELECT value FROM settings WHERE key = 'old_site_photos'");

/** clean(doc, kind) is cleanDoc from pages.js, passed in so the two files do not import each other. */
export async function addOldSitePhotos(clean) {
  if (await done()) return;
  await tx(async () => {
    if (usingPostgres) await run('SELECT pg_advisory_xact_lock(727002)'); // two servers starting at once
    if (await done()) return;

    for (const name of Object.keys(PRODUCTS)) {
      await run("UPDATE products SET image = ?, updated_at = ? WHERE name = ? AND (image IS NULL OR image = '')", productPhoto(name), nowSql(), name);
    }

    const pages = await all(`SELECT id, slug, kind, draft, published FROM pages WHERE deleted_at IS NULL AND slug IN ('home', 'ninho', 'about')`);
    for (const p of pages) {
      const change = (json) => {
        if (!json) return json;
        const doc = JSON.parse(json);
        CHANGES[p.slug](doc);
        return JSON.stringify(clean(doc, p.kind));
      };
      const published = change(p.published);
      const draft = change(p.draft);
      if (published === p.published && draft === p.draft) continue;
      // A higher rev tells an editor left open that the page has changed since.
      await run('UPDATE pages SET published = ?, draft = ?, rev = rev + 1, updated_at = ? WHERE id = ?', published, draft, nowSql(), p.id);
      if (published !== p.published) {
        const note = 'INSERT INTO page_versions (page_id, doc, note, author, created_at) VALUES (?, ?, ?, ?, ?)';
        await run(note, p.id, p.published, 'Before the old site’s photos', null, nowSql());
        await run(note, p.id, published, 'With photos from the old site', null, nowSql());
      }
    }
    await setSetting('old_site_photos', nowSql());
  });
}
