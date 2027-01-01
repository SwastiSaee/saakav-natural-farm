// "Nutrition and recipes" for the foods in the shop, put in place once (January 2027).
//
// Only empty spots are filled, so anything the farm has written stays. After it has run, the setting
// `food_notes` stops it from running again: from then on the farm edits the text on each product's page.
//
// Where the figures come from (all for 100 g unless the text says otherwise):
//   IFCT: Indian Food Composition Tables 2017, National Institute of Nutrition. Codes A006, G008, G010, D046, G033.
//   USDA: FoodData Central, US Department of Agriculture. The number in the link is the food's FDC ID.
//   Studies: linked by DOI.
// Curry leaves, drumstick and green chili are only in IFCT as fresh food. Their figures are worked out for
// the dried food, at 8% water: fresh figure x 92 / (100 - water in the fresh food). That is fair for
// protein, fibre and minerals but not for vitamins, which drying destroys, so no vitamins are given.
// Chana leaves are in neither table. The study used has minerals only, and its iron figure (about 500 mg) is
// far too high for leaves, so iron is left out.
import { one, run, tx, nowSql, usingPostgres } from './dbclient.js';
import { setSetting } from './db.js';

const IFCT = 'Indian Food Composition Tables 2017, National Institute of Nutrition, Hyderabad';
const IFCT_LINK = 'https://nin.res.in/ebooks/IFCT2017.pdf';
const ifct = (food) => `Source: ${IFCT}, “${food}” ${IFCT_LINK}`;
const ifctDried = (food) => `Source: worked out for the dried food from “${food}” (fresh) in the ${IFCT} ${IFCT_LINK}`;
const usda = (food, id) => `Source: US Department of Agriculture, FoodData Central, “${food}” https://fdc.nal.usda.gov/food-details/${id}/nutrients`;
const study = (what, doi) => `Source: ${what} https://doi.org/${doi}`;
const SWEET_POTATO = '10.3390/molecules29235771';

const TYPICAL = 'These are typical figures for this kind of food, not a test of our own batches.';
const SPOON = `${TYPICAL} A teaspoon is only about 2 to 3 g.`;

/** The chutney's ingredients were not known at first; seed-packets.js swaps the sentence once. */
export const CHUTNEY_NOTE_OLD = 'Our chutney has other ingredients too, and we have not tested it.';
export const CHUTNEY_NOTE = 'Our chutney also has sesame, garlic, red chili, salt and jeera, and we have not tested it.';

const note = (facts, recipes, about, source, per = 'In 100 g') => [
  `${per}:`, ...facts.map((f) => `- ${f}`), '',
  'Recipe ideas:', ...recipes.map((r) => `- ${r}`), '',
  about, source,
].join('\n');

export const FOOD_NOTES = {
  'Corn Flour': note(
    ['Energy: 334 kcal', 'Protein: 8.8 g', 'Carbohydrate: 64.8 g', 'Fibre: 12.2 g', 'Fat: 3.8 g', 'Magnesium: 145 mg', 'Iron: 2.5 mg'],
    ['Makyachi bhakri: knead with hot water and a little salt, pat out and cook on a hot tawa. Good with saag or pithla.',
      'Thalipeeth: mix with besan, onion, coriander and green chili.',
      'Corn bread or muffins: use half corn flour and half wheat flour.'],
    `${TYPICAL} They are for whole dried maize.`, ifct('Maize, dry')),
  'Corn Starch': note(
    ['Energy: 381 kcal', 'Carbohydrate: 91.3 g', 'Protein: 0.3 g', 'Fibre: 0.9 g', 'Fat: 0.1 g'],
    ['Thicker soups and gravies: stir a teaspoon into cold water, then into the hot pan at the end.',
      'Crisper pakoras: add a spoonful to the besan batter.',
      'Custard or fruit pudding: cook with milk and sugar until it thickens.'],
    TYPICAL, usda('Cornstarch', 169698)),
  'Curry Leaves Powder': note(
    ['Protein: about 20 g', 'Fibre: about 45 g', 'Calcium: about 1,750 mg', 'Iron: about 23 mg', 'Potassium: about 1,550 mg'],
    ['Dry chutney: grind with roasted chana dal, dry coconut, garlic and red chili.',
      'Hot rice: mix in a spoonful with ghee and salt.',
      'Buttermilk, curd rice or idli batter: stir in a little for flavour.'],
    SPOON, ifctDried('Curry leaves')),
  'Dried Chana Leaves': note(
    ['Calcium: 2,420 to 2,800 mg', 'Potassium: 935 to 965 mg', 'Phosphorus: 347 to 388 mg', 'Magnesium: 126 to 140 mg', 'Zinc: 5.9 to 6.6 mg'],
    ['Gargati bhaji: soak in hot water for 15 minutes, fry with garlic and green chili, then add besan, water and roasted peanut powder and simmer until thick.',
      'Dry bhaji: soak, squeeze out the water, and cook with mustard seeds, garlic and onion. Sprinkle in a little roasted besan at the end.',
      'Dal or thalipeeth: crumble a small handful into simmering dal, or knead it into the dough.'],
    `${TYPICAL} They are for washed, fully dried leaves of four Indian varieties. A small handful is only a few grams.`,
    `${study('a 2018 study of chana leaves at Haryana Agricultural University', '10.20546/ijcmas.2018.703.366')}
A US Department of Agriculture study also found more of most minerals in chana leaves than in spinach or cabbage: https://www.ars.usda.gov/research/publications/publication/?seqNo115=138151`),
  'Vetiver (Khus)': `Properties:
- The fragrant roots of khus, a tall grass native to India
- A warm, woody smell that lasts a long time
- The smell comes from a natural oil in the roots, which is also used in perfumes
- Traditionally used for cooling, and in Ayurveda, Siddha and Unani

How to use:
- Drinking water: rinse the roots well, leave a few strands in a matka or jug of water for 2 to 3 hours, then strain. Drink it the same day.
- Khus sherbet: soak rinsed roots in water overnight, strain, then add sugar or jaggery and lemon.
- Bath: leave a few roots in the bath water for a while before you use it.
- Cool, fragrant air: hang the bunch at a window in hot weather and sprinkle it with water.
- Use again: dry the roots after each use. They can be used until the smell fades.

The roots are for smell and flavour, not for eating. These are traditional uses, not medical advice. If you are pregnant or take regular medicine, ask your doctor before drinking khus water.
Source: a 2021 review of fragrant roots in Molecules https://doi.org/10.3390/molecules26113155 and a 2025 review of vetiver in Biomolecules https://doi.org/10.3390/biom15091312`,
  'Roselle Powder': note(
    ['Protein: 5.7 g', 'Crude fibre: 15.8 g', 'Fat: 1.2 g', 'Calcium: 1,675 mg', 'Potassium: 2,265 mg', 'Iron: 21.2 mg'],
    ['Cold sherbet: stir a teaspoon into water with jaggery or sugar and a pinch of salt.',
      'Hot roselle tea: steep in hot water for 5 minutes and strain.',
      'Dal and amti: use it for sourness in place of tamarind or kokum.'],
    SPOON, study('a 2021 study of roselle in Scientific Reports, dried red calyces (the part around the flower)', '10.1038/s41598-020-80433-8')),
  'Roselle Seeds Chutney': note(
    ['Protein: 19 to 22 g', 'Fibre: 40 to 43 g', 'Fat: 19 to 23 g'],
    ['With bhakri: mix with a little oil and eat with raw onion.',
      'On hot rice: add a spoonful with ghee.',
      'Stuffed brinjal: use it in the filling with onion and coriander.'],
    `These are typical figures for the seeds alone, from two Indian varieties. ${CHUTNEY_NOTE}`,
    study('a 2018 study of roselle seeds in Molecules', '10.3390/molecules23020385'), 'In 100 g of roselle seeds'),
  'Turmeric (Haldi)': note(
    ['Energy: 281 kcal', 'Protein: 7.7 g', 'Carbohydrate: 49.2 g', 'Fibre: 21.4 g', 'Fat: 5.0 g', 'Iron: 46 mg', 'Potassium: 2,374 mg'],
    ['Haldi doodh: warm a cup of milk with half a teaspoon, black pepper and jaggery.',
      'Dal and sabzi: add a pinch to the hot oil with the mustard seeds.',
      'Lemon rice: fry with peanuts, curry leaves and green chili, then mix in rice and lemon juice.'],
    SPOON, ifct('Turmeric powder')),
  'Dried Green Chili': note(
    ['Protein: about 15 g', 'Fibre: about 30 g', 'Potassium: about 2,150 mg', 'Calcium: about 116 mg', 'Iron: about 7.6 mg'],
    ['Thecha: soak in hot water for 10 minutes, then pound with roasted peanuts, garlic and salt.',
      'Tadka: fry a few pieces in oil with cumin and pour over dal.',
      'Thalipeeth or pulao: crush and mix in.'],
    SPOON, ifctDried('Chillies, green - all varieties')),
  'Dried Onion Powder': note(
    ['Energy: 341 kcal', 'Protein: 10.4 g', 'Carbohydrate: 79.1 g', 'Fibre: 15.2 g', 'Fat: 1.0 g', 'Calcium: 384 mg', 'Potassium: 985 mg'],
    ['Quick gravy: cook with tomato, garlic powder and your usual masala.',
      'Roast potatoes or vegetables: toss with oil, salt and a spoonful of powder.',
      'Dip: stir into thick curd with salt and coriander.'],
    SPOON, usda('Spices, onion powder', 171327)),
  'Drumstick Powder': note(
    ['Protein: about 16 g', 'Fibre: about 43 g', 'Potassium: about 2,640 mg', 'Calcium: about 210 mg', 'Iron: about 4.6 mg'],
    ['Sambar or amti: stir in 1 to 2 teaspoons while it simmers.',
      'Soup: add to a simple tomato or vegetable soup.',
      'Paratha or thalipeeth: knead a spoonful into the dough.'],
    `${SPOON} They are for the drumstick pod; our moringa powder is the leaf.`, ifctDried('Drumstick')),
  'Sweet Potato Flour (Orange)': note(
    ['Carbohydrate: 84.5 g, with fibre', 'Protein: 5.6 g', 'Fat: 0.7 g', 'Beta-carotene: about 12 mg'],
    ['Rotis: mix 1 part with 3 parts wheat flour.',
      'Sheera: roast in ghee, then cook with milk, jaggery and cardamom.',
      'Pancakes or dhirde: mix into the batter for colour and sweetness.'],
    TYPICAL, study('a 2024 study of sweet potato flours in Molecules, orange variety, hot-air dried', SWEET_POTATO)),
  'Sweet Potato Flour (White)': note(
    ['Carbohydrate: 88.0 g, with fibre', 'Protein: 4.9 g', 'Fat: 0.5 g'],
    ['Thalipeeth: mix with crushed peanuts, cumin and green chili.',
      'Cutlets and tikkis: add a few spoonfuls to hold them together.',
      'Soups and gravies: use it to thicken them.'],
    TYPICAL, study('a 2024 study of sweet potato flours in Molecules, white variety, hot-air dried', SWEET_POTATO)),
  'Sweet Potato Flour (Red)': note(
    ['Carbohydrate: 87.9 g, with fibre', 'Protein: 6.2 g', 'Fat: 0.4 g', 'Anthocyanins (the purple colour): about 21 mg'],
    ['Purple laddoo: roast in ghee, then roll with jaggery and coconut.',
      'Kheer: cook in milk with sugar and cardamom.',
      'Pancakes or rotis: mix 1 part with 3 parts wheat flour.'],
    TYPICAL, study('a 2024 study of sweet potato flours in Molecules, purple variety, hot-air dried', SWEET_POTATO)),
  'Dried Shenni': note(
    ['Carbohydrate: 46.4 g', 'Protein: 16.8 g', 'Crude fibre: 10.2 g', 'Fat: 5.0 g', 'Potassium: 664 mg', 'Calcium: 602 mg', 'Magnesium: 596 mg'],
    ['Fried shenni: fry the slices in a little oil until crisp, then add salt and red chili. Good beside dal and rice.',
      'Chutney: soak, then grind with garlic, red chili, jeera and salt.',
      'Dal or sabzi: add a few slices for a tangy taste.'],
    `${TYPICAL} They are for sun-dried wild melon. Wild melons can sometimes be bitter: if a slice tastes very bitter, do not eat it.`,
    study('a 2025 study of wild melon in the Journal of Food Science', '10.1111/1750-3841.70229')),
  'Cassava Flour': note(
    ['Energy: 357 kcal', 'Carbohydrate: 87.3 g', 'Fibre: 4.8 g', 'Protein: 0.9 g', 'Fat: 0.5 g', 'Potassium: 198 mg', 'Calcium: 75 mg'],
    ['Flatbread: knead with hot water, salt and a little oil, then cook well on a tawa.',
      'Crisp bhaji: use it in the batter with besan.',
      'Gravies and stews: use it to thicken them.'],
    `${TYPICAL} Always cook cassava flour; do not eat it raw.`, usda('Flour, cassava', 2512377)),
  'Green Tea Powder': note(
    ['Energy: about 2 kcal', 'Potassium: about 21 mg', 'Protein: 0 g', 'Fat: 0 g'],
    ['Herbal tea: simmer a teaspoon in a cup of water for 3 to 4 minutes, strain, and add honey or lemon.',
      'Chai: add half a teaspoon with your usual tea leaves.',
      'Iced tea: cool it and mix with jaggery, lemon and mint.'],
    'These are typical figures for brewed herbal tea, without milk or sugar. Our own blend has not been tested.',
    usda('Beverages, tea, herb, other than chamomile, brewed', 173232), 'In a cup of tea (240 ml)'),
  'Moringa Powder': note(
    ['Protein: 26.3 g', 'Fat: 2.7 g', 'Calcium: 1,477 mg', 'Iron: 37.5 mg', 'Magnesium: 282 mg', 'Potassium: 898 mg'],
    ['Paratha or thalipeeth: knead 1 to 2 teaspoons into the dough.',
      'Dal or soup: stir in a teaspoon just before you take it off the heat.',
      'Dry chutney: mix with roasted peanuts, garlic, chili and salt.'],
    SPOON, study('a 2024 study of moringa leaf powder in Foods', '10.3390/foods13050743')),
  'Desi Garlic Powder': note(
    ['Energy: 331 kcal', 'Protein: 16.6 g', 'Carbohydrate: 72.7 g', 'Fibre: 9.0 g', 'Fat: 0.7 g', 'Potassium: 1,193 mg', 'Iron: 5.7 mg'],
    ['Lasun chutney: mix with roasted dry coconut, peanuts, red chili and salt.',
      'Garlic toast or naan: stir into soft butter with coriander and spread.',
      'Marinade: mix with curd, chili and salt for paneer or vegetables.'],
    SPOON, usda('Spices, garlic powder', 171325)),
  'Ginger Powder': note(
    ['Energy: 335 kcal', 'Protein: 9.0 g', 'Carbohydrate: 71.6 g', 'Fibre: 14.1 g', 'Fat: 4.2 g', 'Potassium: 1,320 mg', 'Iron: 19.8 mg'],
    ['Ginger chai: add a pinch while the tea boils.',
      'Sunth laddoo: mix with ghee, jaggery and roasted wheat flour.',
      'Ginger biscuits or cake: add a teaspoon to the flour.'],
    SPOON, usda('Spices, ginger, ground', 170926)),
};

/** Asked for after that: each line is filled in once, under its own setting. */
const LATER = { notes_chana_vetiver: ['Dried Chana Leaves', 'Vetiver (Khus)'] };

const fill = (name) => run(
  "UPDATE products SET details = ?, updated_at = ? WHERE TRIM(name) = ? AND category <> 'seeds' AND (details IS NULL OR details = '')",
  FOOD_NOTES[name], nowSql(), name);

async function fillOnce(key, names) {
  const done = () => one('SELECT value FROM settings WHERE key = ?', key);
  if (await done()) return;
  await tx(async () => {
    if (usingPostgres) await run('SELECT pg_advisory_xact_lock(727003)'); // two servers starting at once
    if (await done()) return;
    for (const name of names) await fill(name);
    await setSetting(key, nowSql());
  });
}

export async function addFoodNotes() {
  await fillOnce('food_notes', Object.keys(FOOD_NOTES));
  for (const [key, names] of Object.entries(LATER)) await fillOnce(key, names);
}
