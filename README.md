# Sākav Natural Farm: website and shop

A small shop for the farm. Customers order and pay online without needing an account. The farm uses an admin area to enter stock, handle orders and pull reports.

What it has is listed in [REQUIREMENTS.md](REQUIREMENTS.md).

## Run it on this computer

You need Node.js 22.13 or newer (24 is installed here).

```bash
npm install
npm run seed     # first time only: admin login + the farm's product list
npm start        # http://localhost:3000
```

- Shop: http://localhost:3000
- Admin: http://localhost:3000/admin (the username and password are in `.env`)

`npm run dev` restarts the server whenever a file changes.

## Pages

Public pages carried over from the old Google Site: Home, About us (family bios), Ninho (the house), Journal (posts live in `src/content/journal.js`), Contact, and the Shop. The old site's Gallery, Social Media and Volunteering pages were empty, so they were not carried over.

The shop has sections (From the farm kitchen, Seasonal produce, Seeds, Crochet). A section only shows when it has products. A product marked **Price on request** shows an "Ask us" button that opens an email to the contact address (set in Admin → Settings) instead of an Add button; untick it and give it a price to sell it online.

## How stock works

- The farm enters stock as a number on **Products & stock**, setting it to what they actually have.
- When a customer goes to pay, their items are **held** for 15 minutes (`ORDER_HOLD_MINUTES`). If they don't pay in that time, the stock goes back automatically.
- When a product reaches 0 it shows **Out of stock** and can't be ordered. When the farm sets a number above 0, it takes orders again.
- Every change, whether set by hand, from an order, an unpaid order or a cancellation, is listed on the product's page.
- If a payment arrives after the hold expired and the stock has since sold, the order is marked **Refund due** so the farm can refund it.

## Payments (Razorpay)

With no keys in `.env`, the site runs in **practice mode**: checkout shows a "practice payment" button and no money moves. Practice mode refuses to start when `NODE_ENV=production`.

To use Razorpay:
1. The farm creates a Razorpay account and completes KYC. Test mode works before KYC is done.
2. Go to Dashboard → Account & Settings → API Keys, then copy the key ID and secret into `.env` as `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET`. Test keys start with `rzp_test_`.
3. Restart the server. The admin overview shows which mode is on.
4. Once the site is online, add a webhook (Dashboard → Webhooks) pointing to `https://<domain>/webhooks/razorpay` for the events `payment.captured` and `order.paid`, and put its secret in `RAZORPAY_WEBHOOK_SECRET`. This records payments even if a customer closes the browser right after paying.

Refunds are done from the Razorpay dashboard.

## Customer accounts

These are optional, using phone number and password. An account fills in delivery details and lists past orders. A guest who creates an account right after ordering, from the same browser and with the same phone number, gets that order added to the account. Guests can always reopen their order page through its private link.

## Admin logins

```bash
npm run create-admin -- <username> <password>
```

This adds another admin or changes a password.

## Code map

| Path | What it does |
|---|---|
| `src/app.js` | The Express app: sessions, security headers, page routes |
| `src/server.js` | Runs it on this computer and releases unpaid holds every minute |
| `api/index.js` | Vercel's entry point (loads `src/app.js`) |
| `src/dbclient.js` | One async database interface: SQLite locally, Postgres when `DATABASE_URL` is set |
| `src/schema.js` | The tables, for SQLite and for Postgres |
| `src/db.js` | Product, customer, admin and settings queries |
| `src/orders.js` | Stock holds, payments, cancellations, order and report queries |
| `src/images.js` | Product photos: `public/uploads/` locally, Supabase Storage online |
| `src/payments.js` | Razorpay order creation and signature checks |
| `src/content/journal.js` | Journal posts |
| `src/routes/` | Shop, account, admin and webhook routes |
| `views/` | Page templates (EJS) |
| `public/` | Styles, scripts, images (served straight from Vercel's CDN online) |

Stock changes are conditional updates (`... WHERE stock >= ?`), so two people buying the last packet at the same moment cannot both get it, on SQLite or Postgres.

## Editing the website (admins)

Sign in at `/admin/login`, then open any page of the site. A dark bar at the top says "Signed in as admin".
- **Edit this page**: text that can be changed gets a dashed outline, photos a dashed orange border. Click into text and type; the toolbar does headings, bold, italics, lists, links and adding photos. Click a photo to replace it. Press **Save changes**, or **Cancel** to throw the edits away. Pasted text arrives without outside formatting.
- **Restore original**: on a part you have changed before, puts back the original text or photo.
- **Journal**: Farm admin → Journal, or "Write a new entry" on the Journal page. Entries have a title, date, author, summary, cover photo and the text with photos. A "short note" shows just its title on the Journal page.
- Products, prices, stock and the notice bar are under Farm admin as before.

How it works: elements in the views marked `data-edit="key"` (text) or `data-edit-img="key"` (photo) are editable. Saved changes live in the `site_blocks` table and are swapped in when a page is shown (`src/site.js`); everything an admin saves is cleaned down to simple formatting first. Journal entries are in the `posts` table; `src/content/journal.js` only holds the first ones, which the setup script copies in. Signing in is tied to the admin's current password, so changing a password (`npm run create-admin`) signs out every session.

## Going online

Vercel's free plan does not allow commercial use, so the plan is **Netlify** (its free plan does), with the database on **Supabase** (or Neon). The code also still runs on Vercel (`vercel.json`, `api/index.js`) if that changes.

### Netlify
- `netlify.toml` serves `public/` directly and sends every other request to `netlify/functions/app.mjs`, which runs the Express app. Product photos go to **Netlify Blobs** and are served from `/photos/...`.
- Environment variables: the database connection (`DATABASE_URL`, or `SUPABASE_DATABASE_URL` as Netlify's Supabase extension names it), `SESSION_SECRET` (long random), `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`. Before Razorpay is ready, `ALLOW_PRACTICE_PAYMENTS=1` runs a trial copy with a banner on every page.
- Free plan: 300 credits a month. A production deploy costs 15, 10,000 page/file requests cost 2, 1 GB of traffic costs 20. If credits run out the site stops until next month, so deploy in batches rather than after every small change.
- Requests are limited to 6 MB, so product photos are limited to 4 MB.
- `netlify/functions/keep-awake.mjs` runs every 6 hours: it touches the database so a free Supabase project is never paused for being idle, and releases unpaid stock holds even when nobody visits. Netlify only runs it on the published site.

### Database
- Supabase: create a project, copy the **Transaction pooler** connection string (port 6543), then from this computer run `DATABASE_URL='postgresql://...' npm run setup` (tables with row level security on, admin login from `.env`, the product list). Free projects pause after a week with little activity; restoring is a click in the Supabase dashboard.
- Neon works the same way with its connection string.

### Where it lives now (trial copy)
- Site: https://saakav-natural-farm.netlify.app on Saee's Netlify team (free plan). Code runs in US East (Ohio); the free plan can't move it to Mumbai.
- Database: Supabase project `saakav-natural-farm` (organisation "Sākav Natural Farm", free plan), East US (Ohio), next to the site's code. The public Data API is switched off; the site connects directly through the transaction pooler.
- Code: private GitHub repository `SwastiSaee/saakav-natural-farm` (branch `main`). Netlify is not connected to it, so pushing does not publish anything.
- Publish from this folder with `BROWSER=none npx netlify-cli deploy --prod`.
- The trial copy tells search engines not to list it (`X-Robots-Tag: noindex`) until real Razorpay keys are added.

### Razorpay webhook
`https://<your domain>/webhooks/razorpay` for `payment.captured` and `order.paid`.

Online, unpaid holds are released whenever someone opens the shop, basket or admin, so there is no timer to run. The login attempt limit is kept per server instance.

## Before going live

- Set real stock counts (the seed puts 10 of each priced item, 1 of each crochet piece) and real prices for the "price on request" items.
- Add the photos listed in PHOTOS-NEEDED.md.
- Live Razorpay keys and the webhook; remove `ALLOW_PRACTICE_PAYMENTS`.
- Decide delivery charges and serviceable pincodes (Admin → Settings has the delivery charge).
