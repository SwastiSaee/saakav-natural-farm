// Product photos. Where they are kept depends on where the site runs:
//   - this computer: public/uploads/
//   - Netlify: Netlify Blobs (PHOTO_STORE=netlify-blobs, set by netlify/functions/app.mjs),
//     served back through /photos/<name>
//   - elsewhere with SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY: a public Supabase Storage bucket
import crypto from 'node:crypto';
import { writeFile, mkdir, rm } from 'node:fs/promises';
import { ROOT } from './root.js';

const SUPABASE_URL = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
export const BUCKET = process.env.SUPABASE_BUCKET || 'product-photos';
export const usingSupabaseStorage = !!(SUPABASE_URL && SERVICE_KEY);
const UPLOAD_DIR = ROOT + 'public/uploads/';
const NAME = /^[a-f0-9]{20}\.(jpg|png|webp)$/;
const TYPES = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };

const photoStore = () => process.env.PHOTO_STORE || (usingSupabaseStorage ? 'supabase' : 'local');
const blobs = async () => (await import('@netlify/blobs')).getStore('product-photos');

/** What the first bytes say the file is, whatever the browser claimed. */
function sniff(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { ext: '.jpg', type: 'image/jpeg' };
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { ext: '.png', type: 'image/png' };
  if (buf.length > 12 && buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return { ext: '.webp', type: 'image/webp' };
  return null;
}

/** Save an uploaded photo (multer memory file). Returns its URL, or null if it is not a JPEG, PNG or WebP. */
export async function saveImage(file) {
  const kind = file && sniff(file.buffer);
  if (!kind) return null;
  const name = crypto.randomBytes(10).toString('hex') + kind.ext;

  switch (photoStore()) {
    case 'netlify-blobs': {
      const bytes = file.buffer.buffer.slice(file.buffer.byteOffset, file.buffer.byteOffset + file.buffer.byteLength);
      await (await blobs()).set(name, bytes, { metadata: { type: kind.type } });
      return '/photos/' + name;
    }
    case 'supabase': {
      const res = await fetch(`${SUPABASE_URL}/storage/v1/object/${BUCKET}/${name}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${SERVICE_KEY}`,
          apikey: SERVICE_KEY,
          'Content-Type': kind.type,
          'Cache-Control': 'max-age=31536000',
          'x-upsert': 'false',
        },
        body: file.buffer,
      });
      if (!res.ok) throw new Error(`Photo upload failed (${res.status}): ${await res.text().catch(() => '')}`);
      return `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${name}`;
    }
    default:
      await mkdir(UPLOAD_DIR, { recursive: true });
      await writeFile(UPLOAD_DIR + name, file.buffer);
      return '/uploads/' + name;
  }
}

/** Delete a photo saved by saveImage. Anything else (photos that came with the site) is left alone. */
export async function deleteImage(url) {
  const name = String(url).split('/').pop();
  if (!NAME.test(name)) return;
  if (url === '/uploads/' + name) await rm(UPLOAD_DIR + name, { force: true });
  else if (url === '/photos/' + name && photoStore() === 'netlify-blobs') await (await blobs()).delete(name);
  else if (usingSupabaseStorage && url.startsWith(`${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/`)) {
    const res = await fetch(`${SUPABASE_URL}/storage/v1/object/${BUCKET}/${name}`, { method: 'DELETE', headers: { Authorization: `Bearer ${SERVICE_KEY}`, apikey: SERVICE_KEY } });
    if (!res.ok && res.status !== 404) throw new Error(`Photo could not be deleted (${res.status})`);
  }
}

/** GET /photos/:name — photos kept in Netlify Blobs. Names are random, so they never change: cache for a year. */
export async function servePhoto(req, res, next) {
  const name = req.params.name;
  if (photoStore() !== 'netlify-blobs' || !NAME.test(name)) return next();
  const data = await (await blobs()).get(name, { type: 'arrayBuffer' });
  if (!data) return next();
  res.set('Content-Type', TYPES[name.split('.').pop()]);
  res.set('Cache-Control', 'public, max-age=31536000, immutable');
  res.send(Buffer.from(data));
}

/** Create the public Supabase photo bucket if it is missing. Used by the setup script. */
export async function ensureBucket() {
  if (photoStore() !== 'supabase') return photoStore();
  const headers = { Authorization: `Bearer ${SERVICE_KEY}`, apikey: SERVICE_KEY, 'Content-Type': 'application/json' };
  const got = await fetch(`${SUPABASE_URL}/storage/v1/bucket/${BUCKET}`, { headers });
  if (got.ok) return 'exists';
  const made = await fetch(`${SUPABASE_URL}/storage/v1/bucket`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      id: BUCKET, name: BUCKET, public: true,
      file_size_limit: 4 * 1024 * 1024, allowed_mime_types: ['image/jpeg', 'image/png', 'image/webp'],
    }),
  });
  if (!made.ok) throw new Error(`Could not create the photo bucket (${made.status}): ${await made.text().catch(() => '')}`);
  return 'created';
}
