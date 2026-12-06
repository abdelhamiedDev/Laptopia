# Laptopia

Online store for laptops, their spare parts (RAM, SSDs, batteries, chargers, screens, keyboards)
and their accessories (bags & sleeves, mice, cooling pads, hubs & docks, headsets).
College project: **Node.js + Express** API, **SQL Server** database, **plain HTML/CSS/JavaScript** frontend.

## Run it

1. In SQL Server (SSMS or `sqlcmd`), run the scripts in `database/` in order:
   - `01_schema.sql`: tables, keys, constraints
   - `02_improvements.sql`: indexes, business-rule constraints, `brand` column
   - `03_seed.sql`: 14 categories and 60 products with photos and full specs (safe to re-run; it resets their price and stock)
   - `04_add_shipping_method.sql`: only needed for a database created before that column existed
2. Install and configure the backend:
   ```
   cd backend
   npm install
   copy .env.example .env      (then set JWT_SECRET and PAYMENT_WEBHOOK_SECRET)
   npm run seed:staff          (creates the demo staff accounts)
   npm run seed:demo           (optional: demo customers, ~50 orders, reviews, support messages)
   ```
3. Start the server with `npm run dev` (it restarts when you save a file).
4. Open the store at http://localhost:3000 and the staff dashboard at http://localhost:3000/admin/
5. Optional: with the server running, run `npm run test:api` in a second terminal (98 end-to-end checks).

### Demo staff accounts (local development only)

| Role | Username | Password |
|---|---|---|
| ADMINISTRATOR | admin | Admin@2026 |
| STORE_STAFF | staff | Staff@2026 |
| CUSTOMER_SUPPORT | support | Support@2026 |

Customers register on the site. After `npm run seed:demo` there are also 12 demo customers
(for example `ahmed.hassan@demo.laptopia.test` / `Customer@2026`) with order history and reviews,
so the dashboard and the sales report have real numbers. The script runs only once
(it stops if the demo customers already exist) and writes everything in one transaction.

For card payments, the site uses a **test gateway** ("TestPay"):
you choose "successful" or "declined", and no real card is involved.
Emails and SMS are not really sent; they are written to `backend/logs/outbox.log`.

### Product images

- Every product has a real photo in `frontend/images/products/<sku>.jpg` (1200x900, 4:3):
  - professional photos from [Unsplash](https://unsplash.com/) (free Unsplash License), and
  - photos from [Wikimedia Commons](https://commons.wikimedia.org/) (CC0, public domain, CC BY, CC BY-SA)
    where they show the exact model (HP Victus, MacBook Air M2, Logitech M185...).
  Manufacturer photos are copyrighted, so they are not used. CC BY / BY-SA require naming the author,
  so every photo's author, license and original link is listed on `/credits.html` (linked in the footer).
  Some photos show a similar model, not the exact product.
- `03_seed.sql` links each photo to its product, but only if the product has no image yet
  (it also switches rows left over from the older `.svg` drawings).
- Staff can **upload real photos** in the admin dashboard (Products → Edit → Upload photos).
  Only PNG, JPEG and WebP up to 3 MB are accepted. The server checks the file's real bytes, picks a
  random file name, and saves it in `frontend/images/uploads/` (not in Git).
  SVG uploads are refused on purpose: an SVG can contain JavaScript (stored XSS).

## Architecture (NFR-09: layered)

```
Browser (frontend/)  ──HTTP/JSON──►  routes ─► controllers ─► services ─► repositories ─► SQL Server
                                     (URL)     (HTTP, input    (business   (the ONLY
                                                validation)     rules)      place with SQL)
```

```
laptopia/
├── database/                 SQL scripts (schema, improvements, seed data)
├── backend/
│   ├── scripts/              seed-staff.js, api-test.js
│   └── src/
│       ├── server.js         entry point: connect to DB, start HTTP server
│       ├── app.js            middleware + routes
│       ├── config/           db.js (connection pool, transactions), settings.js (fees, limits)
│       ├── middleware/       auth.js (JWT + roles), errorHandler.js
│       ├── routes/           shop, admin, product, category routes
│       ├── controllers/      HTTP layer (+ admin/)
│       ├── services/         auth, cart, order, payment, notification logic
│       ├── repositories/     SQL for each table group
│       ├── gateway/          payment gateway + notification provider (test implementations)
│       └── utils/            validation, money math, HttpError
└── frontend/
    ├── *.html                storefront pages
    ├── css/style.css         design tokens + all storefront styles
    ├── js/api.js             fetch wrapper (token, cart key, errors)
    ├── js/ui.js              helpers (escapeHtml, formatPrice, product cards...)
    ├── js/layout.js          shared header/footer/cart badge
    ├── js/pages/             one script per page
    ├── mock-gateway.html     the test payment page
    ├── images/products/      product photos (credits.html lists authors; uploads/ holds staff photos)
    └── admin/                staff dashboard (single-page app)
```

## Requirements coverage

| Requirement | Where |
|---|---|
| FR-01 register, FR-02 login, FR-03 reset password | `auth.service.js`, `register/login/forgot-password/reset-password.html` |
| FR-04 / FR-22 role-based permissions | `middleware/auth.js` (`requireStaff`), `routes/admin.routes.js` |
| FR-05..08 catalog, search, filters, inactive products hidden | `product.repository.js` (`VISIBLE`), `products.html`, `product.html` |
| FR-09..11 cart, current prices, stock & quantity limits | `cart.service.js`, `cart.html` |
| FR-12..14 checkout, summary, order creation (one transaction) | `order.service.js` (`placeOrder`), `checkout.html` |
| FR-15 / FR-16 payment gateway, signed webhook, success only from gateway | `payment.service.js`, `gateway/paymentGateway.js` |
| FR-17 order history & tracking | `account.html`, `order.html` |
| FR-18 order status changes (allowed transitions only) | `order.service.js` (`TRANSITIONS`), admin Orders |
| FR-19 notifications + failure logging + retry | `notification.service.js`, admin Notifications |
| FR-20 / FR-21 products, categories, stock (restock on cancel) | admin Products/Categories, `order.repository.js` (`restock`) |
| FR-23 sales report + CSV export | `report.repository.js`, admin Sales report |
| FR-24 reviews only after delivery + moderation | `review.controller.js`, admin Reviews |
| FR-25 support form | `contact.html`, admin Support messages |
| UC-01 exceptions (out of stock, price changed, payment failed/pending, notification failed) | `order.service.js`, `payment.service.js` (`reconcile`, `retry`) |
| NFR-03 security | bcrypt, JWT, parameterized SQL, XSS escaping, no stack traces to the browser |
| NFR-04 no card data stored | card entry happens only on the gateway page |
| NFR-10 audit log | `audit.repository.js`, admin Audit log |
| NFR-08 / NFR-11 responsive + accessible | CSS breakpoints, labels, focus styles, `aria-*` |
| Risk R-02 overselling | `product.repository.js` (`reserveStock`: atomic `UPDATE ... WHERE stock_qty >= @qty`) |

## Business rules worth knowing for the defense

- **Stock is reserved when the order is placed** and returned if it is cancelled.
- A **card order cannot be shipped until it is paid**. A cash-on-delivery payment becomes SUCCESSFUL when the order is delivered.
- **Totals are recalculated on the server**. If the total differs from what the customer saw, the order is refused (`PRICE_CHANGED`) and the new summary is shown.
- **Deactivate, never delete** products: old orders still reference them.
- Standard delivery is free above 20,000 EGP (see `config/settings.js`).
