// Plain photo fields in the admin (product photo, journal cover): show the chosen photo, and make big ones smaller.
import { h, oops } from './ui.js';
import { shrink } from './photos.js';

document.querySelectorAll('input[type="file"][data-shrink]').forEach((input) => {
  input.accept = 'image/*';
  const form = input.form;
  input.addEventListener('change', async () => {
    const [file] = input.files;
    if (!file) return;
    const wait = form.querySelectorAll('button:not([type="button"])');
    wait.forEach((b) => { b.disabled = true; });
    try {
      const small = await shrink(file);
      const list = new DataTransfer();
      list.items.add(small);
      input.files = list.files;
      let img = input.parentElement.querySelector('img.thumb');
      if (!img) { img = h('img', { class: 'thumb', alt: '' }); input.before(img); }
      img.src = URL.createObjectURL(small);
    } catch (e) { input.value = ''; oops(e); }
    wait.forEach((b) => { b.disabled = false; });
  });
});
