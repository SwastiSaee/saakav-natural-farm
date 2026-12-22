// Small touches on the public pages: the phone menu, slideshows, and photos that open bigger.
(() => {
  'use strict';
  const nav = document.getElementById('site-nav');
  const toggle = document.querySelector('[data-nav-toggle]');
  toggle?.addEventListener('click', () => {
    const open = nav.classList.toggle('is-open');
    toggle.setAttribute('aria-expanded', open);
    toggle.textContent = open ? 'Close' : 'Menu';
  });
  document.addEventListener('click', (e) => {
    const more = e.target.closest('.nav-more');
    document.querySelectorAll('[data-nav-group].is-open').forEach((g) => { if (!more || !g.contains(more)) { g.classList.remove('is-open'); g.querySelector('.nav-more').setAttribute('aria-expanded', 'false'); } });
    if (more) { const g = more.closest('[data-nav-group]'); more.setAttribute('aria-expanded', g.classList.toggle('is-open')); }

    const slide = e.target.closest('[data-slide]');
    if (slide) {
      const track = slide.parentElement.querySelector('.slides-track');
      const w = track.firstElementChild?.getBoundingClientRect().width || track.clientWidth;
      const dir = Number(slide.dataset.slide);
      const atEnd = dir > 0 ? track.scrollLeft + track.clientWidth >= track.scrollWidth - 4 : track.scrollLeft <= 4;
      track.scrollTo({ left: atEnd ? (dir > 0 ? 0 : track.scrollWidth) : track.scrollLeft + dir * w, behavior: 'smooth' });
    }

    const zoom = e.target.closest('a[data-zoom]');
    if (zoom && !e.metaKey && !e.ctrlKey && window.HTMLDialogElement) { e.preventDefault(); enlarge(zoom); }
  });

  function enlarge(first) {
    const all = [...first.closest('.blk').querySelectorAll('a[data-zoom]')];
    let at = all.indexOf(first);
    const box = document.createElement('dialog');
    box.className = 'zoom';
    box.setAttribute('aria-label', 'Photo');
    box.innerHTML = '<img alt=""><p></p><button type="button" class="zoom-x" aria-label="Close">×</button><button type="button" class="zoom-go prev" aria-label="Previous photo">‹</button><button type="button" class="zoom-go next" aria-label="Next photo">›</button>';
    const show = (n) => {
      at = (n + all.length) % all.length;
      const pic = all[at].querySelector('img');
      box.querySelector('img').src = all[at].href;
      box.querySelector('img').alt = pic.alt;
      box.querySelector('p').textContent = all[at].closest('figure').querySelector('figcaption')?.textContent || '';
    };
    box.querySelectorAll('.zoom-go').forEach((b) => { b.hidden = all.length < 2; });
    box.addEventListener('click', (e) => {
      if (e.target.closest('.prev')) show(at - 1);
      else if (e.target.closest('.next')) show(at + 1);
      else if (e.target.tagName !== 'IMG') box.close();
    });
    box.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft') show(at - 1); if (e.key === 'ArrowRight') show(at + 1); });
    box.addEventListener('close', () => { box.remove(); first.focus(); });
    document.body.append(box);
    show(at);
    box.showModal();
  }
})();
