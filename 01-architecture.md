# Campus Café Batch Delivery: Architecture

COS209 | Group 8 (Null Void)

## 1. How a request moves through the backend

The backend is built in five layers: routes, middleware, controllers, models and the database. Two requests show them best.

### A student places an order

`POST /api/orders` (FR-C-01 to FR-C-07)

1. The route passes the request to the order controller.
2. Middleware runs first. `authenticate` makes sure the student is logged in, `requireRole` makes sure they are a customer, and `validateOrder` checks that the items are on the menu and in stock, the quantities are sensible and the drop-off zone exists. Bad input gets a 400 and a missing login gets a 401. Neither reaches the database.
3. The controller hands the cleaned-up request to the order model.
4. The model opens a transaction and locks the batch row. It then checks three things: the batch is Open, the server clock is before the cutoff, and the batch is not full. If any check fails, nothing is saved and the student is shown the next batch to roll over to (FR-C-03). If they all pass, the model inserts the order and its items as "awaiting payment", makes the 4-digit PIN and sets a short hold time.
5. PostgreSQL saves the rows and gives back their IDs.
6. The controller replies with `201 Created`, the order, the PIN and the payment details.

An order only counts toward the batch cap once payment is confirmed. The payment provider reports that to `POST /api/payments/webhook`, which goes through the same layers and checks the batch again. If the batch locked while the student was paying, they are offered the next batch or a refund.

### A deliverer confirms a drop-off

`PATCH /api/assignments/:id/deliver` (FR-D-05)

1. The route passes the request to the delivery controller.
2. `authenticate` and `requireRole('deliverer')` run, then `validatePin` checks that the PIN is four digits.
3. The controller calls the assignment model.
4. In one transaction, the model checks that the assignment belongs to this deliverer and that the order is Out for Delivery, then compares the PIN. A match sets `delivered_at`, moves the order to Delivered and adds a line to the audit log. A wrong PIN changes nothing except the log.
5. PostgreSQL commits everything together or nothing at all.
6. The controller sends `200 OK`, or `422` for a wrong PIN so the deliverer can try again.

### The cutoff lock is not a request

Nobody calls an endpoint to lock a batch. A scheduled job inside the app moves each batch from Open to Locked when its cutoff arrives. Step 4 of the order request also checks the cutoff against the server clock, so a job that runs a few seconds late can never let an order sneak in.

## 2. What the backend is made of

- **Accounts and roles** (all roles, FR-A-03): login, the four roles of customer, deliverer, staff and admin, and admin approval or suspension of volunteers. Every request is checked against the role, so a deliverer only sees what they need for their deliveries.
- **Menu** (FR-C-01, FR-S-03): items, options, prices and stock status. Staff edit it, and unavailable items are hidden or marked.
- **Batches** (FR-C-02, FR-C-03, FR-A-01): the schedule, cutoffs, caps and the state flow from Scheduled to Completed, or Cancelled. This is also where the lock job and rollover live.
- **Orders** (FR-C-01 to FR-C-09): the cart, order creation, the PIN, status tracking, history, reorder, and edit or cancel until cutoff.
- **Drop-off zones** (FR-C-04, FR-A-02): the fixed drop-off points and the route groups they belong to.
- **Payments** (FR-C-05): starts a payment with the provider, receives the confirmation, supports transfer, wallet, card and pay on delivery where allowed, and records refunds and credits. No card details are kept on our side.
- **Deliveries** (FR-D-01 to FR-D-08): shift sign-up with the capacity left, check-in 15 minutes before pickup, the manifest, pickup checking by QR code or checklist, PIN confirmation, "unable to deliver" reasons, the backup list and rewards history.
- **Café tools** (FR-S-01 to FR-S-05): the combined prep list for a locked batch, packing slips, the handover view that matches bags to deliverers, and mark as ready.
- **Notifications** (PRD section 9): cutoff reminders, order confirmations, status changes, check-in reminders, the manifest and no-show alerts, sent by WhatsApp, SMS and in the app.
- **Admin and reports** (FR-A-04, FR-A-05): disputes, refunds, manual reassignment and the KPI numbers.
- **Shared code**: validation, error handling, the audit trail and keeping student phone numbers private.

## 3. Technology and the reasons for it

**JavaScript throughout.** We are using JavaScript. Node.js with Express runs the server, and the PWA is JavaScript too, so the student screens, deliverer screens, café dashboard, admin console and API all use one language. With four roles to build, that matters more than any one framework feature.

**PostgreSQL.** The PRD says orders must never be lost or duplicated in the rush before a cutoff. Transactions and row locks let the batch check and the order insert happen as a single step. The data is also relational, and the café's prep list ("14x Jollof Rice, 8x Chicken") is just a total over the order items of a locked batch.

**One app with modules.** Placing an order, counting it against the batch and confirming payment have to succeed or fail together, which is simplest when they live in one app and one database. Part 2 goes into this.

**A payment provider such as Paystack or Flutterwave.** Because card details are never stored by us, the provider takes the payment and tells our server when it is confirmed.

**A WhatsApp and SMS provider.** Students already live on these, and the PRD uses them for cutoff and arrival alerts and as a fallback when the network is weak.

**A managed hosting platform.** The app and database sit in one place with HTTPS included, and we get a reliable server clock for timing batches. Maintenance can then be kept outside batch hours.

**Our own code for the batch rules.** Cutoffs, caps, rollover, the prep list, the manifest and the PIN check are what make this a batch delivery system, so we write them ourselves.
