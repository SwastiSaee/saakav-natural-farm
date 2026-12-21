// Runs the site on this computer (npm start / npm run dev). Online, Vercel loads src/app.js
// through api/index.js instead, and unpaid orders are released when pages are visited.
import app from './app.js';
import { expireStaleOrders } from './orders.js';
import { paymentMode, isTestKey } from './payments.js';
import { usingPostgres } from './dbclient.js';

const PORT = Number(process.env.PORT || 3000);

// Give back stock held by orders that were never paid for.
const sweep = () => expireStaleOrders().catch((e) => console.error(e));
setInterval(sweep, 60_000).unref();
sweep();

app.listen(PORT, () => {
  console.log(`Sākav Natural Farm running at http://localhost:${PORT}`);
  console.log(`Database: ${usingPostgres ? 'Postgres (DATABASE_URL)' : 'SQLite (data/saakav.db)'}`);
  console.log(`Payments: ${paymentMode === 'razorpay' ? (isTestKey ? 'Razorpay TEST mode' : 'Razorpay LIVE') : 'practice mode (no Razorpay keys set)'}`);
});
