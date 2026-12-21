// Usage: npm run create-admin -- <username> <password>
// Adds an admin login, or changes the password of an existing one.
import { upsertAdmin } from '../src/db.js';
import { closeDb } from '../src/dbclient.js';
import { hashPassword } from '../src/auth.js';

const [username, password] = process.argv.slice(2);
if (!username || !password || password.length < 10) {
  console.error('Usage: npm run create-admin -- <username> <password>   (password: 10+ characters)');
  process.exit(1);
}
await upsertAdmin(username, await hashPassword(password));
console.log(`Admin "${username}" saved.`);
await closeDb();
