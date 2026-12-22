// The site's first set of pages, copied into the database the first time it runs. After that the
// farm edits them on the site and this file is no longer used.
//
// t(key, html) and p(key, url) return what an admin had already changed with the older
// "edit this page" tool (site_blocks), or the original given here.
import { makeSection as S, makeRow as R, makeCol as C, makeBlock as B } from '../../public/js/blocks.js';
import { POLICIES } from './policies.js';

const EMAIL = '<a class="contact-email" href="mailto:">email</a>';
const text = (html, over = {}) => B('text', { html, ...over });
const one = (...blocks) => [R([C(blocks)])];

const animals = (t, p) => B('cards', {
  look: 'grid', per: '3', shape: 'square', sync: 'animals',
  items: [
    { src: p('photo.hanu', '/images/animals/hanu.jpg'), alt: 'Hanu, a golden dog, lying in the evening sun', html: t('family.hanu', '<h3>Hanu</h3><p>A 2-year old doggo who loves sleeping, going on walks, working on the farm, digging holes, bullying monkeys and guarding the milk in the kitchen.</p>') },
    { src: p('photo.bittu', '/images/animals/bittu.jpg'), alt: 'Bittu, a black and white cat, resting on a wall', html: t('family.bittu', '<h3>Bittu</h3><p>A mysterious, nonchalant cat by day and professional cuddler by night. Magically appears whenever fresh chapatis are cooked in the kitchen.</p>') },
    { src: p('photo.pamu', '/images/animals/pamu.jpg'), alt: 'Pamu, a calico cat, looking at the camera', html: t('family.pamu', '<h3>Pamu</h3><p>Mama cat of four, loves giving and receiving kisses and a world champion at hiding from guests.</p>') },
  ],
});

const home = (t, p) => [
  S(one(
    text(`<h1>${t('home.hero-title', 'Sākav')}</h1><p class="lead">${t('home.hero-line', 'a bridge that connects people to the soil, the city to the village, and souls to each other')}</p>`),
    B('buttons', { items: [{ label: 'Visit the shop', href: '/shop', look: 'primary' }, { label: 'Meet the family', href: '/about', look: 'plain' }] }),
  ), { bg: 'photo', image: p('home.hero', '/images/journal/sky.jpg'), fy: 60, shade: 45, height: 'tall' }),
  S([R([
    C([text(t('home.who', `<h2>Who are we?</h2>
<p class="lead">We’re a family of four, figuring out our way through life. Each of us follows very different passions, but what ties us together is the shared dream of living happy, healthy, and independent.</p>
<p>Back in 2016, we stepped away from the traditional schooling system, searching for something more meaningful. By 2022, tired of the rush of city life and longing for fresh air, good food, and starry skies, we found our answer — a little piece of farmland we now call Sākav.</p>
<p><a href="/journal/who-are-we">Read our story in the journal →</a></p>`))], 7),
    C([B('links', { items: [
      { title: 'Vitthal', note: 'aka Baba', href: '/about#vitthal' },
      { title: 'Pallavi', note: 'aka Anu', href: '/about#pallavi' },
      { title: 'Saee', note: 'aka Saeetai', href: '/about#saee' },
      { title: 'Swasti', note: 'aka the favorite child', href: '/about#swasti' },
    ] })], 5),
  ], 'center')]),
  S(one(text('<h2>And the rest of the family</h2>'), animals(t, p))),
  S([R([
    C([B('photo', { src: p('photo.ninho-home', '/images/journal/ninho-early.jpg'), alt: 'Ninho, the stone house with a clay-tiled roof', shape: 'landscape' })], 5),
    C([text(t('home.ninho', `<h2>Our home, Ninho</h2>
<p class="lead">Meaning <em>nest</em> in Portuguese, our humble abode on the farm.</p>
<p>With stones for walls, mud for floor and tiles for roof, it keeps us warm on the cold days and cool on the hot ones!</p>
<p><a href="/ninho">Know more about its story →</a></p>`))], 7),
  ], 'center')]),
  S(one(B('products', { title: 'From the farm', more: 'See everything →', count: 4 }))),
  S(one(B('journal', { title: 'From the journal', more: 'All entries →', count: 2 }))),
  S(one(text(`<h2>${t('home.hello-title', 'Say hello')}</h2><p>Questions about our products, a visit, or just want to talk? Write to us at ${EMAIL}.</p>`))),
];

const person = (p, key, name, html) => ({ anchor: key, src: p(`photo.${key}`, `/images/family/${key}.jpg`), alt: name, html });

const about = (t, p) => [
  S(one(text(t('about.intro', '<h1>About us</h1><p class="lead">We’re a family of four, figuring out our way through life. Each of us follows very different passions, but what ties us together is the shared dream of living happy, healthy, and independent.</p>'))), { width: 'narrow' }),
  S(one(B('cards', {
    look: 'profile', per: '1', shape: 'square',
    items: [
      person(p, 'vitthal', 'Vitthal', t('about.vitthal', `<h2>Vitthal <span class="aka">aka Baba</span></h2>
<p>Vitthal is a 46 year old, mechanical engineer by profession. After working in the industry for 25 years, he decided to retire early to work towards growing natural, chemical-free food. He loves being close to the nature.</p>
<p>He is deeply passionate about meditation and yoga and is also interested in the revival of traditional knowledge. He enjoys experimenting new things, and is often found tinkering with machines.</p>`)),
      person(p, 'pallavi', 'Pallavi', t('about.pallavi', `<h2>Pallavi <span class="aka">aka Anu</span></h2>
<p>In her school days, Pallavi was very good at academics. She topped her board exams, only to understand that good marks hardly teach anything to be applied in real life.</p>
<p>After the birth of her two daughters, a lot of incidents led her to rethink and re-evaluate her faiths and beliefs. She likes to think that her unschooling journey started with them, continues today and will keep evolving… It is a journey within.</p>
<p>She enjoys exploring mathematics with kids, and conducts online classes in a fun, discussion like manner - pushing the students to think on their own instead of providing them with ready made answers.</p>
<p>She loves to crochet and experiment with her needles! You can find more about it <a href="/shop?c=crochet">here</a>. She enjoys working on the farm, and processing products, finding satisfaction in being able to share good food with her friends.</p>
<p>Above all, she loves connecting with and talking to new people!</p>
<div class="marathi" lang="mr"><p>दोन्ही मुलींच्या जन्मानंतर बरेच डोळे उघडणारे प्रसंग दिसायला लागले, त्यांच्या सोबतीने unschooling चा प्रवास चालू झाला तो चालूच आहे आणि राहिल. This is journey within.</p>
<p>मुलांसोबत गणित explore करायला आवडते, ऑनलाईन क्लासेस घेते.</p>
<p>क्रोशा करायला आवडते, यात वेगवेगळे प्रयोगही करते आहे. शेतातली कामे, प्रोसेसिंग करणे यातही मजा येते, स्वतःसाठी करताना मित्र मैत्रिणींनाही देऊ शकते याचे समाधान आहे. वेगवेगळ्या माणसांना भेटायला, बोलायला, जाणून घ्यायला आवडते.</p></div>`)),
      person(p, 'saee', 'Saee', t('about.saee', `<h2>Saee <span class="aka">aka Saeetai</span></h2>
<p>Saee is a 19-year-old with a passion for mathematics and computer science.</p>
<p>After leaving traditional schooling after 3rd grade, she discovered her love for problem-solving and explored her interests through various math camps, books, and undergraduate level courses. She has represented India twice at the European Girls’ Mathematical Olympiad, winning two bronze medals in the same. She has also been a student of Hindustani classical music for the past eight years and is almost always found singing loudly. She LOVES climbing mountains and has completed several hikes, exploring forts and trails around Pune.</p>
<p>Besides these, she enjoys teaching and sharing her love for mathematics, and is currently a faculty at <a href="https://www.raisingamathematician.com/" rel="noopener">Raising A Mathematician Foundation</a>. She directed the Online Math Club and was an organizer at the <a href="https://www.sophiefellowship.in/" rel="noopener">Sophie Fellowship</a> in 2024-2025.</p>
<p>At the farm, she is often found going on long walks, taking pictures of the sunset, or playing with the animals.</p>
<p>One of her biggest dreams is to make a change in the education system, encouraging children to think independently and come up with original and innovative ideas.</p>`)),
      person(p, 'swasti', 'Swasti', t('about.swasti', `<h2>Swasti <span class="aka">aka the favorite child</span></h2>
<p>Half of the crochet team: the <a href="/shop?c=crochet">crochet pieces</a> in our shop are woven with love by Pallavi and Swasti.</p>`)),
    ],
  })), { width: 'narrow', pad: 's' }),
  S(one(text('<h2>And the rest of the family</h2>'), animals(t, p))),
];

const ninho = (t, p) => [
  S(one(text(t('ninho.intro', '<h1>Ninho</h1><p class="lead">Meaning <em>nest</em> in Portuguese, our humble abode on the farm. With stones for walls, mud for floor and tiles for roof, it keeps us warm on the cold days and cool on the hot ones!</p>'))), { width: 'narrow' }),
  S([
    R([C([B('photo', { src: p('photo.ninho-main', '/images/journal/ninho-early.jpg'), alt: 'Ninho, the stone house with a clay-tiled roof, during construction', shape: 'wide' })])]),
    R([
      C([
        text(t('ninho.part-1', '<h3>The Foundation</h3><p>Built with stone and cement.</p>')),
        text(t('ninho.part-2', '<h3>Walls and Structure</h3><p>Due to some restrictions, we couldn’t use the traditional “white soil” we had hoped for as a binding material. Instead, the house was built primarily with stone, bound together with cement. All of these stones came from old houses that were torn down to make way for “modern” constructions, giving them a new life in Ninho.</p>')),
        B('photo', { src: p('photo.ninho-wall', '/images/journal/stone-wall.jpg'), alt: 'The stone walls of Ninho, lit by a lantern', shape: 'landscape' }),
      ], 6),
      C([
        text(t('ninho.part-3', '<h3>The Stairwell with Stories</h3><p>This wooden staircase, originally from Vitthal’s childhood home, has been around for at least 80 years. When we decided that our house would have a <i>poṭmālā</i> — a traditional attic, we knew right away that these very stairs should lead us there. As we climb them, they remind us to never forget where we come from.</p>')),
        text(t('ninho.part-4', '<h3>Traditional Tiles</h3><p>The roof is built with traditional clay tiles, carefully collected from old homes that were dismantled.</p>')),
        text(t('ninho.part-5', '<h3>Mud Flooring</h3><p>The floors of Ninho are made of mud, staying cool on hot days and warm on chilly ones. Each week, they are refreshed with a layer of cow dung mixed with aloe vera — a practice that keeps the home alive while also serving as a natural pest control.</p>')),
        text(t('ninho.part-6', '<h3><i>Devlyā</i></h3><p>Next to the main door are the <i>devlyā</i> — small, house-shaped spaces traditionally used for lighting diyas. At Ninho, they found a new purpose, becoming cozy homes for sparrow and bulbul families.</p>')),
      ], 6),
    ]),
    R([C([text('<p><a href="/journal/who-are-we">Read how we first moved in →</a></p>')])]),
  ], { pad: 's' }),
];

const contact = (t) => [
  S(one(text(t('contact.intro', '<h1>Visit &amp; contact</h1><p class="lead">We love connecting with and talking to new people. Write to us about our products, an order, volunteering on the farm, or anything else.</p>'))), { width: 'narrow' }),
  S(one(B('cards', {
    look: 'grid', per: '3',
    items: [
      { html: `<h3>Email</h3><p><a class="contact-email big-link" href="mailto:">email</a></p>` },
      { html: '<h3>About an order</h3><p>Please mention your order number (it starts with SNF-). You can find it on your order page.</p>' },
      { html: t('contact.volunteer', '<h3>Volunteering</h3><p>If you would like to spend time on the farm and help out, write to us and tell us a little about yourself.</p>') },
    ],
  })), { pad: 's' }),
];

const shop = (t) => [
  S(one(text(t('shop.intro', '<h1>Shop</h1><p class="lead">Grown, dried, milled and made by hand on the farm, in small batches. Pick what you need, pay online, and we will pack it and send it to you.</p>'))), { width: 'narrow' }),
  S(one(B('shop')), { pad: 's' }),
];

const journal = (t) => [
  S(one(text(t('journal.intro', '<h1>Journal</h1><p class="lead">Notes, recipes and stories from life on the farm.</p>'))), { width: 'narrow' }),
  S(one(B('entries'), text('<p class="small-text muted">Older posts live on our <a href="https://saakavnaturalfarm.blogspot.com/" rel="noopener">mini-blog</a>.</p>')), { pad: 's' }),
];

const footer = (t) => [
  S([R([
    C([text(`<h3>Sākav Natural Farm</h3><p class="muted">${t('footer.tagline', 'A bridge that connects people to the soil, the city to the village, and souls to each other.')}</p><p>${EMAIL}</p>`)], 5),
    C([B('menu')], 3),
    C([text('<p class="small-text muted">Online payments by Razorpay: UPI, cards and netbanking.</p>')], 4),
  ])], { pad: 's' }),
];

const doc = (sections) => ({ v: 1, sections });

/** All the first pages. kind: which part of the site it is ('page' = an ordinary page). */
export function firstPages(t, p) {
  return [
    { slug: 'home', title: 'Home', kind: 'home', doc: doc(home(t, p)) },
    { slug: 'shop', title: 'Shop', kind: 'shop', menu: true, doc: doc(shop(t)) },
    { slug: 'about', title: 'About us', kind: 'page', menu: true, doc: doc(about(t, p)) },
    { slug: 'ninho', title: 'Ninho, our home', menu_label: 'Ninho', kind: 'page', menu: true, doc: doc(ninho(t, p)) },
    { slug: 'journal', title: 'Journal', kind: 'journal', menu: true, doc: doc(journal(t)) },
    { slug: 'contact', title: 'Visit & contact', menu_label: 'Contact', kind: 'page', menu: true, doc: doc(contact(t)) },
    ...POLICIES.map((x) => ({
      slug: x.slug, title: x.title, kind: 'policy',
      doc: doc([S(one(text(t(`policy.${x.slug}`, x.html))), { width: 'narrow' })]),
    })),
    { slug: 'footer', title: 'Footer', kind: 'footer', doc: doc(footer(t)) },
  ];
}
