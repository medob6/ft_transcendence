# Role B — Mohamed Boussetta | SouqCraft backend contributions

> Supporting evidence for the project README and 42 evaluation. Main role:
> Tech Lead and ASP.NET Core backend development, with shared integration across Team A's
> database/schema, Team C/D frontend and Team E's deployment systems.
> This is not a claim to exclusive authorship of every related source file.

## 1. Contribution map

| Area | Engineering contributions | GitHub evidence |
| --- | --- | --- |
| Initial backend | Early API/Core/Infrastructure setup, DI, controllers, repository/specification/error integration | [PR #10](https://github.com/meslakiam/ft_transcendence/pull/10) |
| Identity & OAuth | Identity and EF Core integration; registration, profile/address, Google callback, admin/user roles | [#24](https://github.com/meslakiam/ft_transcendence/pull/24), [#55](https://github.com/meslakiam/ft_transcendence/pull/55), [#56](https://github.com/meslakiam/ft_transcendence/pull/56), [#70](https://github.com/meslakiam/ft_transcendence/pull/70) |
| Advanced authorization | Admin users/orders, role changes, soft deletion, session invalidation, owner/privacy checks | [#70](https://github.com/meslakiam/ft_transcendence/pull/70), [#114](https://github.com/meslakiam/ft_transcendence/pull/114), [#135](https://github.com/meslakiam/ft_transcendence/pull/135) |
| Redis cart | Authenticated cart, cache/stock interactions and batched product lookups | [#54](https://github.com/meslakiam/ft_transcendence/pull/54), [#72](https://github.com/meslakiam/ft_transcendence/pull/72), [#175](https://github.com/meslakiam/ft_transcendence/pull/175) |
| Orders/checkout | Buyer orders; seller splits; trusted price and stock; checkout identity; order status counts and paging; seller fulfillment | [#83](https://github.com/meslakiam/ft_transcendence/pull/83), [#131](https://github.com/meslakiam/ft_transcendence/pull/131), [#146](https://github.com/meslakiam/ft_transcendence/pull/146) |
| Stripe | PaymentIntent, signed webhook, deduplication, reconciliation, refunds, timeout/expiry, retry safety | [#84](https://github.com/meslakiam/ft_transcendence/pull/84), [#85](https://github.com/meslakiam/ft_transcendence/pull/85), [#86](https://github.com/meslakiam/ft_transcendence/pull/86), [#87](https://github.com/meslakiam/ft_transcendence/pull/87), [#204](https://github.com/meslakiam/ft_transcendence/pull/204) |
| SignalR | Hub, private and public/group events, presence, admin group isolation and error handling | [#69](https://github.com/meslakiam/ft_transcendence/pull/69), [#149](https://github.com/meslakiam/ft_transcendence/pull/149), [#164](https://github.com/meslakiam/ft_transcendence/pull/164), [#174](https://github.com/meslakiam/ft_transcendence/pull/174) |

## 2. Request-to-database flow

```text
Angular → HTTPS/Nginx → ASP.NET Core API middleware
  → Authenticate identity → Authorize role AND resource ownership
  → Controller / DTO validation → business service (Core interface)
  → Infrastructure (EF Core/Redis/Stripe/SignalR) → SQL Server / external provider
```

**Three layers:** Core defines domain types and contracts; Infrastructure
implements SQL/Redis/Stripe access; API owns HTTP, DI and the request pipeline.
This is one backend application, not independently deployed microservices.

## 3. Identity, roles, Google OAuth

- Identity manages password hashing, user stores, cookies/tokens, roles,
  security stamps and account lifecycle.
- An authenticated request creates a ClaimsPrincipal; [Authorize] filters
  anonymous callers; role restrictions and ownership checks are different.
- Google OAuth exchanges an external login through the backend callback
  and signs the user into local Identity; frontend callback returns users
  to the relevant page.
- A soft-deleted user should no longer sign in or appear in public results,
  while existing orders/foreign keys remain historically consistent.
- Demo: standard login, Google login (when configured), profile edit,
  forbidden admin endpoint, valid admin view, role change, deleted account.

## 4. Checkout and payments — hardest consistency problem

```text
Cart (Redis) → SQL trusted products/prices → transaction:
   reserve stock + Order + SellerOrder(s) → committed SQL
       ↓
Stripe PaymentIntent (key identifies checkout)
       ↓
Stripe.js confirmation → signed Stripe webhook → verified state + event receipt
       ↓
seller fulfillment / refund → stock restoration + cache invalidation
       ↕
background reconciliation for missed or delayed Stripe events
```

- Never trust Angular total/currency or client payment-success redirects.
- SQL transactions protect order and stock; Stripe is outside that transaction.
- A stable checkout GUID distinguishes a retry from a new purchase.
- A verified webhook must check checkout identity, buyer, amount and currency.
- Event IDs are deduplicated so a replay does not repeat stock/state effects.
- New refund idempotency keys include the Stripe payment identity; legacy
  payments without modern metadata require controlled compatibility rules.
- A stale ambiguous attempt may be blocked pending manual reconciliation;
  avoiding accidental duplicates is more important than blindly retrying.

**Evaluation demo in Stripe test mode:** one checkout, payment retry with the
same PaymentIntent, successful payment, duplicate signed event ignored,
partial seller refund, admin full refund, missed-webhook reconciliation,
two buyers protected by authorization. Record observable outcomes, not just
CI builds. Do not demonstrate with real customer payments.

## 5. Realtime delivery and privacy

- Public product events carry identifiers and allow clients to refresh
  non-sensitive data.
- Private order changes use `Clients.User(buyerId)`; admin-only updates
  use a role-checked group; seller-page subscribers use a public seller group.
- Connected users with multiple browser tabs should not appear as several
  online identities. Connection loss requires a safe refresh/reconnect strategy.
- Realtime updates are hints, not a second source of truth; the HTTP API and SQL
  database remain authoritative.
- Demo with two authenticated users plus anonymous visitor: verify that the
  visitor sees public catalog events but not other buyers' orders.

## 6. Difficult lessons and trade-offs

1. **Cross-service atomicity:** cannot put Stripe and SQL into one transaction.
   Use durable operation identity, idempotency, state reconciliation and explicit
   handling for uncertainty.
2. **Ownership:** [Authorize] protects a route but does not guarantee the
   current user owns an order or sale; every query must scope by user/seller.
3. **Performance:** cart pages fetching each product individually can overload
   the API; batching product IDs and filtering stale lines reduces requests.
4. **State machine:** a late failed event must not downgrade an order already
   paid/refunded. Seller fulfillment and aggregate payment status differ.
5. **Team integration:** domain, frontend and infrastructure work progressed
   concurrently; build/merge conflicts required rebases, small PRs and review.
6. **AI and verification:** AI is useful for explanations and draft fixes, but
   assertions about money and security require human review and real sandbox
   tests. A compiled build does not establish payment correctness.

## 7. Module points: contribution scope, not individual grading

The team selected 24 points in total (six Major modules and twelve Minor).
The latest README records 19 candidate implementation points because some
modules remain qualified/unverified. The modules where I contributed substantial
backend implementation are:

| Major module | Points in project plan | Individual contribution evidence |
| --- | ---: | --- |
| Real-time features | 2 | SignalR Hub, event sender, presence, public and private events |
| Standard user management | 2 | Identity, accounts, profiles, follows / presence integration |
| Advanced permissions | 2 | Admin roles/actions, ownership, soft delete, session protections |
| Module of choice: Stripe payments | 2 | Checkout, webhook, retries, reconciliation, refunds |
| **Scope total** | **8** | **Not a personal awarded score and not exclusive ownership** |

Other shared work includes frameworks, EF Core, search, OAuth, notification and
2FA integration. These overlaps cannot simply be added to individual points.

## 8. Presentation plan (8–12 minutes)

- 60 seconds: SouqCraft problem statement, five roles and architecture.
- 90 seconds: API/Core/Infrastructure, DI and Identity/roles.
- 90 seconds: carts, SQL orders and seller splitting.
- 2 minutes: Stripe happy path, webhooks, refund safety and failure cases.
- 90 seconds: SignalR event privacy and multi-tab presence.
- 60 seconds: hardening, debugging, PR review and lessons.
- 60 seconds: modules, evidence, limitations and questions.

**Useful code entry points:**
[`Program.cs`](../backend/API/Program.cs),
[`AccountController`](../backend/API/Controllers/AccountController.cs),
[`AdminController`](../backend/API/Controllers/AdminController.cs),
[`RealtimeHub`](../backend/API/Hubs/RealtimeHub.cs),
[`OrderCheckoutService`](../backend/Infrastructure/Services/OrderCheckoutService.cs),
[`OrderPaymentService`](../backend/Infrastructure/Services/OrderPaymentService.cs),
[`StripePaymentGateway`](../backend/Infrastructure/Services/StripePaymentGateway.cs),
[`SellerSalesService`](../backend/Infrastructure/Services/SellerSalesService.cs).

Course journal: https://app.notion.com/p/3deb71edad8c802bbdd8c7a5155cc37a

**Evidence note:** PR authorship establishes submitted and merged work, not a
line-by-line measurement of individual engineering effort. This guide is a
clear, reviewable account of contributions and implementation responsibilities.
