// The seed section as the farm asked for it in January 2027, put in place once: 24 new packets, a group
// and sowing notes for every seed, and corrected names. Also what the farm told us about Dried Shenni
// and the Roselle Seeds Chutney.
//
// Words the farm has written stay: only empty spots and the exact old names below are changed. After it
// has run, the setting `seed_packets` stops it from running again, so a packet the farm deletes, renames
// or sells out stays that way. Packets asked for later are in LATER, each with its own setting.
//
// Sowing months are for Maharashtra and crop lengths are usual ones, from Mahatma Phule Krishi Vidyapeeth
// (mpkv.ac.in), Vikaspedia, the TNAU Agritech Portal and ICAR journals. Marathi names were checked against
// Marathi Vishwakosh, eFlora of India and the University of Melbourne plant name database.
import { one, run, tx, nowSql, usingPostgres } from './dbclient.js';
import { setSetting } from './db.js';
import { FOOD_NOTES, CHUTNEY_NOTE, CHUTNEY_NOTE_OLD } from './food-notes.js';

const about = (plant, sow, ready) => `${plant}\nSow: ${sow}\n${ready}`;
const MONSOON = 'June to July';
const WINTER = 'October to November';
const MONSOON_OR_SUMMER = 'June to July, or January to February';

/** Already in the shop: [name now, corrected name, Marathi name, group, sowing notes, Marathi name to replace]. */
const LISTED = [
  ['Black chickpeas', 'Black Chickpeas', 'चणा / हरभरा', 'pulses', about('Small bushy plant for the cool season.', WINTER, 'Ready: 90 to 115 days'), 'चणा/हरबरा'],
  ['White chickpeas', 'White Chickpeas', 'छोले', 'pulses', about('Small bushy plant for the cool season.', WINTER, 'Ready: 105 to 120 days')],
  ['Black Pigeon Peas', 'Black Pigeon Peas', 'काळी तूर', 'pulses', about('Tall, woody bush that needs room.', MONSOON, 'Ready: 5 to 7 months')],
  ['Red Pigeon Peas', 'Red Pigeon Peas', 'लाल तूर', 'pulses', about('Tall, woody bush that needs room.', MONSOON, 'Ready: 5 to 7 months')],
  ['Cowpeas', 'Cowpeas', 'चवळी', 'pulses', about('Spreading plant. The young pods are eaten too.', 'June to July, or February to March', 'Ready: green pods in about 2 months, dry beans in 3')],
  ['Kidney beans (Rajma)', 'Kidney Beans (Rajma)', 'राजमा', 'pulses', about('Bean plant that likes cool weather.', WINTER, 'Ready: 75 to 120 days')],
  ['Double beans', 'Double Beans', 'डफळ/खुटवडा', 'climbers', about('Long climbing vine. Needs a trellis.', MONSOON, 'First pods: about 4 months, then for many weeks')],
  ['Flat purple beans', 'Flat Purple Beans', 'चांभार घेवडा', 'climbers', about('Climbing bean with flat purple pods. Needs a trellis.', 'June to August', 'First pods: about 3 months')],
  ['Sword Beans', 'Sword Beans', 'अबई', 'climbers', about('Strong climber with long, broad pods. Do not eat the dry beans raw.', 'May to July', 'Ready: green pods from 75 days, dry beans in about 4 months'), 'बबई'],
  ['Velvet beans', 'Velvet Beans', 'कुइरी', 'climbers', about('Strong climber, good for the soil. The pods can make skin itch, and the raw beans are not safe to eat.', MONSOON, 'Ready: 5 to 6 months'), 'कुयरी'],
  ['Winged beans', 'Winged Beans', 'चौधारी', 'climbers', about('Climbing vine with four-sided pods. Needs a trellis.', MONSOON, 'First pods: 3 to 4 months')],
  ['Carrot seeds', 'Carrot Seeds', 'गाजर', 'vegetables', about('Root crop. Sow it where it will stay.', 'September to November', 'Ready: 80 to 110 days')],
  ['Pumpkin seeds', 'Pumpkin Seeds', 'भोपळा', 'vegetables', about('Long trailing vine that needs room.', MONSOON_OR_SUMMER, 'Ready: 100 to 120 days')],
  ['Ridge Gourd seeds', 'Ridge Gourd Seeds', 'दोडका', 'vegetables', about('Climbing vine. Needs a trellis.', MONSOON_OR_SUMMER, 'First fruit: about 2 months. Crop: about 4 months')],
  ['Sponge Gourd seeds', 'Sponge Gourd Seeds', 'घोसाळे', 'vegetables', about('Climbing vine. Needs a trellis.', MONSOON_OR_SUMMER, 'First fruit: about 2 months. Crop: about 4 months'), 'घोसाळं'],
  ['White corn', 'White Corn', 'पांढरा मका', 'grains', about('Tall plant. Sow in a block, not one long row, so the cobs fill.', 'June to July, or October to November', 'Ready: 80 to 110 days')],
];

/** New: [name, Marathi name, group, sowing notes]. One packet, ₹25, 10 in stock, 50 g for the delivery charge. */
const NEW = [
  ['Black Gram', 'उडीद', 'pulses', about('Low, bushy plant.', MONSOON, 'Ready: 70 to 90 days')],
  ['Green Mung', 'हिरवा मूग', 'pulses', about('Low, bushy plant. One of the quickest pulses.', 'June to July, or February to March', 'Ready: 60 to 75 days')],
  ['Horse Gram', 'हुलगा / कुळीथ', 'pulses', about('Low, trailing plant that needs little water.', 'June to August', 'Ready: 90 to 120 days')],
  ['Moth Bean', 'मटकी', 'pulses', about('Low, spreading plant that copes well with dry weather.', MONSOON, 'Ready: 65 to 100 days')],
  ['Lentil', 'मसूर', 'pulses', about('Small, slender plant for the cool season.', WINTER, 'Ready: 100 to 120 days')],
  ['Soybean', 'सोयाबीन', 'pulses', about('Upright, bushy plant.', MONSOON, 'Ready: 90 to 110 days')],
  ['Black Peas', 'काळा वाटाणा', 'pulses', about('Light climber for the cool season. Give it sticks to hold.', WINTER, 'Ready: 110 to 125 days')],
  ['Green Peas', 'हिरवा वाटाणा', 'pulses', about('Light climber for the cool season. Give it sticks to hold.', WINTER, 'First pods: 60 to 80 days')],
  ['Brinjal Seeds', 'वांगी', 'vegetables', about('Bushy plant. Start in a tray, plant out after 5 to 6 weeks.', 'June to July, or January', 'First fruit: about 3 months, then for many weeks')],
  ["Lady's Finger (Okra) Seeds", 'काटेरी भेंडी', 'vegetables', about('Tall, upright plant.', MONSOON_OR_SUMMER, 'First pods: 45 to 55 days')],
  ['Drumstick Seeds', 'शेवगा', 'vegetables', about('Fast-growing tree that lives for years.', MONSOON, 'First pods: usually 6 to 12 months')],
  ['Pink Onion Seeds', 'गुलाबी कांदा', 'vegetables', about('Grown for its bulbs. Start in a tray, plant out after 6 to 8 weeks.', WINTER, 'Ready: 5 to 6 months from seed')],
  ['White Onion Seeds', 'पांढरा कांदा', 'vegetables', about('Grown for its bulbs. Start in a tray, plant out after 6 to 8 weeks.', WINTER, 'Ready: 5 to 6 months from seed')],
  ['Pink Garlic', 'देशी लसूण', 'vegetables', about('Grown from cloves. Plant each one with the point up.', WINTER, 'Ready: 4 to 5 months')],
  ['Spinach Seeds', 'पालक', 'greens', about('Low leafy plant. Cut it and it grows again.', 'September to February', 'First leaves: 30 to 40 days')],
  ['Green Sorrel Seeds', 'आंबट चुका', 'greens', about('Low leafy plant with sour leaves.', 'October to February', 'First leaves: 30 to 50 days')],
  ['Roselle Seeds', 'अंबाडी', 'greens', about('Tall bush with sour leaves and flower pods.', MONSOON, 'Ready: leaves in about 2 months, flower pods in 5 to 6')],
  ['Agathi Seeds', 'हादगा', 'greens', about('Fast-growing small tree. The leaves and flowers are cooked.', MONSOON, 'First leaves: 5 to 6 months, flowers later')],
  ['Amaranth Seeds', 'राजगिरा', 'grains', about('Tall plant with large seed heads. The young leaves are eaten too.', WINTER, 'Ready: 100 to 120 days')],
  ['White Sesame', 'पांढरा तीळ', 'grains', about('Slim, upright plant.', MONSOON, 'Ready: 80 to 100 days')],
  ['Black Sesame', 'काळा तीळ', 'grains', about('Slim, upright plant.', MONSOON, 'Ready: 80 to 100 days')],
  ['Flax Seeds (Linseed)', 'जवस', 'grains', about('Slender plant with small blue flowers, for the cool season.', WINTER, 'Ready: 110 to 140 days')],
  ['Desi Marigold Seeds', 'मखमल', 'flowers', about('Low, bushy plant covered in small flowers.', 'June to July, or September to October', 'First flowers: 50 to 60 days')],
  ['Clove Basil Seeds', 'वैजयंती तुळस', 'flowers', about('Large tulsi bush that smells of cloves and lives for years.', MONSOON, 'First leaves: 2 to 3 months')],
];

/** Asked for after that: each is put in once, under its own setting, so the ones above are left alone. */
const LATER = {
  seed_chanula_pavta: ['Chanula Pavta (Field Bean)', 'चनुला पावटा', 'climbers', about('Climbing bean, cooked whole in its pods. Needs a trellis.', MONSOON, 'First pods: about 3 months. Dry beans: 5 to 7 months')],
};

async function addPacket([name, local, group, notes]) {
  if (await one("SELECT id FROM products WHERE LOWER(TRIM(name)) = ? AND category = 'seeds'", name.toLowerCase())) return;
  const { id } = await one(
    `INSERT INTO products (name, name_local, description, unit, price_paise, stock, active, category, subgroup, weight_g)
     VALUES (?, ?, ?, '1 packet', 2500, 10, 1, 'seeds', ?, 50) RETURNING id`, name, local, notes, group);
  await run("INSERT INTO stock_log (product_id, change, stock_after, reason, created_at) VALUES (?, 10, 10, 'manual', ?)", id, nowSql());
}

const fillFood = (name, { local, description, details }) => run(
  `UPDATE products SET name_local = COALESCE(NULLIF(name_local, ''), ?), description = COALESCE(NULLIF(description, ''), ?),
     details = COALESCE(NULLIF(details, ''), ?), updated_at = ? WHERE TRIM(name) = ? AND category = 'processed'`,
  local, description, details, nowSql(), name);

/** Does the work if the setting is not there yet, and leaves the setting behind. */
async function once(key, work) {
  const done = () => one('SELECT value FROM settings WHERE key = ?', key);
  if (await done()) return;
  await tx(async () => {
    if (usingPostgres) await run('SELECT pg_advisory_xact_lock(727004)'); // two servers starting at once
    if (await done()) return;
    await work();
    await setSetting(key, nowSql());
  });
}

export async function addSeedPackets() {
  await once('seed_packets', async () => {
    for (const [was, name, local, group, notes, wasLocal = ''] of LISTED) {
      await run(
        `UPDATE products SET name = ?, name_local = CASE WHEN COALESCE(name_local, '') IN ('', ?) THEN ? ELSE name_local END,
           description = COALESCE(NULLIF(description, ''), ?), subgroup = ?, updated_at = ? WHERE TRIM(name) = ? AND category = 'seeds'`,
        name, wasLocal, local, notes, group, nowSql(), was);
    }
    for (const packet of NEW) await addPacket(packet);

    await fillFood('Dried Shenni', {
      local: 'शेरणी / काचरी', details: FOOD_NOTES['Dried Shenni'],
      description: 'A small melon that grows in the wild, dried in slices. Also called sherni, kachri, shendad or channi.',
    });
    await fillFood('Roselle Seeds Chutney', {
      local: 'अंबाडी बियांची चटणी', details: FOOD_NOTES['Roselle Seeds Chutney'],
      description: 'Ingredients: roselle seeds, white/black sesame, garlic, red chili, salt, jeera.',
    });
    await run('UPDATE products SET details = REPLACE(details, ?, ?) WHERE details LIKE ?', CHUTNEY_NOTE_OLD, CHUTNEY_NOTE, `%${CHUTNEY_NOTE_OLD}%`);
  });
  for (const [key, packet] of Object.entries(LATER)) await once(key, () => addPacket(packet));
}
