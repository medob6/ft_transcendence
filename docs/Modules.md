# What each person builds

Modules earn points. Everything else earns none but fails the project if missing.

**⚑ = not in the course.** No lecture covers it — you design and build it yourself.

**Team-wide: Frameworks (Angular + ASP.NET Core) — Major, 2 pts.** Counted once, not per person.

Total claimed: **25 pts**. 14 to pass, 19 is the bonus ceiling.

Across the whole project, 72 of 146 items are ⚑ — the course covers about 51% of what you ship.

---

## A — backend core · database

*9 of 30 items ⚑*

**Modules — 5 pts**
- ⚑ Public API — API key, rate limiting, Swagger docs, 5+ endpoints — Major, 2
- ORM (EF Core) — Minor, 1
- ⚑ Notification system — all create / update / delete — Minor, 1 *(shared with C, counted once)*
- ⚑ Data export / import — JSON, CSV, XML — Minor, 1

**Also builds**
- [x] .NET solution structure — API, Core, Infrastructure projects
- [x] All entity models and EF entity configurations *(Product, Image, Address, DeliveryMethod, ApiKey, Notification, Order, SellerOrder, OrderItem, StripeProcessedEvent, ShopFollow; Coupon cut)*
- [x] DbContext
- [x] SQL Server: EF Core SQL Server provider
- [x] SQL Server: secret-based connection string
- [x] Every migration in the project
- [x] Seed data
- [x] Generic repository
- [x] Specification pattern classes
- [x] Pagination spec
- [x] Sorting spec
- [x] Filtering spec
- [x] Search spec
- [x] Base API controller
- [x] Product and listing CRUD endpoints
- [x] ⚑ Seller ownership on products
- [x] Redis connection
- [x] Redis cache service
- [ ] Response caching attribute
- [x] Cache invalidation
- [x] Order aggregate *(Order → SellerOrder → OrderItem)*
- [x] Unit of Work
- [x] ⚑ API key authentication handler
- [x] ⚑ Rate limiting configuration
- [x] ⚑ Swagger / OpenAPI documentation
- [x] ⚑ Export endpoints *(`GET products/export?format=csv|json`, ZIP with photos; no XML)*
- [x] ⚑ Import endpoints with validation *(`POST products/import`, ZIP; client screen in progress)*
- [ ] ⚑ EF Core SaveChanges interceptor raising notification events
- [ ] ⚑ Database schema diagram for the README
- [ ] ⚑ API contract document *(with B)*

---

## B — Tech Lead · backend features

*8 of 27 items ⚑*

**Modules — 6 pts**
- Standard user management — Major, 2
- Advanced permissions — roles, user CRUD — Major, 2
- Stripe payments — Module of choice, Major, 2

**Also builds**
- [x] ASP.NET Identity setup
- [x] Register endpoint
- [x] Login endpoint
- [x] Logout endpoint
- [x] Password hashing and salting configuration
- [x] Token / cookie authentication
- [x] User profile endpoint: get
- [x] User profile endpoint: update
- [x] ⚑ Avatar endpoint *(`PUT` / `DELETE account/avatar`; built by E with the file upload)*
- [x] Roles — admin, seller, buyer *(Admin and User; every user can sell)*
- [x] Admin controller
- [x] ⚑ Admin users: list endpoint
- [x] Admin users: change role endpoint *(`PUT admin/users/{id}/role`)*
- [x] ⚑ Admin users: delete endpoint *(soft delete)*
- [ ] Authorization policies on every endpoint
- [x] SignalR hub *(`/api/hubs/realtime`; product, stock, order, seller events, online status, visitors)*
- [x] Order controller
- [x] Order queries *(buyer orders, seller sales, admin orders, paged)*
- [x] PaymentIntent creation
- [x] ⚑ Idempotency keys on PaymentIntent creation
- [x] Stripe webhook endpoint with signature verification
- [x] ⚑ Webhook event deduplication *(`StripeProcessedEvents`)*
- [x] ⚑ Order state machine tolerant of webhook-before-redirect
- [x] ⚑ Per-seller order split
- [x] ⚑ Reconciliation job for missed webhooks *(`StripeReconciliationWorker`)*
- [x] Refund endpoint *(admin and seller)*
- [ ] Server-side validation on every endpoint he owns

---

## C — frontend core

*11 of 36 items ⚑*

**Modules — 4 pts**
- Real-time features (SignalR) — Major, 2
- Advanced search — filters, sorting, pagination — Minor, 1
- ⚑ Notification system — Minor, 1 *(shared with A, counted once)*
- ⚑ RTL support — Minor, 1

**Also builds**
- [x] Angular application structure and folder layout
- [x] Routing
- [x] Lazy-loaded routes
- [x] Error HTTP interceptor
- [x] Loading HTTP interceptor
- [x] Progress bar
- [x] Toast / snackbar service
- [x] 404 page
- [x] Server error page
- [ ] API base service
- [x] Signals store: cart
- [x] Signals store: user
- [x] Signals store: notifications *(`NotificationService`, `unreadCount`)*
- [x] Product list page
- [x] Product detail page
- [x] Filter dialog
- [x] Sort control
- [x] Pagination
- [x] Search box
- [x] SignalR client service
- [x] ⚑ Reconnection and disconnect handling
- [x] ⚑ Online presence indicator *(seller page)*
- [x] ⚑ Live stock and price updates on the product page
- [x] ⚑ Notification bell
- [x] ⚑ Notification centre *(page `/notifications`)*
- [x] ⚑ RTL layout mirroring
- [x] ⚑ Direction switching
- [x] ⚑ Responsive layouts and mobile breakpoints
- [x] ⚑ Custom Tailwind theme: colour palette
- [x] ⚑ Custom Tailwind theme: typography
- [x] Shared component: button
- [x] Shared component: input *(the reusable form input, used by D's forms)*
- [x] Shared component: card *(a CSS class)*
- [x] Shared component: empty state
- [ ] ⚑ Console error and warning cleanup

---

## D — Product Owner · frontend features

*24 of 33 items ⚑*

**Modules — 5 pts**
- ⚑ User interaction —  profiles, friends — Major, 2 *(friends = follow a shop, Following / Followers page)*
- ⚑ OAuth 2.0 — Minor, 1
- ⚑ 3 languages (EN / FR / AR) — Minor, 1

**Also builds**
- [x] Login form with validation
- [x] Register form with validation
- [x] Auth guard *(guest guard too)*
- [ ] Role guard
- [ ] Empty-cart guard
- [x] ⚑ Profile page
- [x] ⚑ Edit-profile form
- [x] ⚑ Avatar upload UI *(upload and remove)*
- [x] ⚑ OAuth login buttons
- [x] ⚑ OAuth callback handling *(`account/auth-callback`; check Google login end to end)*
- [x] ⚑ Transloco setup
- [x] ⚑ EN translation file
- [x] ⚑ FR translation file
- [x] ⚑ AR translation file
- [x] ⚑ Language switcher
- [ ] Admin orders table with row actions *(in progress)*
- [ ] ⚑ Admin users table *(in progress)*
- [x] Confirmation dialogs
- [ ] Role-based display directive
- [x] ⚑ Add product *(done by C: `/products/new`, photos 1–5)*
- [x] ⚑ Edit product *(done by C: `/products/:id/edit`, photos)*
- [x] ⚑ Delete product *(done by C)*
- [x] ⚑ Seller profile page *(done by C: own page with "New product", header link)*
- [x] Checkout stepper UI *(with B; creates the order, Stripe payment, Pay again)*
- [x] ⚑ Privacy Policy page
- [x] ⚑ Terms of Service page

---

## E — Project Manager · DevOps

*20 of 20 items ⚑*

**Modules — 3 pts**
- ⚑ File upload and management — Minor, 1
- ⚑ 2FA — Minor, 1
- ⚑ Health checks, status page, backups and DR — Minor, 1

**Also builds**
- [x] ⚑ `Dockerfile` for the API
- [x] ⚑ `Dockerfile` for the Angular build served by nginx
- [x] ⚑ `docker-compose.yml` — api, client, SQL Server, Redis, migration job and nginx
- [x] ⚑ nginx configuration and reverse proxy
- [x] ⚑ HTTPS with a self-signed certificate
- [x] ⚑ `.env`
- [x] ⚑ `.env.example` *(⚠ the real Google client secret is in it on `main` since #95: revoke it and empty the values)*
- [x] ⚑ `.gitignore` entries
- [x] ⚑ One GitHub Actions workflow that verifies the backend and frontend build without errors
- [x] ⚑ File upload endpoints with type and size validation *(product images and avatar)*
- [x] ⚑ File storage with access control *(volume `image-uploads`; only the owner changes or deletes; files are public to read)*
- [x] ⚑ TOTP 2FA: setup *(through Identity `manage/2fa`)*
- [x] ⚑ TOTP 2FA: QR code
- [x] ⚑ TOTP 2FA: verification at login *(logout forgets the 2FA browser cookie; recovery codes left out, team choice)*
- [x] ⚑ Health check endpoints *(`/health`: SQL Server + Redis)*
- [ ] ⚑ Status page *(in progress)*
- [x] ⚑ Database backup script scheduled in compose
- [x] ⚑ Documented restore and disaster recovery procedure
- [x] ⚑ README
- [x] ⚑ Work tracking with GitHub Issues

Production build and CI concepts come from S19 lectures 213, 214, 220 and 223. Nothing else in E's list has a lecture.

---

## Everyone

- Commits under their own name, in meaningful messages, throughout the project
- Their own section of the README — features built, modules owned, challenges faced
- Ability to explain the frontend, the backend and the database at defense
- Ability to explain one part of the project they did not write
