# SouqCraft — Mohamed Boussetta (mbousset)

## Backend engineering contributions | ft_transcendence, 42 Network

This document is a standalone, copy-ready account of my work on SouqCraft. It supplements the team's main [README](https://github.com/meslakiam/ft_transcendence/blob/main/README.md) without claiming exclusive authorship of shared code. The corresponding full README update and detailed evidence guide are proposed in [PR #223](https://github.com/meslakiam/ft_transcendence/pull/223).

### Role and impact

**Role:** Tech Lead, Backend Developer (Team B). I helped set up the early backend foundation and subsequently worked across ASP.NET Core Identity, authentication and authorization, Google OAuth, Redis shopping carts, buyer/seller orders, Stripe payments, refunds, webhooks, background reconciliation, SignalR realtime features, administrative functionality, security, performance and integration fixes.

At the time this contribution summary was compiled, the account **medob6** had **47 merged pull requests** in the project. This is supporting Git history, not a precise measurement of individual effort.

### Architecture and initial setup

- Helped establish the original **API / Core / Infrastructure** structure, early controllers and Dependency Injection wiring.
- Integrated repository and specification abstractions, EF Core query architecture and consistent API error handling as the backend evolved.
- Used C# domain entities and EF Core mapping with SQL Server; Team A was the principal owner of shared domain/schema infrastructure.
- Evidence: [PR #10 — Backend foundations](https://github.com/meslakiam/ft_transcendence/pull/10).

### Accounts, authentication and permissions

- Integrated **ASP.NET Core Identity** and its EF Core persistence; implemented custom account and profile/address operations.
- Implemented the **backend Google OAuth** sign-in and callback logic, linking the external login to a local account.
- Implemented roles and admin user management, security-related account restrictions, administrator bootstrap, soft deletion and session invalidation.
- Applied authenticated user-ownership checks to sensitive resources, beyond basic `[Authorize]` attributes.
- Evidence: [#24](https://github.com/meslakiam/ft_transcendence/pull/24), [#55](https://github.com/meslakiam/ft_transcendence/pull/55), [#56](https://github.com/meslakiam/ft_transcendence/pull/56), [#70](https://github.com/meslakiam/ft_transcendence/pull/70), [#114](https://github.com/meslakiam/ft_transcendence/pull/114).

### Redis, catalog integration and shopping cart

- Implemented authenticated Redis cart workflows and related cache interactions.
- Prevented stale payment metadata from being reused after edits to a cart.
- Improved cart product loading with batched lookups to reduce excessive HTTP requests and handle unavailable product lines.
- Added seller-owner product filtering and public seller/follow integration where required.
- Evidence: [#54](https://github.com/meslakiam/ft_transcendence/pull/54), [#72](https://github.com/meslakiam/ft_transcendence/pull/72), [#113](https://github.com/meslakiam/ft_transcendence/pull/113), [#175](https://github.com/meslakiam/ft_transcendence/pull/175).

### Orders, inventory and seller fulfillment

- Built buyer order APIs and helped implement idempotent checkout using a persistent checkout GUID.
- Validated current prices, seller identity and inventory from SQL Server rather than trusting the browser or Redis cart.
- Split one buyer checkout into a parent Order and per-seller SellerOrder records, with historical product and price snapshots.
- Worked on stock reservation, order status filters and counts, delivery-method endpoints and admin order views.
- Implemented seller sales list, summary and detail APIs, and ship, deliver and eligible cancel/refund transitions.
- Evidence: [#81](https://github.com/meslakiam/ft_transcendence/pull/81), [#83](https://github.com/meslakiam/ft_transcendence/pull/83), [#131](https://github.com/meslakiam/ft_transcendence/pull/131), [#132](https://github.com/meslakiam/ft_transcendence/pull/132), [#146](https://github.com/meslakiam/ft_transcendence/pull/146).

### Stripe payments, refunds and reliability

- Integrated the backend **Stripe.net** gateway and PaymentIntent creation from trusted order amounts.
- Implemented signed webhook processing, server-side payment status transitions, event receipt deduplication and protection against delayed or repeated events.
- Added full admin refunds, per-seller partial refund logic, controlled stock restoration, unpaid-order expiry and periodic reconciliation.
- Addressed Stripe idempotency collisions after database resets and introduced checkout identity verification and conservative handling of uncertain legacy attempts.
- **Engineering challenge:** Stripe and SQL Server cannot participate in the same ACID transaction. The design uses stable identifiers, idempotency, state machines and reconciliation to handle partial failure.
- Evidence: [#84](https://github.com/meslakiam/ft_transcendence/pull/84), [#85](https://github.com/meslakiam/ft_transcendence/pull/85), [#86](https://github.com/meslakiam/ft_transcendence/pull/86), [#87](https://github.com/meslakiam/ft_transcendence/pull/87), [#162](https://github.com/meslakiam/ft_transcendence/pull/162), [#204](https://github.com/meslakiam/ft_transcendence/pull/204).

### SignalR and realtime security

- Added the authenticated SignalR Hub, user-targeted event sender and multi-tab online presence.
- Extended the realtime server to deliver public product/stock events, seller-page updates, authenticated buyer-only order events and role-restricted administrator events.
- Addressed public/private group separation, role demotion while connections remain open, and resilient event handling.
- Realtime messages contain minimal identifiers; SQL and the authorized HTTP APIs remain the source of truth.
- Evidence: [#69](https://github.com/meslakiam/ft_transcendence/pull/69), [#149](https://github.com/meslakiam/ft_transcendence/pull/149), [#164](https://github.com/meslakiam/ft_transcendence/pull/164), [#174](https://github.com/meslakiam/ft_transcendence/pull/174).

### Admin APIs and additional integration work

The project includes my contributions to admin roles, users, order/refund access, account soft deletion, seller access restrictions, pagination and search validation, seller/avatar information in API responses, migration integration and resolving conflicts between evolving feature branches.

Evidence: [#70](https://github.com/meslakiam/ft_transcendence/pull/70), [#114](https://github.com/meslakiam/ft_transcendence/pull/114), [#132](https://github.com/meslakiam/ft_transcendence/pull/132), [#186](https://github.com/meslakiam/ft_transcendence/pull/186), [#203](https://github.com/meslakiam/ft_transcendence/pull/203).

### Contribution to 42 modules

The team's selected list is **24 planned module points** (6 major × 2 + 12 minor × 1). The inspected project README currently identifies **19 candidate implemented team points**, with qualifications that require demonstrations or further verification. These numbers are not individually awarded grades.

| Major module | Planned module points | My scope |
| --- | ---: | --- |
| Real-time features | 2 | SignalR backend, groups, presence and private/public event delivery |
| Standard user management | 2 | Identity, profiles, accounts and social integration |
| Advanced permissions | 2 | User/Admin roles, ownership, restricted endpoints, soft deletion |
| Custom Stripe payments and order lifecycle | 2 | Payments, checkout, webhooks, reconciliation, refunds |
| **Total substantial major-module scope** | **8** | **Shared team achievement, not an individual mark** |

I also worked on portions of shared framework, EF Core, search, OAuth and other features. Their points must not be counted twice or claimed as exclusively mine.

### What I would demonstrate to 42 evaluators

1. Trace Angular → authentication middleware → ASP.NET Core controller → Core service contract → Infrastructure → SQL Server, Redis or Stripe.
2. Register/login, verify one forbidden admin action, and inspect the authorization/ownership checks.
3. Show a cart checkout producing one order with separate seller shares and reserved stock.
4. Demonstrate **Stripe test mode** PaymentIntent confirmation, signed webhook settlement, a seller-share refund and safe retry behavior (only if configured and tested).
5. Connect two users and a visitor via SignalR to demonstrate which events are public and which are private.
6. Open the linked PRs and explain how I diagnosed errors, resolved integration conflicts and evaluated AI-assisted suggestions.

### AI usage and testing limits

AI tools supported my learning, explanations, code review and documentation. Generated suggestions were not treated as proof: peer review, diff inspection, builds and targeted testing are necessary. A passing .NET or GitHub Actions build does **not** prove that payment/refund race conditions, browser interoperability or disaster recovery are correct in production.

Learning journal: [MarketPlace (.Net + Angular)](https://app.notion.com/p/3deb71edad8c802bbdd8c7a5155cc37a). Detailed project contribution proposal: [PR #223](https://github.com/meslakiam/ft_transcendence/pull/223).
