// Checkout, when delivery depends on the pincode: shows the charge as soon as the pincode is typed.
// Only for show: the server works it out again when the order is placed.
(() => {
  'use strict';
  const { subtotal } = document.currentScript.dataset;
  const input = document.getElementById('f-pincode');
  const at = (name) => document.querySelector(`[data-${name}]`);
  const show = (delivery, total) => {
    at('delivery').textContent = delivery;
    at('total-label').textContent = total ? 'Total' : 'Total before delivery';
    at('total').textContent = total || subtotal;
    at('pay-total').textContent = total ? ` · ${total}` : '';
  };
  let shown = input.value.trim();
  async function update() {
    const pincode = input.value.replace(/\s/g, '');
    if (pincode === shown) return;
    shown = pincode;
    if (!/^[1-9]\d{5}$/.test(pincode)) return show('Needs your pincode');
    show('…');
    let charge = null;
    try {
      const r = await fetch(`/checkout/delivery?pincode=${pincode}`);
      if (r.ok) charge = await r.json();
    } catch { /* offline for a moment */ }
    if (pincode !== shown) return; // it has been changed since
    if (charge) show(charge.delivery, charge.total);
    else show('Shown on the next page');
  }
  input.addEventListener('input', update);
  input.addEventListener('change', update); // filled in by the browser
  update();
})();
