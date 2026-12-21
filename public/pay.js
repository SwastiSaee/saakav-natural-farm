// Opens Razorpay Checkout and sends the result to the server to be verified.
(function () {
  var data = JSON.parse(document.getElementById('pay-data').textContent);
  var btn = document.getElementById('pay-btn');
  var errBox = document.getElementById('pay-error');

  function showError(msg) { errBox.textContent = msg; errBox.hidden = false; btn.disabled = false; btn.textContent = 'Try again'; }

  function open() {
    btn.disabled = true;
    errBox.hidden = true;
    var rzp = new Razorpay({
      key: data.key,
      amount: data.amount,
      currency: 'INR',
      order_id: data.order_id,
      name: 'Sākav Natural Farm',
      description: 'Farm produce order',
      prefill: { name: data.name, contact: data.contact, email: data.email },
      theme: { color: '#3d5a35' },
      handler: function (resp) {
        btn.textContent = 'Confirming payment…';
        fetch('/pay/' + data.orderId + '/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(resp),
        }).then(function (r) { return r.json(); }).then(function (out) {
          if (out.ok) window.location = out.next;
          else showError(out.message || 'Payment could not be confirmed.');
        }).catch(function () {
          showError('We could not reach the farm\u2019s site to confirm your payment. If money was taken, do not pay again: contact us with your order number.');
        });
      },
      modal: { ondismiss: function () { btn.disabled = false; } },
    });
    rzp.on('payment.failed', function (r) {
      showError('Payment failed: ' + (r.error && r.error.description || 'please try again.'));
    });
    rzp.open();
  }
  btn.addEventListener('click', open);
})();
