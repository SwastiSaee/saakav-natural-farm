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

The shop has sections (From the farm kitchen, Seasonal produce, Seeds, Crochet). A section only shows when it has products. Seeds are split into groups (Pulses and peas, Climbing beans, Vegetables, Leafy greens, Grains and oilseeds, Flowers and herbs), chosen under **Section** on the product's page; the groups and the lines at the top of a section are in `CATEGORIES` in `src/db.js`. A product marked **Price on request** shows an "Ask us" button instead of an Add button; untick it and give it a price to sell it online. "Ask us" opens a short form on the site. What customers send is listed in Admin → **Questions**, with buttons to answer by WhatsApp, phone or email.

A product can have **Nutrition and recipes**, which opens from its card in the shop. If the text has no recipes, as for vetiver, the button says **Properties and uses**. The farm edits it on the product's own page. The first texts were put in once by `src/food-notes.js`, which also lists where every figure comes from. They are published figures for that kind of food, not tests of the farm's own batches, and each one names its source.

## Google and link previews

Every product has its own page (`/shop/black-gram-14`), so a search for it has somewhere to land. Titles, short descriptions, prices for Google, link previews and the list of pages (`/sitemap.xml`) are made by `src/search.js` from what the farm writes in Admin, so there is nothing to keep up by hand. Baskets, orders, accounts and Admin are kept out of search results.

To tell Google about the site (once):
1. Open https://search.google.com/search-console, choose **URL prefix** and enter the site's address.
2. Choose **HTML tag**, copy the tag, paste it in Admin → Settings → Google Search, save, then press **Verify** at Google.
3. Under **Sitemaps**, enter `sitemap.xml` and press **Submit**.

## Changing many products at once

**Products & stock** is one list where names, prices, sizes, stock, descriptions and sections can all be typed in, then saved together with **Save all**. Only what was changed is sent, so stock sold in the meantime is not put back.

- **Add many photos**: choose or drag in as many as you like, pick the product for each one, then **Save all**. Photos named after a product ("black gram.jpg") are matched by themselves.
- **Set the same price, stock or size for many**: fills in every product in the list. Use **Show** first to choose which ones.

The page is `public/js/editor/products.js`; the checks and saving are in `src/product-edit.js`.

## Reviews

The farm types what customers have said in Admin → **Reviews**. Customers can also send one themselves at `/review` (there is a link beside the reviews, and on the order page once an order is sent). Those wait in Admin → Reviews until the farm presses **Show on the site**, and the farm gets an email about each one. Reviews show as quotes in the **Customer reviews** block on the home page and the shop, the newest first. Nothing shows until there is a review. With **Edit this page**, the block can be moved, taken out or added to other pages.

## How stock works

- The farm types stock as a number on **Products & stock**, setting it to what they actually have, and presses **Save all**.
- When a customer goes to pay, their items are **held** for 15 minutes (`ORDER_HOLD_MINUTES`). If they don't pay in that time, the stock goes back automatically.
- When a product reaches 0 it shows **Out of stock** and can't be ordered. When the farm sets a number above 0, it takes orders again.
- Every change, whether set by hand, from an order, an unpaid order or a cancellation, is listed on the product's page.
- If a payment arrives after the hold expired and the stock has since sold, the order is marked **Refund due** so the farm can refund it.

## Delivery charge

Set in Admin → Settings → Delivery charge, one of two ways:

- **The same for every order** (how the site starts out).
- **By weight and pincode**, the way India Post charges parcels: by weight step, and by zone. The zone comes from the farm's pincode and the customer's: same pincode, same state, nearby states (the same first digit) or the rest of India. India Post does not charge parcels by the kilometre.

For weight and pincode:
- The rates start as India Post's Speed Post Parcel counter rates from 1 August 2026, before GST. The farm types new ones in Settings when they change.
- A product's weight is read from "Sold per" (50 g, 1 kg). Products sold as "1 packet" or "1 piece" need a weight in grams on their own page. The box and packing are added once per order.
- Customers can type their pincode in the basket, and the charge updates at checkout. It is always worked out again on the server when the order is placed.
- The order's page in Admin shows the weight and zone it was charged for.

With either, orders above a chosen amount can be free.

## Emails to the farm

The farm gets an email for every paid order, every "Ask us" question and every review a customer sends. An order's email has the name, town, items and total; the address and phone number stay in Admin. The emails are sent through the farm's own Gmail account, so no other company sees them.

To switch it on (once):
1. Sign in to the farm's Google account (saakavnaturalfarm@gmail.com), turn on **2-Step Verification**, then make an app password at https://myaccount.google.com/apppasswords.
2. In Netlify → Project configuration → Environment variables, add `GMAIL_APP_PASSWORD` (the 16 letters) for Production. It takes effect with the next deploy (Deploys → Trigger deploy).
3. In Admin → Settings, choose who gets the emails and press **Send a test email**.

Without it, nothing is sent and everything else works the same. If an email fails, the order still goes through, and the timed job tries the email again for a day (`src/notify.js`).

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
| `src/pages.js` | The website's pages: cleaning, drafts, publishing, versions, the menu, the photo library, the look |
| `src/content/pages.js`, `policies.js` | The first set of pages, copied into the database once |
| `src/images.js` | Uploaded photos: `public/uploads/` locally, Supabase Storage online |
| `src/delivery.js` | What delivery costs: flat, or by weight and zone |
| `src/food-notes.js` | The first nutrition and recipe texts, filled in once, with their sources |
| `src/seed-packets.js` | The January 2027 seed packets, their sowing notes and corrected names, put in once; packets asked for later go in `LATER` |
| `src/visit-notes.js` | Directions, a map and places nearby on the Visit & contact page, put in once |
| `src/text-fixes.js` | Small corrections to the wording of live pages, each made once |
| `src/search.js` | Titles, descriptions, link previews and the page list for search engines |
| `src/product-edit.js` | Checks and saves products, one or many at a time |
| `src/reviews.js` | What customers have said about the farm |
| `src/questions.js` | Questions sent with "Ask us" |
| `src/notify.js` | Emails to the farm about orders and questions |
| `src/pincodes.js` | Which state each pincode is in (from GeoNames, CC BY 4.0) |
| `src/payments.js` | Razorpay order creation and signature checks |
| `src/content/journal.js` | Journal posts |
| `src/routes/` | Shop, account, admin and webhook routes; `pages.js` shows the pages, `site-admin.js` is what the editor talks to |
| `views/` | Page templates (EJS) |
| `public/js/blocks.js` | Draws a page's blocks, on the server and in the editor |
| `public/js/editor/` | The page editor (starts at `main.js`) and the journal entry form (`entry.js`) |
| `public/` | Styles, scripts, images (served straight from Vercel's CDN online) |

Stock changes are conditional updates (`... WHERE stock >= ?`), so two people buying the last packet at the same moment cannot both get it, on SQLite or Postgres.

## Editing the website (admins)

Sign in at `/admin/login`. Then either open any page of the site and press **Edit this page** in the dark bar at the top, or go to Farm admin → **Website** for the list of all pages.

- **Change text**: click it and type. The bar above it does headings, bold, colours, lists, links and lining up. Pasted text arrives without outside formatting.
- **Add something**: drag it from **Add** on the right, press the round **+** under whatever is selected, or drop photos from the computer straight onto the page. There is text, photos, galleries and slideshows, cards (people, animals), buttons, fold-out questions, videos, maps, products from the shop and journal entries.
- **A new animal or person**: on Home or About us, press **+ Add a card**, type the name and a few words, and press **Add a photo**. The animals are on both pages; changing one and publishing changes the other too.
- **Move things**: drag by the handle, or use the arrows. Dropping something at the left or right edge of something else puts them side by side; drag the line between them to change the widths. Whole sections move with the small bar at the left edge, which also sets the background.
- **New page**: **Pages** → New page. Pick a starting layout and whether it goes in the menu. Drag pages in the list to reorder the menu, or to the right to put one under another. Renaming a page's address keeps old links working.
- **Look**: the site's main colour, heading style, name and logo.
- **Publish**: everything is saved as a draft while you work. Visitors see nothing until you press **Publish**. (Menu order and Look apply straight away.) **···** → Earlier versions brings back how a page was; deleted pages wait in the bin under Pages.
- Photos straight off a phone are fine: big ones are made smaller before they are sent.
- **Journal**: Farm admin → Journal, or "Write a new entry" on the Journal page. A "short note" shows just its title on the Journal page.
- Products, prices, stock and the notice bar are under Farm admin as before.

How it works: a page is JSON made of sections, rows, columns and blocks, stored in the `pages` table with a published copy and a draft. `public/js/blocks.js` turns it into HTML both on the server and in the editor, so the two always match. Everything an admin saves is cleaned on the server first (`cleanDoc` in `src/pages.js`, `cleanHtml` in `src/site.js`). The tables and the first set of pages (`src/content/pages.js`) are created by themselves the first time the new code runs, including anything changed earlier with the older editing tool (`site_blocks`). After that the pages live in the database, and changing `src/content/pages.js` does nothing.

The old Google Site's photos are in `public/images/products`, `ninho` and `family`. `src/old-site-photos.js` puts them in place once per database (it fills empty spots only, and saves a version of each page first).

Journal entries are in the `posts` table; `src/content/journal.js` only holds the first ones, which the setup script copies in. Signing in is tied to the admin's current password, so changing a password (`npm run create-admin`) signs out every session.

## Going online

Vercel's free plan does not allow commercial use, so the plan is **Netlify** (its free plan does), with the database on **Supabase** (or Neon). The code also still runs on Vercel (`vercel.json`, `api/index.js`) if that changes.

### Netlify
- `netlify.toml` serves `public/` directly and sends every other request to `netlify/functions/app.mjs`, which runs the Express app. Product photos go to **Netlify Blobs** and are served from `/photos/...`.
- Environment variables: the database connection (`DATABASE_URL`, or `SUPABASE_DATABASE_URL` as Netlify's Supabase extension names it), `SESSION_SECRET` (long random), `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, and `GMAIL_APP_PASSWORD` for the emails to the farm. Before Razorpay is ready, `ALLOW_PRACTICE_PAYMENTS=1` runs a trial copy with a banner on every page.
- The account is older than Netlify's monthly credits, so publishing often is fine.
- Requests are limited to 6 MB, so photos are made smaller in the browser before they are sent (4 MB at most).
- `netlify/functions/keep-awake.mjs` runs every 6 hours: it touches the database so a free Supabase project is never paused for being idle, releases unpaid stock holds even when nobody visits, and tries again with emails that did not go out. Netlify only runs it on the published site.

### Database
- Supabase: create a project, copy the **Transaction pooler** connection string (port 6543), then from this computer run `DATABASE_URL='postgresql://...' npm run setup` (tables with row level security on, admin login from `.env`, the product list). Free projects pause after a week with little activity; restoring is a click in the Supabase dashboard.
- Neon works the same way with its connection string.

### Where it lives now
- Site: https://saakav-natural-farm.netlify.app on Saee's Netlify team (free plan). Code runs in US East (Ohio); the free plan can't move it to Mumbai.
- Database: Supabase project `saakav-natural-farm` (organisation "Sākav Natural Farm", free plan), East US (Ohio), next to the site's code. The public Data API is switched off; the site connects directly through the transaction pooler.
- Code: public GitHub repository `SwastiSaee/saakav-natural-farm` (branch `main`). Anyone can read it, but only people Saee has invited can change it. It is public because Netlify's free plan only publishes pushes to a private repository when they come from the account that owns the site. **Netlify is connected to it: every push to `main` publishes the site.** Other branches and pull requests are not built. Netlify reads the repository with a read-only deploy key.
- To publish from this folder without GitHub: `BROWSER=none npx netlify-cli deploy --prod`. Push the same code too, or the next push will undo it.
- Real Razorpay keys have been in Netlify since 30 December 2026 (Production only). Without them the site turns back into a trial copy: pretend payments, a notice on every page, and hidden from search engines.

### Razorpay webhook
`https://<your domain>/webhooks/razorpay` for `payment.captured` and `order.paid`.

Online, unpaid holds are released whenever someone opens the shop, basket or admin, so there is no timer to run. The login attempt limit is kept per server instance.

## Before going live

- Set real stock counts (the seed puts 10 of each priced item, 1 of each crochet piece) and real prices for the "price on request" items.
- Add the few photos still listed in PHOTOS-NEEDED.md.
- Place one small real order and refund it, to be sure live payments work. Then remove `ALLOW_PRACTICE_PAYMENTS` from Netlify.
- Decide delivery charges and serviceable pincodes (Admin → Settings has the delivery charge).
