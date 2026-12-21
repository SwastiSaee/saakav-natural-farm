// The first journal entries, carried over from the farm's Google Site and Blogger blog
// (saakavnaturalfarm.blogspot.com). Newest first.
// The setup script copies these into the database once; after that, entries are written and edited
// from Farm admin → Journal, and this file is not used by the site.
// Blocks: { p } paragraph, { lead, p } paragraph with a bold start,
// { img, alt, caption } photo, { quote, by } quotation.

export const journal = [
  {
    slug: 'hanu-mom-to-six',
    title: 'Hanu is now a mom to six!',
    date: '2025-10-02',
    dateLabel: '2 October 2025',
    note: true, // a short update with no full write-up yet
    body: [],
  },
  {
    slug: 'when-life-gives-you-weeds',
    title: 'When life gives you weeds…',
    date: '2024-07-01',
    dateLabel: 'July 2024',
    author: 'Saee',
    cover: '/images/journal/kena.jpg',
    excerpt: '…you make fritters! Here’s how my आई taught me to make them.',
    body: [
      { p: '…you make fritters!' },
      { p: 'Here’s how my आई taught me to make them.' },
      { lead: 'Step 1:', p: 'Get out of the house and touch some grass. Literally - the main ingredient is going to be leaves and stems of plants which are traditionally considered harmful for the crop!' },
      { p: 'If you are unable to find these, it probably means that you believe in the ALL WEEDS ARE BAD propaganda and sprayed some chemicals to demolish the poor things (rest in peace 😔).' },
      { p: 'When observed closely, most weeds are actually extremely friendly (like the one we’ll be eating today 😋). Allow me to explain.' },
      { p: 'Almost annoyingly, weeds appear to be standing strong in all sorts of environments - from places with little to no water to those with too much of it! One possible theory is that the roots of these weeds are super evolved - they hold water in dry areas and prevent the soil from flowing in floody ones!' },
      { p: '… could they actually be helpful? :O' },
      { img: '/images/journal/kena.jpg', alt: 'Kena leaves growing among the crops', pair: '/images/journal/pathari.jpg', pairAlt: 'Pathari leaves', caption: 'केना, पाथरी' },
      { lead: 'Step 2:', p: 'Try not to get distracted.' },
      { p: 'As you venture into the world of grass, you might find that it houses a lot of pretty bugs and butterflies 🦋. Their sole job is to distract you by their magnificentness and perhaps also to keep the big bad bugs away. You may leave them a small thank you note and promise not to damage their homes.' },
      { lead: 'Step 3:', p: 'Now that we have our leaves, we chop them up into small pieces, add some finely cut onion, and mix it all with the besan batter! (don’t forget the salt, and any other masala you might want to add :P) The fritters are now ready to hop into flaming oil and transform into the yummiest भजी you’ve ever had!' },
      { lead: 'P.S.', p: 'we can also make a भाजी - add chopped leaves and stem, a loot of onion, and ta-da! You have yet another easy peasy recipe! It is also said that these plants are good for your kidney. If true, this means that your dish is also extremely healthy!' },
      { p: 'Let me know how yours turn out and don’t forget to thank me later 🤓' },
      { quote: 'You destroy your enemy when you make them your friend 😌🤝', by: 'A Great Person, probably' },
    ],
  },
  {
    slug: 'who-are-we',
    title: 'Who are we?',
    date: '2024-06-01',
    dateLabel: 'June 2024',
    author: 'Saee',
    cover: '/images/journal/ninho-early.jpg',
    excerpt: 'We are a family of four, figuring out our way through life. Join me today as I tell you about our story!',
    body: [
      { p: 'We are a family of four, figuring out our way through life. All of us have very different interests and passions, but what drives us all is the need for a happy, healthy and independent life.' },
      { p: 'I am Saee, a 17 year old girl and join me today as I tell you about our story!' },
      { img: '/images/journal/sky.jpg', alt: 'Sunset over the fields with a crescent moon' },
      { p: 'Let us rewind a little to 2023, when we first encountered the place we now call our home. This was not the first time we had met a farmland and wanted to call it ours. Thankfully, fate was on our side this time - with a lot of help and back and forth trips, we finally did it! We were proud owners of a small piece of 5-acre farmland!' },
      { p: 'This was just the beginning to our dream come true of having the perfect home. A place where we grow our own food, a place where every breath is energizing, a place from where we can gaze upon the uncountable stars and a place where we can be closer to the soil.' },
      { img: '/images/journal/ninho-early.jpg', alt: 'The stone house with a tiled roof, early in its construction' },
      { p: 'With the help of a local mason, we moved into a small house with stone for walls and traditional tiles for the roof. I still remember the early days of construction when we used to eat, cook, study and sleep in the same room. Not getting good sleep because of a leaky roof is definitely on the top of my list of the most humbling experiences of my life.' },
      { p: '[apparently, due to a drop in the temperature at night, water trapped in the cement used to try and escape - only to get stuck on the roof and then to fall on my peacefully sleeping face]', small: true },
      { img: '/images/journal/stone-wall.jpg', alt: 'Stone wall lit by a lantern', pair: '/images/journal/hanu.jpg', pairAlt: 'Hanu standing in the field at sunset' },
      { p: 'We have come a long way since then. It has been a year, and many things have changed. We now have different rooms for cooking and sleeping (yay) along with cute additions to the family!' },
      { p: 'One of my many favorite memories have to be the कंदील-light dinners. After a long day, there are few things better than relishing a meal in which you know where every little part of it came from. The wheat in the chapati to the peanuts in the sabzi to the turmeric in the daal - every bite is satisfying!' },
      { img: '/images/journal/rain-drops.jpg', alt: 'Rain drops', pair: '/images/journal/flower.jpg', pairAlt: 'A small pink flower against a blue wall' },
      { p: 'Every day is a new adventure - there is so much to do and learn. We are excited to see what lies in store for us and cannot wait to share our journey with you!' },
    ],
  },
];

export const findPost = (slug) => journal.find((p) => p.slug === slug && !p.note);
