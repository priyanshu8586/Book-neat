# Stripe setup (test mode only)

BookNest uses Stripe Checkout for payment and the Stripe billing portal for changing or cancelling a plan. The API **refuses any key that is not a test key** (`sk_test_...`), so no real money can be charged by this version. Without keys the plans page honestly shows "Not available yet".

## 1. Keys and prices

1. Create a free Stripe account and make sure the dashboard is in **Test mode**.
2. **Developers, API keys:** copy the **Secret key** (`sk_test_...`) into `server/.env` as `STRIPE_SECRET_KEY`. Never put it in the website.
3. **Product catalog, Add product:** create two products with a **recurring monthly price** each, for example "BookNest Standard" and "BookNest Premium". Copy each price id (`price_...`) into `STRIPE_PRICE_STANDARD` and `STRIPE_PRICE_PREMIUM`. The plans page reads the real amounts from Stripe.
4. **Settings, Billing, Customer portal:** activate the portal and allow customers to cancel subscriptions (and to switch plans, if you want upgrades there).

## 2. Webhook while developing

Stripe tells the API about payments through signed webhooks. Install the [Stripe CLI](https://docs.stripe.com/stripe-cli), then:

```bash
stripe login
stripe listen --forward-to localhost:4000/api/stripe/webhook
```

It prints a signing secret (`whsec_...`). Put it in `server/.env` as `STRIPE_WEBHOOK_SECRET` and restart the API.

## 3. Try it

1. Log in, open **Plans**, click **Subscribe to Standard**.
2. Pay with the test card `4242 4242 4242 4242`, any future expiry date, any CVC, any postal code.
3. You return to **Account**; within a few seconds it shows your plan and the renewal date. Premium books now open.
4. **Manage billing** opens the Stripe portal. Cancel there and Account shows "Ends on ... (cancelled)".

Other test cards (declines, 3-D Secure) are listed at <https://docs.stripe.com/testing>.

## 4. Production webhook

In **Developers, Webhooks, Add endpoint** use `https://YOUR-API.onrender.com/api/stripe/webhook` and select these events: `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.paid`, `invoice.payment_failed`. Copy that endpoint's own signing secret into Render's `STRIPE_WEBHOOK_SECRET` (it is different from the CLI one).

## How access is decided

The API copies Stripe's subscription state into the `subscriptions` table through the webhook (only the server can write it). A user has a paid plan only while the status is `active` or `trialing` and the period has not ended. Unknown price ids never grant a plan. Replayed webhooks are safe.

## Going live later

This build is intentionally test-mode only. Taking real payments needs a deliberate change (allowing live keys), a business account, tax and refund policies, and a fresh run of the manual checklist.
