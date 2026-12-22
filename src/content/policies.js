// The first wording of the policy pages (Razorpay asks for these). Admins edit them on the site.

export const POLICIES = [
  {
    slug: "shipping", title: "Shipping & delivery",
    html: `<h1>Shipping &amp; delivery</h1>
<p class="muted">Last updated: 21 December 2026</p>
<p>Everything we sell is grown, dried, milled or made by hand on our farm, in small batches. We pack each order ourselves.</p>
<h2>Where we deliver</h2>
<p>We deliver to addresses within India. We do not ship outside India at the moment.</p>
<h2>When your order is sent</h2>
<ul>
<li>We pack and send orders within 3 to 5 working days of receiving your payment.</li>
<li>Crochet items that are made to order can take longer. We will tell you the expected time before you pay, or write to you soon after.</li>
<li>Delivery usually takes a further 3 to 10 working days, depending on your pincode and the courier or India Post.</li>
</ul>
<h2>Delivery charges</h2>
<p>Any delivery charge is shown in your basket and at checkout before you pay. Nothing is added afterwards.</p>
<h2>Your address</h2>
<p>Please check your address, pincode and mobile number carefully at checkout. The courier may call you on that number. If a parcel comes back to us because of a wrong or incomplete address, we will write to you about sending it again.</p>
<h2>If something arrives damaged</h2>
<p>If your parcel arrives damaged or something is missing, please write to us within 2 days of delivery with your order number (it starts with SNF-) and a photo. See our <a href="/refunds">cancellations &amp; refunds policy</a> for what happens next.</p>
<h2>Questions</h2>
<p>Write to us at <a class="contact-email" href="mailto:">email</a>.</p>`,
  },
  {
    slug: "refunds", title: "Cancellations & refunds",
    html: `<h1>Cancellations &amp; refunds</h1>
<p class="muted">Last updated: 21 December 2026</p>
<h2>Cancelling an order</h2>
<ul>
<li>You can cancel an order any time before we send it. Write to us with your order number (it starts with SNF-) and we will refund the full amount.</li>
<li>Once an order has been sent, it can no longer be cancelled.</li>
</ul>
<h2>Returns</h2>
<p>Because our products are food, seeds and handmade goods, we cannot take back an item once it has been delivered, unless it arrived damaged, spoilt, or was not what you ordered.</p>
<h2>Damaged, spoilt or wrong items</h2>
<p>Write to us within 2 days of delivery with your order number and a photo. We will send a replacement or refund you for that item, whichever you prefer.</p>
<h2>If we cannot fulfil your order</h2>
<p>Very rarely, an item may run out after you have paid (for example, if two people pay for the last packet at the same moment). If that happens, we will write to you and refund that item in full.</p>
<h2>How refunds are paid</h2>
<p>Refunds go back to the same payment method you used (UPI, card or netbanking), through our payment provider Razorpay. Once we start a refund, it usually reaches you within 5 to 7 working days, depending on your bank.</p>
<h2>Questions</h2>
<p>Write to us at <a class="contact-email" href="mailto:">email</a>.</p>`,
  },
  {
    slug: "terms", title: "Terms & conditions",
    html: `<h1>Terms &amp; conditions</h1>
<p class="muted">Last updated: 21 December 2026</p>
<p>This website is run by Sākav Natural Farm, a family farm in India. By placing an order on this website, you agree to these terms.</p>
<h2>Our products</h2>
<ul>
<li>Our products are grown and made by hand in small batches, without chemicals. Colour, size and taste can vary a little from batch to batch, and from the photos on the website.</li>
<li>Quantities are limited. An item is only reserved for you once you start paying, and only for a short time while you pay.</li>
</ul>
<h2>Prices</h2>
<ul>
<li>All prices are in Indian rupees (₹) and are shown on each product.</li>
<li>Any delivery charge is shown at checkout before you pay.</li>
<li>Some items are marked "price on request". For those, please write to us and we will tell you the price.</li>
<li>We may change prices from time to time. The price you pay is the one shown when you place your order.</li>
</ul>
<h2>Orders and payment</h2>
<ul>
<li>Your order is confirmed once your payment is received. You will see a confirmation page with your order number.</li>
<li>Payments are taken securely by Razorpay, through UPI, cards or netbanking.</li>
<li>We may cancel an order and refund it in full if we cannot fulfil it, for example if an item runs out.</li>
</ul>
<h2>Delivery, cancellations and refunds</h2>
<p>Please read our <a href="/shipping">shipping &amp; delivery policy</a> and our <a href="/refunds">cancellations &amp; refunds policy</a>. Our <a href="/privacy">privacy policy</a> explains how we use your details.</p>
<h2>Using this website</h2>
<p>The words and photos on this website belong to Sākav Natural Farm. Please ask us before using them elsewhere.</p>
<h2>Law</h2>
<p>These terms are governed by the laws of India.</p>
<h2>Contact</h2>
<p>Write to us at <a class="contact-email" href="mailto:">email</a>, or see our <a href="/contact">contact page</a>.</p>`,
  },
  {
    slug: "privacy", title: "Privacy",
    html: `<h1>Privacy</h1>
<p class="muted">Last updated: 21 December 2026</p>
<p>We are a small family farm. We only collect what we need to deliver your order and keep in touch with you about it.</p>
<h2>What we collect</h2>
<ul>
<li><strong>When you order:</strong> your name, mobile number, delivery address and pincode, your email address if you give it, any note you add, and what you ordered.</li>
<li><strong>If you create an account:</strong> your name, email address, mobile number and a password. We store the password in a scrambled form that even we cannot read.</li>
<li><strong>When you pay:</strong> payments are handled by Razorpay. Your card, UPI or bank details go directly to Razorpay and are never seen or stored by us. Razorpay tells us whether the payment went through.</li>
</ul>
<h2>How we use it</h2>
<ul>
<li>To pack and deliver your order, and to contact you about it.</li>
<li>To keep a record of orders for our accounts.</li>
<li>To answer you when you write to us.</li>
</ul>
<p>We do not sell or rent your details to anyone, and we do not send marketing messages unless you ask us to.</p>
<h2>Who else sees it</h2>
<ul>
<li>The courier or India Post, who need your name, address and phone number to deliver your parcel.</li>
<li>Razorpay, who process your payment.</li>
<li>The companies that host this website and its database, who store the information for us securely.</li>
</ul>
<h2>Cookies</h2>
<p>This website uses one small cookie to remember your basket and, if you sign in, that you are signed in. We do not use advertising or tracking cookies.</p>
<h2>Your choices</h2>
<p>You can ask us to see, correct or delete the details we hold about you by writing to <a class="contact-email" href="mailto:">email</a>. We may need to keep some order records for our accounts.</p>`,
  },
];
