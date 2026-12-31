// Sets up the database: tables (Postgres), the photo bucket (Supabase), the admin login
// from .env and, on an empty database, the farm's products. Safe to run more than once.
//   locally:  npm run seed
//   online:   DATABASE_URL=... SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... npm run setup
import { listAllProducts, createProduct, upsertAdmin } from '../src/db.js';
import { setupSchema, closeDb, usingPostgres } from '../src/dbclient.js';
import { ensureBucket, BUCKET } from '../src/images.js';
import { hashPassword } from '../src/auth.js';
import { seedPosts } from '../src/site.js';
import { journal } from '../src/content/journal.js';
import { productPhoto } from '../src/old-site-photos.js';

await setupSchema();
console.log(usingPostgres ? 'Postgres tables are ready.' : 'SQLite database is ready.');
const bucket = await ensureBucket();
if (bucket === 'created' || bucket === 'exists') console.log(`Photo bucket "${BUCKET}": ${bucket}.`);

const username = process.env.ADMIN_USERNAME;
const password = process.env.ADMIN_PASSWORD;
if (username && password) {
  await upsertAdmin(username, await hashPassword(password));
  console.log(`Admin login "${username}" is set (password from .env).`);
} else {
  console.log('ADMIN_USERNAME / ADMIN_PASSWORD not set in .env: no admin login created.');
}

if ((await listAllProducts()).length === 0) {
  // The farm's real list, carried over from their Google Site (Dec 2026).
  // Stock numbers are placeholders: the family should set real counts in Admin -> Products & stock.
  // Items with no price on the old site are "price on request" until the family sets one.
  const P = (name, price, extra = {}) => ({ name, unit: '50 g', price, stock: price ? 10 : 0, category: 'processed', ...extra });
  const products = [
    P('Turmeric (Haldi)', null),
    P('Dried Green Chili', 150),
    P('Dried Onion', null),
    P('Drumstick Powder', 150),
    P('Sweet Potato Flour (Orange)', 150),
    P('Sweet Potato Flour (White)', 150),
    P('Sweet Potato Flour (Red)', 150),
    P('Dried Shenni', 150),
    P('Cassava Flour', 150),
    P('Green Tea Powder', 150, { description: 'Ingredients: lemongrass, several types of tulsi leaves, black pepper.' }),
    P('Moringa Powder', 150),
    P('Desi Garlic Powder', 200),
    P('Ginger Powder', null),
    ...['Pumpkin', 'Ridge Gourd', 'Sponge Gourd', 'Carrot'].map((n) => ({ name: `${n} seeds`, unit: '1 packet', price: null, stock: 0, category: 'seeds' })),
    ...[
      'Doily', 'Bag Charms', 'Tree of Life', 'Cardigan', 'Potli', 'Doily', 'Ear Warmer', 'Raakhi / Bracelets',
      'Coaster', 'Ganesha', 'Coaster', 'Sweater', 'Sweater', 'Personalized Keychain', 'Phone Cover', 'Cardigan',
    ].map((n, i, arr) => {
      const twin = arr.filter((x) => x === n).length > 1 ? ` (design ${arr.slice(0, i + 1).filter((x) => x === n).length})` : '';
      return { name: n + twin, unit: '1 piece', price: null, stock: 1, category: 'crochet' };
    }),
  ];
  for (const [i, p] of products.entries()) {
    await createProduct({ ...p, price_paise: p.price ? p.price * 100 : 0, enquire_only: !p.price, active: true, sort: i, image: productPhoto(p.name) });
  }
  console.log(`Added ${products.length} products from the farm's list.`);
}

const addedPosts = await seedPosts(journal);
if (addedPosts) console.log(`Added ${addedPosts} journal entries from the old site.`);

await closeDb();
