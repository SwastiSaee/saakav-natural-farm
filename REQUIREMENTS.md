# Sākav Natural Farm: website requirements

The farm sells its own produce, processed foods, seeds and crochet. These requirements come from the owners' voice message (in Marathi) and the follow-up discussion, 21 Dec 2026.

## Customer side (public; sign-in optional)
- Product list showing price and whether each item is available.
- Out-of-stock products show **"Out of stock"** and cannot be ordered.
- A product can show **nutrition and recipes**, with the source of the figures.
- Customers can **continue as guest**, or optionally create an account / sign in. Signing in saves their delivery details and shows their **past orders**.
- Checkout form asks for:
  - Name
  - Contact (phone) number
  - Postal address with **pincode**
  - Any other details needed for delivery
- **Online payment** at checkout through a payment gateway.
- The order is accepted only if there is enough stock when it is placed. A successful order reduces the stock.

- The site also carries over everything from the old Google Site (sites.google.com/view/saakav-natural-farm): home, family bios, Ninho, journal, contact.
- Shop sections: farm kitchen, seasonal produce, seeds, crochet. Items without a price are shown as "Price on request" with an "Ask us" form.

## Admin side (behind an admin login)
Only the admin can see or change anything in this section.

- **Products:** add and edit products.
- **Stock:** enter and update stock by hand for each product.
  - When stock reaches 0, the product stops taking orders automatically and shows as out of stock.
  - When the admin enters new stock, the product starts taking orders again.
- **Orders:** see each incoming order with the customer's name, phone, address, pincode, items, amount and payment status.
- **Reports:**
  - Who ordered during a chosen period, for example this month, with their address and phone number.
  - Any date range, for example the last 2–3 months or last year.
  - Downloadable (CSV/Excel) so the owners can keep records.

## Open decisions
- Payment gateway: Razorpay is a common choice in India (UPI, cards, netbanking). The farm needs its own merchant account and KYC.
- Hosting and domain name.
- Delivery: which pincodes are served. (Charges: flat, or by weight and pincode, set in Admin → Settings.)
- Who the admin users are (one login, or several).
- Customer sign-in method: phone + password for now; OTP by SMS later would need an SMS provider.
