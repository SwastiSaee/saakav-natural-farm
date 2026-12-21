import bcrypt from 'bcryptjs';

export const hashPassword = (pw) => bcrypt.hash(pw, 11);
export const checkPassword = (pw, hash) => bcrypt.compare(pw, hash || '');

// A dummy hash so a wrong username takes as long as a wrong password.
// (A fixed hash of a random string, so starting the server does not spend time hashing.)
const DUMMY = '$2b$11$VVo8xsT.p7DniV/RdSs2gey.FPThfbr1MgiAynHSx2Ry123KilYfm';
export const checkPasswordOrDummy = (pw, hash) => bcrypt.compare(pw, hash || DUMMY).then((ok) => ok && !!hash);

// Simple in-memory limit on login attempts: 8 failures per 15 minutes per IP + name.
const failures = new Map();
const WINDOW = 15 * 60 * 1000;
export function tooManyAttempts(key) {
  const f = failures.get(key);
  if (!f || Date.now() - f.first > WINDOW) return false;
  return f.count >= 8;
}
export function recordFailure(key) {
  const f = failures.get(key);
  if (!f || Date.now() - f.first > WINDOW) failures.set(key, { first: Date.now(), count: 1 });
  else f.count++;
}
export const clearFailures = (key) => failures.delete(key);

/** Only allow redirects back into this site. */
export const safeNext = (n, fallback) => (typeof n === 'string' && /^\/(?!\/)/.test(n) ? n : fallback);
