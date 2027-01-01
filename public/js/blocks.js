// What a page is made of, and how it is drawn. Used by the server (to show pages to visitors)
// and by the page editor in the browser, so what the farm edits is exactly what visitors get.
//
// A page is { v: 1, sections: [ { id, ...look, rows: [ { id, va, cols: [ { id, w, blocks: [ block ] } ] } ] } ] }.
// A block is { id, type, ...fields } and some blocks hold a list of items (cards, photos, buttons).
// Column widths (w) add up to 12.

export const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
export const newId = (p = 'b') => p + Math.random().toString(36).slice(2, 10);

// ---------- what each block can hold ----------
// Field kinds: 'html' formatted text · 'str' plain text · 'img' photo address · 'href' link · 'bool'
// · 'ids' list of numbers · [a, b, c] one of these (the first is the default) · { min, max, def } a number
const SHAPES = ['natural', 'landscape', 'wide', 'square', 'portrait', 'circle'];
const PER = ['3', '2', '4', '1'];
const FOCUS = { fx: { min: 0, max: 100, def: 50 }, fy: { min: 0, max: 100, def: 50 } };
const PHOTO = { src: 'img', alt: 'str', ...FOCUS };

export const TYPES = {
  text: { name: 'Text', fields: { html: 'html', box: ['none', 'paper', 'leaf', 'soil'] } },
  photo: {
    name: 'Photo',
    fields: { ...PHOTO, caption: 'str', href: 'href', width: { min: 15, max: 100, def: 100 }, align: ['center', 'left', 'right'], shape: SHAPES },
  },
  gallery: { name: 'Photo gallery', fields: { look: ['grid', 'slides'], per: PER, shape: ['square', 'landscape', 'wide', 'portrait', 'natural'] }, item: { ...PHOTO, caption: 'str' } },
  cards: { name: 'Cards', fields: { look: ['grid', 'profile'], per: PER, shape: ['square', 'landscape', 'wide', 'portrait'] }, item: { ...PHOTO, href: 'href', html: 'html', anchor: 'str' } },
  buttons: { name: 'Buttons', fields: { align: ['left', 'center', 'right'] }, item: { label: 'str', href: 'href', look: ['primary', 'plain'] } },
  links: { name: 'List of links', fields: {}, item: { title: 'str', note: 'str', href: 'href' } },
  faq: { name: 'Fold-out text', fields: {}, item: { title: 'str', html: 'html', open: 'bool' } },
  divider: { name: 'Line', fields: { look: ['full', 'short'] } },
  space: { name: 'Empty space', fields: { size: { min: 8, max: 240, def: 40 } } },
  video: { name: 'Video', fields: { url: 'str', caption: 'str' } },
  map: { name: 'Map', fields: { q: 'str', height: { min: 180, max: 640, def: 340 } } },
  products: { name: 'Shop products', fields: { title: 'str', more: 'str', cat: 'str', count: { min: 1, max: 24, def: 4 }, pick: 'ids' } },
  journal: { name: 'Journal entries', fields: { title: 'str', more: 'str', count: { min: 1, max: 24, def: 3 } } },
  reviews: { name: 'Customer reviews', fields: { title: 'str', count: { min: 1, max: 24, def: 3 } } },
  // Parts of the site that fill themselves in. Each belongs to one page and cannot be removed from it.
  shop: { name: 'The shop', fields: {}, only: 'shop' },
  entries: { name: 'All journal entries', fields: {}, only: 'journal' },
  menu: { name: 'Links to your pages', fields: {}, only: 'footer', free: true },
};

export const SECTION = {
  bg: ['none', 'paper', 'leaf', 'soil', 'dark', 'photo'],
  image: 'img', ...FOCUS,
  shade: { min: 0, max: 90, def: 45 },
  height: ['auto', 'medium', 'tall'],
  width: ['wide', 'narrow', 'center', 'full'],
  pad: ['m', 's', 'l'],
};
export const ROW_VA = ['top', 'center', 'bottom'];

const defaultOf = (k) => (Array.isArray(k) ? k[0] : typeof k === 'object' ? k.def : k === 'bool' ? false : k === 'ids' ? [] : '');
export const defaults = (fields) => Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, defaultOf(v)]));

export const makeItem = (type, over = {}) => ({ id: newId('i'), ...defaults(TYPES[type].item), ...over });
export function makeBlock(type, over = {}) {
  const t = TYPES[type];
  const b = { id: newId('b'), type, ...defaults(t.fields), ...over };
  if (t.item) b.items = (over.items || []).map((i) => makeItem(type, i));
  return b;
}
export const makeCol = (blocks = [], w = 12) => ({ id: newId('c'), w, blocks });
export const makeRow = (cols, va = 'top') => ({ id: newId('r'), va, cols });
export const makeSection = (rows, over = {}) => ({ id: newId('s'), ...defaults(SECTION), ...over, rows });

/** Every block on a page, with where it sits. */
export function* eachBlock(doc) {
  for (const sec of doc?.sections || []) for (const row of sec.rows) for (const col of row.cols) for (const blk of col.blocks) yield { sec, row, col, blk };
}
export const hasType = (doc, ...types) => { for (const { blk } of eachBlock(doc)) if (types.includes(blk.type)) return true; return false; };

// ---------- helpers for drawing ----------
const rupees = (paise) => '₹' + (paise / 100).toLocaleString('en-IN', { minimumFractionDigits: paise % 100 ? 2 : 0, maximumFractionDigits: 2 });
export const textOf = (html) => String(html || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();
const isBlank = (html) => !textOf(html) && !/<(img|hr)\b/i.test(html || '');

/** The farm's email address always follows Settings: links marked contact-email are filled in here. */
function fillEmail(html, ctx) {
  if (!html || !html.includes('contact-email')) return html || '';
  return html.replace(/<a\b[^>]*\bclass="([^"]*\bcontact-email\b[^"]*)"[^>]*>[\s\S]*?<\/a>/g,
    (_, cls) => `<a class="${esc(cls)}" href="mailto:${esc(ctx.email)}"${ctx.edit ? ' contenteditable="false" title="The email address from Settings"' : ''}>${esc(ctx.email)}</a>`);
}

const linkAttrs = (href) => `href="${esc(href)}"${/^https?:/i.test(href) ? ' rel="noopener" target="_blank"' : ''}`;
const focus = (o) => ((o.fx ?? 50) === 50 && (o.fy ?? 50) === 50 ? '' : ` style="object-position:${+o.fx}% ${+o.fy}%"`);
const img = (o, ctx) => `<img src="${esc(o.src)}" alt="${esc(o.alt)}"${ctx.edit ? ' draggable="false" decoding="sync"' : ' loading="lazy"'}${focus(o)}>`;

// In the editor, text can be typed into (data-f names the field) and empty photos show an "add" button.
const rich = (ctx, field, cls = '', hint = 'Type here') => (ctx.edit ? ` class="txt ${cls}" data-f="${field}" contenteditable="true" spellcheck="true" data-hint="${hint}"` : ` class="txt ${cls}"`);
const plain = (ctx, field, hint) => (ctx.edit ? ` data-f="${field}" data-plain contenteditable="plaintext-only" spellcheck="true" data-hint="${hint}"` : '');
const addPhoto = (label = 'Add a photo') => `<button type="button" class="ed-add-photo" data-act="photo">${label}</button>`;
const addItem = (label) => `<button type="button" class="ed-add-item" data-act="add-item">+ ${label}</button>`;
const item = (ctx, it) => (ctx.edit ? ` data-item="${esc(it.id)}"` : '');

const YT = /(?:youtube(?:-nocookie)?\.com\/(?:watch\?(?:[^#]*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([\w-]{11})/i;
const VIMEO = /vimeo\.com\/(?:video\/)?(\d{6,12})/i;
export function videoEmbed(url) {
  let m = String(url || '').match(YT);
  if (m) return `https://www.youtube-nocookie.com/embed/${m[1]}?rel=0`;
  m = String(url || '').match(VIMEO);
  return m ? `https://player.vimeo.com/video/${m[1]}` : null;
}

export function journalCard(p) {
  const href = `/journal/${esc(p.slug)}`;
  const pic = p.cover ? `<img src="${esc(p.cover)}" alt="" loading="lazy">` : '';
  return `<article class="journal-card ${p.note ? 'is-note' : ''}">
  ${pic && !p.note ? `<a href="${href}" tabindex="-1" aria-hidden="true">${pic}</a>` : pic}
  <div class="journal-card-body">
    <time datetime="${esc(p.date)}" class="muted small-text">${esc(p.dateLabel)}</time>
    <h3>${p.note ? esc(p.title) : `<a href="${href}">${esc(p.title)}</a>`}</h3>
    ${p.excerpt ? `<p>${esc(p.excerpt)}</p>` : ''}${p.author ? `<p class="muted small-text">by ${esc(p.author)}</p>` : ''}
  </div>
</article>`;
}

/** Which products a "Shop products" block shows. */
export function chooseProducts(b, products = []) {
  if (b.pick?.length) return b.pick.map((id) => products.find((p) => p.id === id)).filter(Boolean);
  const inCat = b.cat ? products.filter((p) => p.category === b.cat) : products;
  const ready = inCat.filter((p) => !p.enquire && p.stock > 0);
  return (ready.length || !b.cat ? ready : inCat).slice(0, b.count);
}

const headRow = (b, ctx, href, titleHint) => (b.title || b.more || ctx.edit
  ? `<div class="section-head"><h2 class="section-title"${plain(ctx, 'title', titleHint)}>${esc(b.title)}</h2>${b.more || ctx.edit ? `<a href="${esc(href)}"${plain(ctx, 'more', 'Link words (optional)')}>${esc(b.more)}</a>` : ''}</div>` : '');

// ---------- drawing each block ----------
const DRAW = {
  text(b, ctx) {
    if (!ctx.edit && isBlank(b.html)) return '';
    return `<div${rich(ctx, 'html')}>${fillEmail(b.html, ctx)}</div>`;
  },

  photo(b, ctx) {
    if (!b.src) return ctx.edit ? addPhoto() : '';
    const pic = img(b, ctx);
    const cap = b.caption || ctx.edit ? `<figcaption${plain(ctx, 'caption', 'Caption (optional)')}>${esc(b.caption)}</figcaption>` : '';
    return `<figure class="ph al-${b.align} sh-${b.shape}" style="width:${+b.width}%"><div class="ph-frame">${b.href && !ctx.edit ? `<a ${linkAttrs(b.href)}>${pic}</a>` : pic}</div>${cap}</figure>`;
  },

  gallery(b, ctx) {
    const items = b.items.filter((i) => i.src);
    if (!items.length) return ctx.edit ? addPhoto('Add photos') : '';
    const figs = items.map((i) => `<figure class="ph sh-${b.shape}"${item(ctx, i)}><div class="ph-frame">${ctx.edit ? img(i, ctx) : `<a href="${esc(i.src)}" data-zoom>${img(i, ctx)}</a>`}</div>${i.caption || ctx.edit ? `<figcaption${plain(ctx, 'caption', 'Caption (optional)')}>${esc(i.caption)}</figcaption>` : ''}</figure>`).join('');
    const add = ctx.edit ? `<button type="button" class="ed-add-item" data-act="photo">+ Add photos</button>` : '';
    if (b.look === 'slides') {
      return `<div class="slides" data-slides><div class="slides-track" tabindex="0" role="group" aria-label="Photos">${figs}</div>
        <button type="button" class="slides-btn prev" data-slide="-1" aria-label="Previous photo">‹</button><button type="button" class="slides-btn next" data-slide="1" aria-label="Next photo">›</button></div>${add}`;
    }
    return `<div class="gal per-${b.per}">${figs}</div>${add}`;
  },

  cards(b, ctx) {
    const items = ctx.edit ? b.items : b.items.filter((i) => i.src || !isBlank(i.html));
    if (!items.length && !ctx.edit) return '';
    const cards = items.map((i) => {
      const id = i.anchor ? ` id="${esc(i.anchor)}"` : '';
      let pic = '';
      if (i.src) pic = `<div class="ci-photo">${i.href && !ctx.edit ? `<a ${linkAttrs(i.href)}>${img(i, ctx)}</a>` : img(i, ctx)}</div>`;
      else if (ctx.edit) pic = `<div class="ci-photo is-empty">${addPhoto()}</div>`;
      const text = ctx.edit || !isBlank(i.html) ? `<div${rich(ctx, 'html', 'ci-text', 'Name and a few words')}>${fillEmail(i.html, ctx)}</div>` : '';
      return `<article class="ci sh-${b.shape}"${id}${item(ctx, i)}>${pic}${text}</article>`;
    }).join('');
    return `<div class="cards look-${b.look} per-${b.per}">${cards}${ctx.edit ? addItem('Add a card') : ''}</div>`;
  },

  buttons(b, ctx) {
    const items = ctx.edit ? b.items : b.items.filter((i) => i.label && i.href);
    if (!items.length && !ctx.edit) return '';
    const all = items.map((i) => (ctx.edit
      ? `<span class="btn b-${i.look}${i.href ? '' : ' no-link'}"${item(ctx, i)}><span${plain(ctx, 'label', 'Button')}>${esc(i.label)}</span></span>`
      : `<a class="btn b-${i.look}" ${linkAttrs(i.href)}>${esc(i.label)}</a>`)).join('');
    return `<div class="btn-row al-${b.align}">${all}${ctx.edit ? addItem('Button') : ''}</div>`;
  },

  links(b, ctx) {
    if (!b.items.length && !ctx.edit) return '';
    const all = b.items.map((i) => {
      const inner = `<span class="fam-name"${plain(ctx, 'title', 'Name')}>${esc(i.title)}</span>${i.note || ctx.edit ? `<span class="fam-aka"${plain(ctx, 'note', 'Small note')}>${esc(i.note)}</span>` : ''}`;
      return `<li${item(ctx, i)}>${i.href && !ctx.edit ? `<a ${linkAttrs(i.href)}>${inner}</a>` : `<span class="fam-row">${inner}</span>`}</li>`;
    }).join('');
    return `<ul class="family-list">${all}</ul>${ctx.edit ? addItem('Add a line') : ''}`;
  },

  faq(b, ctx) {
    if (!b.items.length && !ctx.edit) return '';
    if (ctx.edit) {
      return `<div class="faq">${b.items.map((i) => `<div class="faq-item is-open"${item(ctx, i)}><div class="faq-q"><span${plain(ctx, 'title', 'Heading or question')}>${esc(i.title)}</span></div><div${rich(ctx, 'html', 'faq-a', 'The text that folds out')}>${fillEmail(i.html, ctx)}</div></div>`).join('')}</div>${addItem('Add another')}`;
    }
    return `<div class="faq">${b.items.filter((i) => i.title).map((i) => `<details class="faq-item"${i.open ? ' open' : ''}><summary class="faq-q"><span>${esc(i.title)}</span></summary><div class="txt faq-a">${fillEmail(i.html, ctx)}</div></details>`).join('')}</div>`;
  },

  divider: (b) => `<hr class="line line-${b.look}">`,
  space: (b) => `<div class="gap" style="height:${+b.size}px" aria-hidden="true"></div>`,

  video(b, ctx) {
    const src = videoEmbed(b.url);
    if (!src) return ctx.edit ? `<div class="ed-blank">Paste a YouTube or Vimeo link in the panel to show the video here.</div>` : '';
    // YouTube refuses to play unless it is told which site it is on, hence the referrer policy.
    return `<figure class="vid"><div class="vid-frame"><iframe src="${esc(src)}" title="${esc(b.caption || 'Video')}" loading="lazy" allowfullscreen allow="fullscreen; picture-in-picture; encrypted-media" referrerpolicy="strict-origin-when-cross-origin"></iframe></div>${b.caption || ctx.edit ? `<figcaption${plain(ctx, 'caption', 'Caption (optional)')}>${esc(b.caption)}</figcaption>` : ''}</figure>`;
  },

  map(b, ctx) {
    if (!b.q) return ctx.edit ? `<div class="ed-blank">Type a place in the panel to show it on a map.</div>` : '';
    return `<iframe class="map" style="height:${+b.height}px" src="https://www.google.com/maps?q=${encodeURIComponent(b.q)}&amp;output=embed" title="Map: ${esc(b.q)}" loading="lazy" referrerpolicy="strict-origin-when-cross-origin"></iframe>`;
  },

  products(b, ctx) {
    const list = chooseProducts(b, ctx.products);
    if (!list.length) return ctx.edit ? `${headRow(b, ctx, '/shop', 'Heading (optional)')}<div class="ed-blank">Nothing to show just now: products appear here when they are in stock.</div>` : '';
    return `${headRow(b, ctx, b.cat ? `/shop?c=${encodeURIComponent(b.cat)}` : '/shop', 'Heading (optional)')}<ul class="products products-compact">${list.map((p) => `<li class="product${!p.enquire && p.stock <= 0 ? ' is-out' : ''}"><a href="${esc(p.url)}" class="product-link">
      <div class="product-photo">${p.image ? `<img src="${esc(p.image)}" alt="${esc(p.name)}" loading="lazy">` : `<span class="photo-placeholder" aria-hidden="true">${esc(p.name.charAt(0))}</span>`}${!p.enquire && p.stock <= 0 ? '<span class="tag tag-out">Out of stock</span>' : ''}</div>
      <div class="product-body"><h3 class="product-name">${esc(p.name)}</h3><div class="price${p.enquire ? ' on-request' : ''}">${p.enquire ? 'Price on request' : `${rupees(p.price)} <span class="unit">/ ${esc(p.unit)}</span>`}</div></div></a></li>`).join('')}</ul>`;
  },

  journal(b, ctx) {
    const list = (ctx.posts || []).slice(0, b.count);
    if (!list.length) return ctx.edit ? `${headRow(b, ctx, '/journal', 'Heading (optional)')}<div class="ed-blank">Journal entries will show here once there are some.</div>` : '';
    return `${headRow(b, ctx, '/journal', 'Heading (optional)')}<div class="journal-list">${list.map(journalCard).join('')}</div>`;
  },

  reviews(b, ctx) {
    const list = (ctx.reviews || []).slice(0, b.count);
    if (!list.length && !ctx.edit) return '';
    const title = b.title || ctx.edit ? `<div class="section-head"><h2 class="section-title"${plain(ctx, 'title', 'Heading (optional)')}>${esc(b.title)}</h2><a href="/review">Write a review</a></div>` : '';
    if (!list.length) return `${title}<div class="ed-blank">Reviews show here once you add some in Farm admin → Reviews. Until then visitors do not see this.</div>`;
    return `${title}<div class="reviews">${list.map((v) => `<figure class="review"><blockquote>${esc(v.quote)}</blockquote><figcaption><strong>${esc(v.name)}</strong>${v.about ? `<span>${esc(v.about)}</span>` : ''}</figcaption></figure>`).join('')}</div>`;
  },

  shop: (b, ctx) => ctx.slots?.shop || (ctx.edit ? '<div class="ed-blank">The shop shows here.</div>' : ''),
  entries: (b, ctx) => ((ctx.posts || []).length ? `<div class="journal-list">${ctx.posts.map(journalCard).join('')}</div>` : '<p class="empty">Nothing here yet. Please check back soon.</p>'),
  menu: (b, ctx) => `<nav class="footer-links" aria-label="Footer">${(ctx.menu || []).flatMap((m) => [m, ...(m.kids || [])]).map((m) => `<a ${linkAttrs(m.href)}>${esc(m.label)}</a>`).join('')}</nav>`,
};

export function renderBlock(b, ctx = {}) {
  const inner = DRAW[b.type]?.(b, ctx) ?? '';
  if (!inner && !ctx.edit) return '';
  const box = b.box && b.box !== 'none' ? ` box box-${b.box}` : '';
  return `<div class="blk b-${b.type}${box}"${ctx.edit ? ` data-blk="${esc(b.id)}"` : ''}>${inner}</div>`;
}

export function renderSection(sec, ctx = {}) {
  const rows = sec.rows.map((row) => {
    const cols = row.cols.map((col, i) => {
      const inner = col.blocks.map((b) => renderBlock(b, ctx)).join('\n');
      if (!ctx.edit) return { inner, w: col.w };
      const empty = col.blocks.length ? '' : `<div class="ed-empty" data-empty="${esc(col.id)}"><button type="button" data-act="fill" data-type="text">Text</button><button type="button" data-act="fill" data-type="photo">Photo</button><button type="button" data-act="fill-more">Something else</button></div>`;
      const split = i < row.cols.length - 1 ? `<span class="ed-split" data-split="${i}" title="Drag to change the widths"></span>` : '';
      return { inner: inner + empty + split, w: col.w, id: col.id };
    });
    if (!ctx.edit && !cols.some((c) => c.inner)) return '';
    const many = cols.length > 1;
    return `<div class="cols${many ? ` many n-${cols.length} va-${row.va}` : ''}"${many ? ` style="--cols:${cols.map((c) => `minmax(0,${+c.w}fr)`).join(' ')}"` : ''}${ctx.edit ? ` data-row="${esc(row.id)}"` : ''}>${cols.map((c) => `<div class="col"${c.id ? ` data-col="${esc(c.id)}"` : ''}>${c.inner}</div>`).join('')}</div>`;
  }).join('\n');
  const hasPhoto = sec.bg === 'photo' && sec.image;
  if (!ctx.edit && !rows.trim() && !(hasPhoto && sec.height !== 'auto')) return ''; // nothing in it: leave no gap
  const bg = sec.bg === 'photo' && !hasPhoto ? 'none' : sec.bg; // no photo chosen yet: plain, so the text can be read
  const cls = ['sec', `bg-${bg}`, `w-${sec.width}`, `pad-${sec.pad}`, `h-${sec.height}`];
  if (bg !== 'none') cls.push('has-bg');
  if (hasPhoto || bg === 'dark') cls.push('on-dark');
  const style = hasPhoto ? ` style="background-image:url('${esc(sec.image)}');background-position:${+sec.fx}% ${+sec.fy}%;--shade:${+sec.shade / 100}"` : '';
  return `<section class="${cls.join(' ')}" id="${esc(sec.id)}"${ctx.edit ? ` data-sec="${esc(sec.id)}"` : ''}${style}><div class="sec-in">${rows}</div></section>`;
}

export const renderDoc = (doc, ctx = {}) => (doc?.sections || []).map((s) => renderSection(s, ctx)).join('\n');

/** Places on a page a link can jump to: sections and cards, named by their first heading. */
export function spotsOf(doc) {
  const out = [];
  const heading = (html) => { const m = String(html || '').match(/<h[1-4][^>]*>([\s\S]*?)<\/h[1-4]>/i); return m ? textOf(m[1]) : ''; };
  for (const sec of doc?.sections || []) {
    let label = '';
    const cards = [];
    for (const { blk } of eachBlock({ sections: [sec] })) {
      label ||= heading(blk.html) || (['products', 'journal'].includes(blk.type) ? blk.title : '');
      if (blk.type === 'cards') for (const i of blk.items) if (i.anchor) cards.push({ id: i.anchor, label: heading(i.html) || textOf(i.html).slice(0, 40) || i.anchor });
    }
    if (label) out.push({ id: sec.id, label });
    out.push(...cards);
  }
  return out;
}
