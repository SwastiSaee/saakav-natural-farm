// Questions customers send with "Ask us", on products marked "Price on request".
import { all, one, run, nowSql } from './dbclient.js';
import { ensurePages } from './pages.js';

const MAX_AN_HOUR = 30; // more than that is a machine, not customers

/** Saves it and returns its id, or null when far too many are coming in. */
export async function addQuestion(product, { name, phone, email, message }) {
  await ensurePages();
  const { n } = await one('SELECT COUNT(*) AS n FROM questions WHERE created_at >= ?', nowSql(-60));
  if (Number(n) >= MAX_AN_HOUR) return null;
  const { id } = await one(
    'INSERT INTO questions (product_id, product_name, name, phone, email, message, created_at) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id',
    product.id, product.name, name, phone || null, email || null, message, nowSql());
  return id;
}

/** The ones still to answer first, then the newest. */
export async function listQuestions() {
  await ensurePages();
  return all('SELECT * FROM questions ORDER BY CASE WHEN answered_at IS NULL THEN 0 ELSE 1 END, id DESC LIMIT 200');
}

export async function countOpenQuestions() {
  await ensurePages();
  return Number((await one('SELECT COUNT(*) AS n FROM questions WHERE answered_at IS NULL')).n);
}

export const setAnswered = (id, yes) => run('UPDATE questions SET answered_at = ? WHERE id = ?', yes ? nowSql() : null, id);
export const deleteQuestion = (id) => run('DELETE FROM questions WHERE id = ?', id);
