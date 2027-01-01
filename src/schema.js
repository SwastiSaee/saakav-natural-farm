// The same tables for SQLite (this computer) and Postgres (Supabase, online).
// Times are UTC text 'YYYY-MM-DD HH:MM:SS'; yes/no flags are 0/1 integers; money is in paise.

export const SQLITE_SCHEMA = `
CREATE TABLE IF NOT EXISTS products (
  id            INTEGER PRIMARY KEY,
  name          TEXT NOT NULL,
  name_local    TEXT,
  description   TEXT NOT NULL DEFAULT '',
  unit          TEXT NOT NULL DEFAULT '1 kg',
  price_paise   INTEGER NOT NULL CHECK (price_paise >= 0),
  stock         INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
  active        INTEGER NOT NULL DEFAULT 1,
  image         TEXT,
  category      TEXT NOT NULL DEFAULT 'processed',
  enquire_only  INTEGER NOT NULL DEFAULT 0,
  weight_g      INTEGER,
  details       TEXT,
  subgroup      TEXT,
  sort          INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS customers (
  id            INTEGER PRIMARY KEY,
  name          TEXT NOT NULL,
  phone         TEXT NOT NULL UNIQUE,
  email         TEXT,
  password_hash TEXT NOT NULL,
  address_line  TEXT,
  city          TEXT,
  pincode       TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS orders (
  id                  INTEGER PRIMARY KEY,
  order_no            TEXT UNIQUE,
  access_key          TEXT NOT NULL,
  customer_id         INTEGER REFERENCES customers(id),
  name                TEXT NOT NULL,
  phone               TEXT NOT NULL,
  email               TEXT,
  address_line        TEXT NOT NULL,
  city                TEXT NOT NULL,
  pincode             TEXT NOT NULL,
  notes               TEXT,
  subtotal_paise      INTEGER NOT NULL,
  delivery_paise      INTEGER NOT NULL DEFAULT 0,
  total_paise         INTEGER NOT NULL,
  weight_g            INTEGER,
  delivery_zone       TEXT,
  notified_at         TEXT,
  status              TEXT NOT NULL DEFAULT 'awaiting_payment',
  razorpay_order_id   TEXT UNIQUE,
  razorpay_payment_id TEXT,
  admin_note          TEXT,
  created_at          TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at          TEXT,
  paid_at             TEXT
);
CREATE INDEX IF NOT EXISTS orders_created ON orders(created_at);
CREATE INDEX IF NOT EXISTS orders_status  ON orders(status);
CREATE INDEX IF NOT EXISTS orders_customer ON orders(customer_id);
CREATE TABLE IF NOT EXISTS order_items (
  id            INTEGER PRIMARY KEY,
  order_id      INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id    INTEGER NOT NULL REFERENCES products(id),
  product_name  TEXT NOT NULL,
  unit          TEXT NOT NULL,
  price_paise   INTEGER NOT NULL,
  qty           INTEGER NOT NULL CHECK (qty > 0)
);
CREATE INDEX IF NOT EXISTS order_items_order ON order_items(order_id);
CREATE TABLE IF NOT EXISTS stock_log (
  id          INTEGER PRIMARY KEY,
  product_id  INTEGER NOT NULL REFERENCES products(id),
  change      INTEGER NOT NULL,
  stock_after INTEGER NOT NULL,
  reason      TEXT NOT NULL,
  order_id    INTEGER,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS admins (
  id            INTEGER PRIMARY KEY,
  username      TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS site_blocks (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%S', 'now'))
);
CREATE TABLE IF NOT EXISTS posts (
  id         INTEGER PRIMARY KEY,
  slug       TEXT NOT NULL UNIQUE,
  title      TEXT NOT NULL,
  post_date  TEXT NOT NULL,
  date_label TEXT NOT NULL,
  author     TEXT,
  cover      TEXT,
  excerpt    TEXT,
  body_html  TEXT NOT NULL DEFAULT '',
  is_note    INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%S', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%d %H:%M:%S', 'now'))
);
-- The website's pages (see pages.js). draft and published hold the page as JSON.
CREATE TABLE IF NOT EXISTS pages (
  id           INTEGER PRIMARY KEY,
  slug         TEXT NOT NULL UNIQUE,
  title        TEXT NOT NULL,
  menu_label   TEXT,
  description  TEXT,
  kind         TEXT NOT NULL DEFAULT 'page',
  draft        TEXT,
  published    TEXT,
  rev          INTEGER NOT NULL DEFAULT 1,
  published_at TEXT,
  deleted_at   TEXT,
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS page_versions (
  id         INTEGER PRIMARY KEY,
  page_id    INTEGER NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
  doc        TEXT NOT NULL,
  note       TEXT,
  author     TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS page_versions_page ON page_versions(page_id);
CREATE TABLE IF NOT EXISTS page_redirects (
  slug    TEXT PRIMARY KEY,
  page_id INTEGER NOT NULL REFERENCES pages(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS media (
  id         INTEGER PRIMARY KEY,
  url        TEXT NOT NULL UNIQUE,
  name       TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS questions (
  id           INTEGER PRIMARY KEY,
  product_id   INTEGER,
  product_name TEXT NOT NULL,
  name         TEXT NOT NULL,
  phone        TEXT,
  email        TEXT,
  message      TEXT NOT NULL,
  notified_at  TEXT,
  answered_at  TEXT,
  created_at   TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS reviews (
  id         INTEGER PRIMARY KEY,
  quote      TEXT NOT NULL,
  name       TEXT NOT NULL,
  about      TEXT,
  shown      INTEGER NOT NULL DEFAULT 1,
  waiting    INTEGER NOT NULL DEFAULT 0, -- sent by a customer, and the farm has not decided yet
  notified_at TEXT,
  created_at TEXT NOT NULL
);
`;

// Columns added after the first version. dbclient.js adds the missing ones to an older database,
// here and online, when the site starts.
export const ADDED_COLUMNS = [
  ['products', 'category', "TEXT NOT NULL DEFAULT 'processed'"],
  ['products', 'enquire_only', 'INTEGER NOT NULL DEFAULT 0'],
  ['products', 'weight_g', 'INTEGER'],
  ['products', 'details', 'TEXT'],
  ['products', 'subgroup', 'TEXT'],
  ['orders', 'weight_g', 'INTEGER'],
  ['orders', 'delivery_zone', 'TEXT'],
  ['orders', 'notified_at', 'TEXT'],
  ['reviews', 'waiting', 'INTEGER NOT NULL DEFAULT 0'],
  ['reviews', 'notified_at', 'TEXT'],
];

const NOW = `(to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD HH24:MI:SS'))`;
const ID = 'INTEGER GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY';

/** Added after the site went online, so pages.js also creates these by itself on a database that lacks them. */
export const POSTGRES_REVIEWS = [`CREATE TABLE IF NOT EXISTS reviews (
  id         ${ID},
  quote      TEXT NOT NULL,
  name       TEXT NOT NULL,
  about      TEXT,
  shown      INTEGER NOT NULL DEFAULT 1,
  waiting    INTEGER NOT NULL DEFAULT 0, -- sent by a customer, and the farm has not decided yet
  notified_at TEXT,
  created_at TEXT NOT NULL
)`, 'ALTER TABLE reviews ENABLE ROW LEVEL SECURITY'];
export const POSTGRES_QUESTIONS = [`CREATE TABLE IF NOT EXISTS questions (
  id           ${ID},
  product_id   INTEGER,
  product_name TEXT NOT NULL,
  name         TEXT NOT NULL,
  phone        TEXT,
  email        TEXT,
  message      TEXT NOT NULL,
  notified_at  TEXT,
  answered_at  TEXT,
  created_at   TEXT NOT NULL
)`, 'ALTER TABLE questions ENABLE ROW LEVEL SECURITY'];

export const POSTGRES_SCHEMA = `
CREATE TABLE IF NOT EXISTS products (
  id            ${ID},
  name          TEXT NOT NULL,
  name_local    TEXT,
  description   TEXT NOT NULL DEFAULT '',
  unit          TEXT NOT NULL DEFAULT '1 kg',
  price_paise   INTEGER NOT NULL CHECK (price_paise >= 0),
  stock         INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
  active        INTEGER NOT NULL DEFAULT 1,
  image         TEXT,
  category      TEXT NOT NULL DEFAULT 'processed',
  enquire_only  INTEGER NOT NULL DEFAULT 0,
  weight_g      INTEGER,
  details       TEXT,
  subgroup      TEXT,
  sort          INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL DEFAULT ${NOW},
  updated_at    TEXT NOT NULL DEFAULT ${NOW}
);
CREATE TABLE IF NOT EXISTS customers (
  id            ${ID},
  name          TEXT NOT NULL,
  phone         TEXT NOT NULL UNIQUE,
  email         TEXT,
  password_hash TEXT NOT NULL,
  address_line  TEXT,
  city          TEXT,
  pincode       TEXT,
  created_at    TEXT NOT NULL DEFAULT ${NOW}
);
CREATE TABLE IF NOT EXISTS orders (
  id                  ${ID},
  order_no            TEXT UNIQUE,
  access_key          TEXT NOT NULL,
  customer_id         INTEGER REFERENCES customers(id),
  name                TEXT NOT NULL,
  phone               TEXT NOT NULL,
  email               TEXT,
  address_line        TEXT NOT NULL,
  city                TEXT NOT NULL,
  pincode             TEXT NOT NULL,
  notes               TEXT,
  subtotal_paise      INTEGER NOT NULL,
  delivery_paise      INTEGER NOT NULL DEFAULT 0,
  total_paise         INTEGER NOT NULL,
  weight_g            INTEGER,
  delivery_zone       TEXT,
  notified_at         TEXT,
  status              TEXT NOT NULL DEFAULT 'awaiting_payment',
  razorpay_order_id   TEXT UNIQUE,
  razorpay_payment_id TEXT,
  admin_note          TEXT,
  created_at          TEXT NOT NULL DEFAULT ${NOW},
  expires_at          TEXT,
  paid_at             TEXT
);
CREATE INDEX IF NOT EXISTS orders_created ON orders(created_at);
CREATE INDEX IF NOT EXISTS orders_status  ON orders(status);
CREATE INDEX IF NOT EXISTS orders_customer ON orders(customer_id);
CREATE TABLE IF NOT EXISTS order_items (
  id            ${ID},
  order_id      INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id    INTEGER NOT NULL REFERENCES products(id),
  product_name  TEXT NOT NULL,
  unit          TEXT NOT NULL,
  price_paise   INTEGER NOT NULL,
  qty           INTEGER NOT NULL CHECK (qty > 0)
);
CREATE INDEX IF NOT EXISTS order_items_order ON order_items(order_id);
CREATE TABLE IF NOT EXISTS stock_log (
  id          ${ID},
  product_id  INTEGER NOT NULL REFERENCES products(id),
  change      INTEGER NOT NULL,
  stock_after INTEGER NOT NULL,
  reason      TEXT NOT NULL,
  order_id    INTEGER,
  created_at  TEXT NOT NULL DEFAULT ${NOW}
);
CREATE INDEX IF NOT EXISTS stock_log_product ON stock_log(product_id);
CREATE TABLE IF NOT EXISTS admins (
  id            ${ID},
  username      TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS site_blocks (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT ${NOW}
);
CREATE TABLE IF NOT EXISTS posts (
  id         ${ID},
  slug       TEXT NOT NULL UNIQUE,
  title      TEXT NOT NULL,
  post_date  TEXT NOT NULL,
  date_label TEXT NOT NULL,
  author     TEXT,
  cover      TEXT,
  excerpt    TEXT,
  body_html  TEXT NOT NULL DEFAULT '',
  is_note    INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT ${NOW},
  updated_at TEXT NOT NULL DEFAULT ${NOW}
);
-- The website's pages (see pages.js). draft and published hold the page as JSON.
CREATE TABLE IF NOT EXISTS pages (
  id           ${ID},
  slug         TEXT NOT NULL UNIQUE,
  title        TEXT NOT NULL,
  menu_label   TEXT,
  description  TEXT,
  kind         TEXT NOT NULL DEFAULT 'page',
  draft        TEXT,
  published    TEXT,
  rev          INTEGER NOT NULL DEFAULT 1,
  published_at TEXT,
  deleted_at   TEXT,
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS page_versions (
  id         ${ID},
  page_id    INTEGER NOT NULL REFERENCES pages(id) ON DELETE CASCADE,
  doc        TEXT NOT NULL,
  note       TEXT,
  author     TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS page_versions_page ON page_versions(page_id);
CREATE TABLE IF NOT EXISTS page_redirects (
  slug    TEXT PRIMARY KEY,
  page_id INTEGER NOT NULL REFERENCES pages(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS media (
  id         ${ID},
  url        TEXT NOT NULL UNIQUE,
  name       TEXT,
  created_at TEXT NOT NULL
);
-- Supabase exposes tables in the public schema through its REST API unless row level
-- security is on. The site talks to Postgres directly, so switch it on with no policies:
-- nothing is readable or writable through the public API keys.
ALTER TABLE products    ENABLE ROW LEVEL SECURITY;
ALTER TABLE customers   ENABLE ROW LEVEL SECURITY;
ALTER TABLE orders      ENABLE ROW LEVEL SECURITY;
ALTER TABLE order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_log   ENABLE ROW LEVEL SECURITY;
ALTER TABLE admins      ENABLE ROW LEVEL SECURITY;
ALTER TABLE settings    ENABLE ROW LEVEL SECURITY;
ALTER TABLE site_blocks ENABLE ROW LEVEL SECURITY;
ALTER TABLE posts       ENABLE ROW LEVEL SECURITY;
ALTER TABLE pages          ENABLE ROW LEVEL SECURITY;
ALTER TABLE page_versions  ENABLE ROW LEVEL SECURITY;
ALTER TABLE page_redirects ENABLE ROW LEVEL SECURITY;
ALTER TABLE media          ENABLE ROW LEVEL SECURITY;
${POSTGRES_QUESTIONS.join(';\n')};
${POSTGRES_REVIEWS.join(';\n')};
`;
