# Sākav Natural Farm website

Order website for a small family farm: https://saakav-natural-farm.netlify.app. Node 24, Express, EJS, plain CSS and JavaScript, no build step. The README has the details.

## Publishing: always push to main

- When a change is done and tested, commit it to `main` and push to `origin main`. Do not leave it on another branch. Do not ask before pushing or merging: being asked for a change is the go-ahead to put it live.
- If the session started on another branch, bring the work into `main` (`git fetch origin && git checkout main && git pull && git merge <branch>`) and push `main`. If pushing to `main` is refused, open a pull request into `main` and merge it yourself, without asking first. If that is refused too, tell the user, in plain words, to press Merge on it.
- **Every push to `main` goes live by itself**: Netlify builds it in about a minute. There is no other publish step.
- The shop takes real money, so test first (below) and never push something half done.
- There is no limit to save pushes for: the farm's Netlify account is older than Netlify's monthly credits.
- After pushing, wait a minute or two, open the live site and check the change is there. If it is not, say so: the deploy may be waiting for approval in Netlify, or may have failed (a failed deploy leaves the old version up).
- To undo: `git revert` the commit and push, or in Netlify → Deploys open an earlier one and press "Publish deploy".

## What is not in the code

Products, prices, stock, orders, reviews, page text and photos, journal entries and settings live in the live database. Changing files here does not change them. The family does that on the live site, which works on a phone: Farm admin → Products, Orders, Reviews, Journal or Settings, or "Edit this page". If asked for one of these, say where to do it instead of editing code. `scripts/seed.js`, `src/content/pages.js` and `src/content/journal.js` only fill an empty database.

## Rules

- Never commit, print or ask for keys or passwords. They are in Netlify's environment variables and in `.env` (not in Git).
- **This repository is public: anyone can read every file and every old version.** Never commit customer details, orders, a copy of the database, private notes or family phone numbers. Add files by name, not with `git add -A`. If something private does get pushed, say so at once: deleting it later does not remove it from the history.
- Do not change or delete live orders, customers or other live data unless asked for exactly that.
- The code runs on SQLite (this computer) and Postgres (online). A database change must work on both, run by itself when the new code starts, be safe to run twice, and keep what the family has written. `src/old-site-photos.js` is an example.
- Customers can always order without signing in. Everything for running the farm stays behind the admin login.
- Look: simple, natural and calm, like the rest of the site. Write the name as "Sākav". Do not name the farm's town or district in public, except in the directions on the Visit & contact page (the farm asked for those).
- Use plain words with the user and the family.

## Testing

```
npm install
cp -n .env.example .env     # leave the Razorpay lines empty: payments are then pretend
npm run seed                # fills a local database in data/
npm start                   # http://localhost:3000
```

Open the pages you changed, at phone width too. If you touched the shop, place an order all the way through.
