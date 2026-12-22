// Choosing photos: from the computer or phone, or ones already on the site.
// Big photos are made smaller in the browser first, so a photo straight off a phone just works.
import { h, api, dialog, btn, ask, oops, icon } from './ui.js';

const MAX_SIDE = 2000;
const MAX_BYTES = 3.8 * 1024 * 1024;

const toBlob = (canvas, type, q) => new Promise((r) => canvas.toBlob(r, type, q));

/** Returns a file the site accepts (JPEG, PNG or WebP, under 4 MB), shrinking it if needed. */
export async function shrink(file) {
  const okType = ['image/jpeg', 'image/png', 'image/webp'].includes(file.type);
  let bmp;
  try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch {
    if (/heic|heif/i.test(file.type + file.name)) throw new Error('This is an iPhone HEIC photo, which this browser cannot open. Add it from the phone itself, or save it as a JPEG first.');
    throw new Error(`"${file.name}" could not be opened as a photo.`);
  }
  const { width, height } = bmp;
  const scale = Math.min(1, MAX_SIDE / Math.max(width, height));
  if (okType && scale === 1 && file.size <= 900 * 1024) { bmp.close(); return file; }
  const draw = (s) => {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(width * s)); c.height = Math.max(1, Math.round(height * s));
    const x = c.getContext('2d');
    x.imageSmoothingQuality = 'high';
    x.drawImage(bmp, 0, 0, c.width, c.height);
    return c;
  };
  const canvas = draw(scale);
  // Keep see-through logos and drawings as PNG; everything else becomes a JPEG.
  let clear = false;
  if (file.type !== 'image/jpeg') {
    const small = document.createElement('canvas');
    small.width = small.height = 60;
    const sx = small.getContext('2d', { willReadFrequently: true });
    sx.drawImage(bmp, 0, 0, 60, 60);
    const d = sx.getImageData(0, 0, 60, 60).data;
    for (let i = 3; i < d.length; i += 4) if (d[i] < 250) { clear = true; break; }
  }
  let blob = await toBlob(canvas, clear ? 'image/png' : 'image/jpeg', 0.86);
  if (blob.size > MAX_BYTES) blob = await toBlob(draw(scale * 0.6), clear ? 'image/webp' : 'image/jpeg', 0.8);
  bmp.close();
  if (blob.size > MAX_BYTES) throw new Error('That photo is too large, even after making it smaller.');
  const ext = { 'image/png': 'png', 'image/webp': 'webp' }[blob.type] || 'jpg';
  return new File([blob], file.name.replace(/\.\w+$/, '') + '.' + ext, { type: blob.type });
}

export async function uploadPhoto(file) {
  const fd = new FormData();
  fd.append('image', await shrink(file));
  return (await api('/photo', fd)).url;
}

/** A first guess at a description from the file name, unless it is just a camera number. */
export const nameHint = (n) => { const s = String(n || '').replace(/\.\w+$/, '').replace(/[_-]+/g, ' ').trim(); return /\d{3,}|^(img|dsc|pxl|screenshot|image|photo|whatsapp|untitled)\b/i.test(s) ? '' : s.slice(0, 80); };

/**
 * Opens the photo chooser. Resolves to a list of { src, alt } ([] if closed without choosing).
 * files: photos dropped or pasted in, uploaded straight away.
 */
export function pickPhotos({ multiple = false, files = null } = {}) {
  return new Promise((resolve) => {
    let result = [];
    const chosen = new Set();
    const input = h('input', { type: 'file', accept: 'image/*', multiple, hidden: true, on: { change: () => take([...input.files]) } });
    const progress = h('div', { class: 'pick-progress', hidden: true, role: 'status' });
    const drop = h('button', { type: 'button', class: 'pick-drop', on: { click: () => input.click() } }, icon('photo', 28), h('strong', null, multiple ? 'Choose photos from this device' : 'Choose a photo from this device'), h('span', null, `or drag ${multiple ? 'them' : 'it'} here`));
    const grid = h('div', { class: 'pick-grid' }, h('p', { class: 'ui-hint' }, 'Loading…'));
    const use = btn('Use these', () => { result = [...chosen].map((m) => ({ src: m.url, alt: nameHint(m.name) })); d.close(); }, 'primary');
    use.hidden = true;

    const d = dialog({
      title: multiple ? 'Add photos' : 'Choose a photo', wide: true,
      body: [input, drop, progress, h('h3', { class: 'pick-title' }, 'Or use one already on the site'), grid],
      actions: multiple ? [use] : [], onClose: () => resolve(result),
    });

    async function take(list) {
      list = multiple ? list : list.slice(0, 1);
      if (!list.length) return;
      drop.disabled = true; progress.hidden = false;
      const done = [];
      const failed = [];
      for (const [i, f] of list.entries()) {
        progress.textContent = list.length > 1 ? `Adding photo ${i + 1} of ${list.length}…` : 'Adding your photo…';
        try { done.push({ src: await uploadPhoto(f), alt: nameHint(f.name) }); } catch (e) { failed.push(e); if (e.status === 401 || e.offline) break; }
      }
      if (failed.length) oops(failed[0]);
      if (done.length) { result = done; d.close(); } else { drop.disabled = false; progress.hidden = true; }
    }
    for (const ev of ['dragover', 'dragenter']) d.el.addEventListener(ev, (e) => { e.preventDefault(); e.stopPropagation(); drop.classList.add('is-over'); });
    d.el.addEventListener('dragleave', () => drop.classList.remove('is-over'));
    d.el.addEventListener('drop', (e) => { e.preventDefault(); e.stopPropagation(); drop.classList.remove('is-over'); take([...e.dataTransfer.files]); });

    api('/media').then(({ media }) => {
      grid.replaceChildren(...media.map((m) => {
        const cell = h('div', { class: 'pick-cell' },
          h('button', { type: 'button', title: m.name || '', 'aria-label': `Use the photo ${m.name || ''}`, on: { click: () => {
            if (!multiple) { result = [{ src: m.url, alt: nameHint(m.name) }]; return d.close(); }
            chosen.has(m) ? chosen.delete(m) : chosen.add(m);
            cell.classList.toggle('is-on', chosen.has(m));
            use.hidden = !chosen.size;
            use.textContent = chosen.size > 1 ? `Use these ${chosen.size}` : 'Use this photo';
          } } }, h('img', { src: m.url, alt: '', loading: 'lazy' })),
          m.id && h('button', { type: 'button', class: 'pick-del', title: 'Delete this photo for good', 'aria-label': `Delete the photo ${m.name || ''}`, on: { click: async () => {
            if (!(await ask({ title: 'Delete this photo?', text: 'It will be removed from the site for good. This cannot be undone.', ok: 'Delete', danger: true }))) return;
            try { await api(`/media/${m.id}/delete`, {}); cell.remove(); chosen.delete(m); } catch (e) { oops(e); }
          } } }, icon('bin', 15)));
        return cell;
      }));
      if (!media.length) grid.replaceChildren(h('p', { class: 'ui-hint' }, 'No photos yet.'));
    }).catch(oops);
    if (files) take(files);
  });
}
