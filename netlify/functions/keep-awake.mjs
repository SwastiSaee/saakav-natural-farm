// Runs on a timer on Netlify (no visitor needed). Two jobs:
//   1. touches the database, so a free Supabase project never looks idle and gets paused
//      (Supabase pauses free projects after about a week of low activity);
//   2. gives back stock held by orders nobody paid for, even if no one visits the shop.
import { one } from '../../src/dbclient.js';
import { expireStaleOrders } from '../../src/orders.js';

export default async () => {
  const { products } = await one('SELECT CAST(COUNT(*) AS INTEGER) AS products FROM products');
  const released = await expireStaleOrders();
  console.log(`keep-awake: database answered (${products} products); released ${released} unpaid hold(s)`);
  return new Response('ok');
};

// Every 6 hours, well inside Supabase's one-week idle limit.
export const config = { schedule: '0 */6 * * *' };
