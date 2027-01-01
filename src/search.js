// What search engines such as Google, and link previews in WhatsApp, are told about the site:
// addresses, titles, short descriptions, and the list of pages in /sitemap.xml.
import { CATEGORIES, listShopProducts } from './db.js';
import { listPages, pageUrl } from './pages.js';
import { listPosts, slugify } from './site.js';
import { SITE, rupees } from './util.js';
import { eachBlock } from '../public/js/blocks.js';

const FARM = 'Sākav Natural Farm';
// Names people may type instead. Search engines read these; visitors do not see them.
const ALSO = ['Sakav Natural Farm', 'Saakav Natural Farm', 'Sakav', 'Saakav'];

/** The product's own page. The number finds it, so the words may change with the name. */
export const productPath = (p) => `/shop/${slugify(p.name)}-${p.id}`;
export const categoryPath = (c) => `/shop?c=${c.key}`;
export const categoryOf = (p) => CATEGORIES.find((c) => c.key === p.category);
export const full = (path) => (/^https?:/.test(path) ? path : SITE + path);

/** Cut at a word, so it reads well in the results. */
const short = (text, max = 160) => (text.length <= max ? text : text.slice(0, max - 1).replace(/[\s,;.]+\S*$/, '') + '…');
const sentences = (text) => String(text || '').split('\n').map((l) => l.trim()).filter(Boolean).map((l) => (/[.!?]$/.test(l) ? l : l + '.')).join(' ');

/** 'Black Gram (उडीद) · Seeds': the Marathi name too, as many people search with it. */
export function productTitle(p) {
  const c = categoryOf(p);
  const kind = c?.inTitle && !p.name.toLowerCase().includes(c.inTitle.toLowerCase().replace(/s$/, '')) ? ` · ${c.inTitle}` : '';
  return p.name + (p.name_local ? ` (${p.name_local})` : '') + kind;
}
export function productDescription(p) {
  const price = p.enquire_only ? 'Price on request.' : `${rupees(p.price_paise)} for ${p.unit}.`;
  return short(`${p.name} from ${FARM}. ${price} ${sentences(p.description) || categoryOf(p)?.blurb || ''}`.trim());
}
export const categoryDescription = (c, products) => short(`${c.blurb} ${products.map((p) => p.name).join(', ')}.`);

/** Lets Google show the price and whether it is in stock. Only for what can be ordered online. */
export function productData(p) {
  const c = categoryOf(p);
  const url = full(productPath(p));
  const data = [{
    '@type': 'BreadcrumbList',
    itemListElement: [['Shop', '/shop'], ...(c ? [[c.label, categoryPath(c)]] : []), [p.name, productPath(p)]]
      .map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: full(path) })),
  }];
  if (!p.enquire_only) {
    data.push({
      '@type': 'Product', name: p.name, ...(p.name_local ? { alternateName: p.name_local } : {}), url, sku: String(p.id),
      description: productDescription(p), ...(p.image ? { image: full(p.image) } : {}), brand: { '@type': 'Brand', name: FARM },
      offers: {
        '@type': 'Offer', url, price: (p.price_paise / 100).toFixed(2), priceCurrency: 'INR',
        availability: `https://schema.org/${p.stock > 0 ? 'InStock' : 'OutOfStock'}`,
      },
    });
  }
  return data;
}
export const homeData = (email) => [
  { '@type': 'WebSite', name: FARM, alternateName: ALSO, url: SITE + '/' },
  { '@type': 'Organization', name: FARM, alternateName: ALSO, url: SITE + '/', email },
];
/** As it goes inside a <script>: no "<" that could end it. */
export const dataScript = (items) => JSON.stringify({ '@context': 'https://schema.org', '@graph': items }).replace(/</g, '\\u003c');

/** The first photo on a page, for link previews. */
export function firstPhoto(doc) {
  for (const { blk } of eachBlock(doc)) {
    const src = blk.type === 'photo' ? blk.src : blk.items?.find((i) => i.src)?.src;
    if (src) return src;
  }
  return null;
}

/** The code inside the tag Google Search Console gives, whether the whole tag or just the code is pasted. */
export const googleCode = (pasted) => (String(pasted || '').match(/content=["']([\w-]{20,100})["']/) || String(pasted || '').trim().match(/^([\w-]{20,100})$/) || [])[1] || null;

const xml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export async function sitemap() {
  const [pages, products, posts] = [await listPages(), await listShopProducts(), await listPosts()];
  const urls = [
    ...pages.filter((p) => p.live && p.kind !== 'footer').map((p) => [pageUrl(p), p.published_at]),
    ...CATEGORIES.filter((c) => products.some((p) => p.category === c.key)).map((c) => [categoryPath(c)]),
    ...products.map((p) => [productPath(p)]),
    ...posts.filter((p) => !p.note).map((p) => [`/journal/${p.slug}`]),
  ];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${
    urls.map(([path, when]) => `<url><loc>${xml(full(path))}</loc>${when ? `<lastmod>${when.slice(0, 10)}</lastmod>` : ''}</url>`).join('\n')}\n</urlset>\n`;
}
