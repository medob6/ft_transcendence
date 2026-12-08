*This project has been created as part of the 42 curriculum by ijoubair, mbousset, aazzaoui, yanflous, imeslaki.*

# SouqCraft — ft_transcendence

## Description

**SouqCraft** is a marketplace where registered users can both buy and sell
products. Its goal is to deliver a complete web application: discovering products,
managing a shop, placing an order with several sellers, and tracking payment and
fulfillment through one interface.

### Key Features

- Product search and filtering
- Seller-owned listings and photos
- User profiles and shop follows
- Persistent cart
- Stripe test payments
- Buyer orders and seller sales
- Administration
- Notifications
- Live stock and presence updates
- Google sign-in
- Authenticator-based two-factor authentication
- Multilingual interface (English, French, and Arabic) with right-to-left layout

### Architecture Overview

- Angular frontend
- Single layered ASP.NET Core backend (`API`, `Core`, and `Infrastructure` projects)
- SQL Server for relational data
- Redis for carts and caching
- Docker Compose deployment behind an HTTPS Nginx gateway

Quick links: [Instructions](#instructions), [Team](#team-information),
[Stack](#technical-stack), [Database](#database-schema),
[Features](#features-list), [Modules](#modules),
[Contributions](#individual-contributions), [Resources](#resources).

## Team Information

| Member | Role(s) | Main track |
| --- | --- | --- |
| **ijoubair** — Imane Joubair (A) | Backend Developer | Order/follow/notification/API-key schema & migrations, caching, import/export, notifications |
| **mbousset** — Mohamed Boussetta (B) | Tech Lead; Backend Developer | Core backend setup, Identity & permissions, multi-seller orders, Stripe payments, SignalR hub |
| **aazzaoui** — Alae Azzaoui (C) | Frontend Core Developer | Angular architecture, custom design system, core marketplace screens, SignalR client, Redis cart, RTL layout |
| **yanflous** — Youness Anflous (D) | Product Owner; Frontend Developer | Auth/OAuth/2FA UI, profile/avatar, checkout/orders/sales/admin UI, i18n (en/fr/ar), legal pages |
| **imeslaki** — Ilyas Meslakiam (E) | Project Manager; DevOps & Feature Developer | Docker/Compose, HTTPS Nginx, Infisical secrets, CI, file storage, rate limits/Swagger, health & backups |

## Project Management

### Workflow & Task Distribution

- **Course foundation:** We started by building the core e-commerce base from a Udemy course, divided across the five team tracks.
- **Feature development:** Once the course base was complete, all marketplace features, fixes, and integrations were planned and tracked through **GitHub Issues**.
- **Branching & CI:** Work is developed on feature branches and merged into `main` via pull requests. GitHub Actions validates backend/frontend builds, Docker image builds, Compose configuration, and secret-provisioning checks.

### Communication & Coordination

- **GitHub Issues & pull requests:** Track tasks, bugs, code reviews, and technical decisions.
- **Discord:** Main channel for daily team communication, with automated pull request and review notifications from GitHub Actions.

## Technical Stack

Versions here describe repository declarations, rather than the latest available
releases. Exact frontend dependency resolutions are in
[package-lock.json](client/package-lock.json); backend versions are in the
[API](backend/API/API.csproj) and
[Infrastructure](backend/Infrastructure/Infrastructure.csproj) project files.

| Layer | Technologies / configured versions | Reason for the choice |
| --- | --- | --- |
| Frontend | Angular `^22.1.0`, Angular CLI/build `^22.1.8`, TypeScript `~6.0.2`, RxJS `~7.8.0` | Typed components, lazy routing, reactive forms, signals, and shared state across marketplace screens. |
| Styling and localization | Tailwind CSS `^4.3.3`, Transloco `^8.4.0`, local SVG icons and shared components | A consistent custom interface with responsive layouts and language/direction switching. |
| Backend | C#, ASP.NET Core / .NET `10.0` | Controllers, dependency injection, Identity, validation, and background work in a single deployable backend. |
| Database and ORM | SQL Server image `2025-latest`; EF Core SQL Server/Identity packages `10.0.11` | Relational constraints and transactions suit inventory, orders, and users; EF migrations keep the schema versioned alongside C# models. |
| Cache and carts | Redis `8-alpine`; StackExchange.Redis `2.8.31` | Shared catalog cache and signed-in Redis Hash carts with atomic item updates. SQL Server remains the source of truth for prices and stock. |
| Authentication | ASP.NET Core Identity, Google OAuth, TOTP via Identity; `qrcode` `^1.5.4` | Password/account and role management, external sign-in, and authenticator setup without separate authentication infrastructure. |
| Real-time | ASP.NET Core SignalR; browser client `^11.0.0` | Server push for product, stock, order, cart, presence, and notification changes, with reconnect handling. |
| Payments and exchange | Stripe.net `53.1.0`, Stripe.js `^10.3.0`, CsvHelper `30.0.1` | Stripe Elements handles payment entry; the backend owns order/payment rules. CSV/JSON ZIP packages support catalog portability. |
| Deployment | Docker Compose, Nginx `1.29-alpine`, Node `22-alpine` builder, .NET `10.0` build/runtime images | Repeatable builds, gateway TLS termination, internal service networking, and startup dependency ordering. |
| Secrets and automation | Infisical CLI `0.45.14`, Stripe CLI `v1.55.17`, Bash/Make, GitHub Actions, cron | File-mounted secrets, local test webhooks, repeatable operator commands, build checks, and scheduled backups. |

Several container tags float to new patches. They are not immutable version
pins. Host Node and .NET are optional when using the container workflow.

### Application architecture

```mermaid
flowchart LR
    Browser -->|HTTPS| Nginx
    Nginx --> Angular[Angular static assets]
    Nginx -->|API / health / SignalR| API[ASP.NET Core API]
    API --> SQL[SQL Server]
    API --> Redis[Redis carts and cache]
    API --> Images[Uploaded image volume]
    API --> Stripe[Stripe sandbox]
    Infisical --> Fetch[Secret fetch jobs]
    Fetch -->|Read-only runtime files| API
    Backup[Scheduled backup service] --> SQL
    Backup --> Archive[External SQL backup volume]
    Backup --> Marker[Backup completion marker]
    API -->|Read-only| Marker
```

The project dependency direction is `API → Infrastructure → Core`, with API
also referencing Core. Core contains domain entities and interfaces;
Infrastructure implements persistence and integrations; API handles HTTP,
authentication, real-time delivery, and application wiring.

## Instructions

### Prerequisites

- **Core tools:** Git, Bash, GNU Make, Docker Engine + Compose plugin (`docker compose`) on x86-64 Linux.
- **Host utilities:** `jq`, OpenSSL, `flock`, and `curl`.
- **Accounts & secrets:** Your own Infisical project (pointed to via `INFISICAL_PROJECT_ID` in `.env`), a Google OAuth web client, and an optional Stripe sandbox account.
- *Host Node 22 and .NET 10 are optional — the Dockerfiles provide them.*

### 1. Clone and create `.env`

```sh
git clone https://github.com/meslakiam/ft_transcendence.git
cd ft_transcendence
make env
```

`make env` copies `.env.development.example` to the git-ignored `.env` if missing (`.env.production.example` is also provided via `make prod`).

Key `.env` settings to review:
- `HTTP_PORT` / `HTTPS_PORT` (`8081` / `8443`), `ADMIN_EMAIL` (default `owner@example.com`)
- `INFISICAL_PROJECT_ID`, `INFISICAL_DOMAIN`, `INFISICAL_ENVIRONMENT`
- `STRIPE_ENABLED` (`true` by default; set `false` if running without Stripe sandbox keys)

### 2. Remote secrets (Infisical)

Secrets are never committed to Git or `.env`. Create your own Infisical project, set `INFISICAL_PROJECT_ID` (and domain/environment) in `.env`, and add:
- `/passwords`: `DB_SA_PASSWORD`, `ADMIN_PASSWORD`
- `/TLS-certificate`: `dev.crt`, `dev.key`
- `/dataprotection-certificate`: `certificate.pem`, `private.pem`
- `/google-auth`: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `FRONTEND_AUTH_CALLBACK_URL`
- `/stripe` *(when `STRIPE_ENABLED=true`)*: `Stripe__SecretKey`, `Stripe__WebhookSecret`, `Stripe__PublishableKey`

Register `https://localhost:8443/signin-google` in your Google OAuth client. See [Stripe setup](docs/services/STRIPE_TEST_SETUP.md) for sandbox payment setup.

### 3. Build and start

```sh
make up
make ps
```

`make up` signs in to Infisical (browser prompt on first run), fetches secrets, runs EF migrations, builds the Angular client and API, and starts all services. One-shot jobs (`client`, `ef-update`, `google-secrets`, `stripe-secrets`) exit with `0`.

*(Optional — for local Stripe webhooks: run `make stripe-login`, save `make stripe-webhook-secret` as `Stripe__WebhookSecret` in Infisical `/stripe`, then run `make up`.)*

### 4. Open and verify

- **App:** `https://localhost:8443` (trust the local dev certificate on first visit)
- **Status page:** `https://localhost:8443/status` (run `make backup` once to clear the initial backup freshness `503`)
- **API docs (Development):** `https://localhost:8443/swagger`
- **Health & API check:**

```sh
curl --fail --cacert secrets/certs/dev.crt https://localhost:8443/health
curl --fail --cacert secrets/certs/dev.crt 'https://localhost:8443/api/products?pageSize=1'
```

- **Admin login:** sign in with `ADMIN_EMAIL` / `ADMIN_PASSWORD` and open `/admin/users` or `/admin/orders`.
- **Public API:** generate a key in Account Settings and pass it via `X-API-Key` to `/api/integrations/products`.

### 5. Stop, logs, and reset

```sh
make down                         # Stop containers (keeps data volumes)
make up                           # Rebuild and start
docker compose logs --tail=100 api nginx ef-update
make fclean                       # Remove containers, local images, and data volumes
```

### Optional host builds (without Docker)

Requires .NET SDK 10.0 and Node.js 22:

```sh
dotnet build backend/Ecommerce.slnx --configuration Release
cd client && npm ci && npm run build -- --configuration production
```

## Database Schema

SQL Server stores application entities and ASP.NET Identity records. The source
of truth is [StoreContext](backend/Infrastructure/Data/StoreContext.cs),
[entity configurations](backend/Infrastructure/Config/), and the EF migrations in
[Infrastructure/Migrations](backend/Infrastructure/Migrations/) and
[Infrastructure/Data/Migrations](backend/Infrastructure/Data/Migrations/).

```mermaid
erDiagram
    AspNetUsers }o--o| Addresses : saves
    AspNetUsers }o--o| Images : avatar
    AspNetUsers o|--o{ Products : owns
    Products o|--o{ Images : has
    AspNetUsers o|--o{ Images : uploads
    AspNetUsers ||--o{ Apikeys : owns
    AspNetUsers ||--o{ Notifications : receives
    AspNetUsers ||--o{ Orders : buys
    DeliveryMethods o|--o{ Orders : delivers
    Orders ||--o{ SellerOrders : splits_into
    AspNetUsers ||--o{ SellerOrders : sells
    SellerOrders ||--o{ OrderItems : contains
    Products o|--o{ OrderItems : references
    AspNetUsers ||--o{ ShopFollows : follower
    AspNetUsers ||--o{ ShopFollows : seller
    AspNetUsers ||--o{ AspNetUserRoles : has
    AspNetRoles ||--o{ AspNetUserRoles : grants
```

The optional product owner supports legacy/seed listings. `Images.ProductId` is
nullable because avatars and unattached uploads also use the image table.
Stripe event receipts are independent of the relational links shown above.

| Table / storage | Key fields and SQL types | Relationships / purpose |
| --- | --- | --- |
| `AspNetUsers` | `Id nvarchar(450)` PK; email/username strings; password hash; `IsDeleted bit`; `AvatarImageId int?`; `AddressId int?` | Identity account extended with names, saved address and avatar. Soft deletion retains historical orders. |
| `AspNetRoles`, `AspNetUserRoles` | Role `Id nvarchar(450)` PK; join PK `(UserId, RoleId)` | Many-to-many user roles. Application roles are `Admin` and `User`; any User may sell. |
| Other Identity tables | `AspNetUserClaims` / `AspNetRoleClaims`: `Id int`; `AspNetUserLogins`: provider/key strings; `AspNetUserTokens`: user/provider/name strings | Claims, external logins, and account tokens associated with Identity users/roles. |
| `Addresses` | `Id int` PK; `FullName nvarchar(200)`; address lines, city, state, postal code and country strings | Saved user address. Checkout copies the shipping address into order-owned columns so later profile edits do not rewrite history. |
| `Products` | `Id int` PK; `OwnerId nvarchar(450)?` FK; `Name nvarchar(100)`; `Description nvarchar(500)`; `Price decimal(18,2)`; `QuantityInStock int`; brand/type strings | Seller-owned listing with multiple images. Price and stock have nonnegative constraints. |
| `Images` | `Id int` PK; `ProductId int?` FK; `UploadedByUserId nvarchar(450)?` FK; `StorageKey nvarchar(64)?`; `Size bigint`; `SortOrder int`; URL/content type strings | Metadata for product photos and avatars; bytes live in the upload volume. Non-null storage keys are unique. |
| `Apikeys` | `Id int` PK; `UserId nvarchar(450)` FK; unique `KeyHash` string; `IsActive bit`; `CreatedAt` / `LastUsedAt datetime2` | User-owned hashed API credentials, display prefix/suffix, and usage metadata. Raw keys are returned only at creation. |
| `DeliveryMethods` | `Id int` PK; name/time/description strings; `Price decimal(18,2)` | Optional delivery choice on orders; delivery price cannot be negative. |
| `Orders` | `Id int` PK; `BuyerId nvarchar(450)` FK; `CheckoutId uniqueidentifier`; `OrderDate datetime2`; `Status int`; `Currency nvarchar(3)`; totals `decimal(18,2)`; `PaymentIntentId nvarchar(255)?` | Parent buyer order; owned `ShippingAddress_*` columns; payment/refund attempt markers `datetime2?`. Unique buyer/checkout and non-null PaymentIntent indexes prevent duplicates. |
| `SellerOrders` | `Id int` PK; `OrderId int` FK; `SellerId nvarchar(450)` FK; `Subtotal decimal(18,2)`; `FulfillmentStatus int`; shipped/delivered/refund timestamps `datetime2?` | One seller subdivision per order; unique `(OrderId, SellerId)`. |
| `OrderItems` | `Id int` PK; `SellerOrderId int` FK; `ProductId int?` FK; product-name/image snapshots; `UnitPrice decimal(18,2)`; `Quantity int` | Historical line items survive product deletion through a nullable product reference; quantity must be positive. |
| `StripeProcessedEvents` | `Id nvarchar(255)` PK; `ProcessedAtUtc datetime2` | Durable Stripe event receipts for webhook deduplication. |
| `Notifications` | `Id int` PK; `UserId nvarchar(450)` FK; `Type nvarchar(50)`; `IsRead bit`; `CreatedAt datetime2`; `ReferenceId int?`; reference-name string | Persisted per-user events. Reference ID/name are application context rather than a polymorphic database FK. |
| `ShopFollows` | `Id int` PK; `FollowerId` / `SellerId nvarchar(450)` FKs; `CreatedAt datetime2` | Directed user-to-seller follows; unique `(FollowerId, SellerId)`. |
| Redis (outside SQL) | Hash `cart:hash:user:{userId}` (`item:{productId}`, `deliveryMethodId`, `version`); `cart:version:user:{userId}`; catalog cache keys | Signed-in carts (atomic per-item hash updates) and cached reads. Stored outside SQL Server. |

Deleting an order cascades to its seller orders and items. Buyer/seller references
restrict hard deletion; deleting a product sets historical item references to
null and cascades its image metadata. Monetary values use decimal precision;
application timestamps use UTC. Uploaded files, Data Protection keys, and Redis
require storage/recovery planning beyond SQL records.

## Features List

| Feature | Functionality | Main contributors |
| --- | --- | --- |
| Catalog & discovery | Home page, product list/detail, text search, brand/type filters, sorting, and URL-synced pagination. | mbousset, ijoubair, aazzaoui |
| Seller-owned products | Create/edit/delete own listings, seller profile pages, stock management, and up to 5 photos per product. | ijoubair, mbousset, aazzaoui, imeslaki |
| Accounts & profiles | Registration, login/logout, password management, profile/address updates, avatar upload/removal, and soft-delete protection. | mbousset, yanflous, imeslaki |
| OAuth & 2FA | Google sign-in callback flow and TOTP authenticator setup, QR code, and second-factor login. | mbousset, yanflous; imeslaki (OAuth secrets/proxy) |
| Shop follows & presence | Follow/unfollow sellers, Following/Followers lists, and real-time online indicators on seller pages. | ijoubair, mbousset, aazzaoui |
| Shopping cart | Signed-in Redis Hash cart with atomic item updates, delivery selection, stock checks, and real-time refresh. | mbousset, aazzaoui |
| Checkout & orders | Address, delivery, review, and payment steps; server-calculated totals; transactional stock reservation; multi-seller order split. | mbousset, ijoubair, yanflous, aazzaoui |
| Seller fulfillment | Seller sales dashboard and detail pages, shipping/delivery transitions, and eligible cancellation/refund flows. | mbousset, yanflous, aazzaoui |
| Stripe payments | PaymentIntents, Stripe Elements checkout, Pay Again, signed deduplicated webhooks, refunds, expiry, and background reconciliation. | mbousset, yanflous; imeslaki (secrets/webhook setup) |
| Administration | Admin-only user list, role updates, soft deletion, order list/detail, full refunds, and seeded initial admin. | mbousset, yanflous, aazzaoui; imeslaki (Infisical creds) |
| Real-time updates | SignalR live updates for catalog, stock, prices, profiles, orders, sales, admin tables, carts, and online presence. | mbousset, aazzaoui |
| Notifications | Persistent notification bell/page, unread counter, read/delete actions, and live delivery across account, product, follow, admin, order, payment, and sale events. | ijoubair, aazzaoui |
| Public API | Hashed user API keys (`X-API-Key`), 9 product endpoints (CRUD, import/export, brands, types), rate limiting, and OpenAPI/Swagger docs. | ijoubair, aazzaoui, imeslaki |
| Catalog import & export | Seller ZIP packages with CSV or JSON plus product photos, server validation, and seller UI dialogs. | ijoubair, aazzaoui |
| Design system & i18n | Custom reusable UI components (22 components + 4 directives), light/dark themes, responsive screens, English/French/Arabic translations, and RTL support. | aazzaoui, yanflous |
| About & legal pages | Team/contributions About page, Privacy Policy, and Terms of Service. | aazzaoui, yanflous |
| File storage | Product and avatar image validation, metadata tracking, ownership checks, deletion, and persistent upload volume. | imeslaki, aazzaoui, yanflous |
| Deployment, status & backups | Docker Compose, HTTPS Nginx, Infisical secrets, CI/Discord workflows, `/health` & `/status` page, daily SQL + image backups, and disaster recovery. | imeslaki, aazzaoui |

## Modules

**Point calculation:** Major = **2 pts**, Minor = **1 pt** (14 mandatory points required; up to 5 bonus points = **19 max**).
**Implemented total:** **6 Major (12 pts) + 12 Minor (12 pts) = 24 points** across 18 modules.

| Module | Type / Pts | Choice & implementation | Contributors |
| --- | --- | --- | --- |
| Frontend & backend frameworks | Major / 2 | Angular 22 frontend and ASP.NET Core 10 backend provide structured routing, DI, validation, and state management. | Whole team |
| Real-time features | Major / 2 | SignalR hub and reconnecting Angular client push live catalog, stock, price, order, sale, admin, cart, presence, and notification updates. | mbousset, aazzaoui |
| Public API | Major / 2 | Hashed `X-API-Key` auth, **9 product endpoints** (`GET`/`POST`/`PUT`/`DELETE`, export, import, brands, types), per-IP rate limiting, and OpenAPI/Swagger docs. | ijoubair, aazzaoui, imeslaki |
| Standard user management | Major / 2 | ASP.NET Core Identity accounts, editable profiles, avatars (with default), directed shop follows, and live online presence. | mbousset, yanflous, ijoubair, aazzaoui, imeslaki |
| Advanced permissions | Major / 2 | `Admin`/`User` roles, listing ownership checks, admin user/role/soft-delete and order refund UI, and immediate session invalidation on role change. | mbousset, yanflous, aazzaoui |
| Module of choice: Stripe payment & order lifecycle | Major / 2 | Multi-seller checkout splitting, transactional stock reservation, idempotent PaymentIntents, signed webhooks, refunds, and background reconciliation. *(Details below.)* | mbousset, yanflous, ijoubair, aazzaoui, imeslaki |
| ORM | Minor / 1 | EF Core with SQL Server, versioned migrations, entity configurations, repositories, and query specifications. | mbousset, ijoubair, imeslaki |
| Advanced search | Minor / 1 | Full-text search, brand/type filters, sorting, and URL-synced pagination across API specifications and Angular UI. | mbousset, ijoubair, aazzaoui |
| File upload & management | Minor / 1 | Product photo (up to 5) and avatar uploads with client/server validation, previews, ownership checks, deletion, and persistent storage. | imeslaki, aazzaoui, yanflous |
| Custom design system | Minor / 1 | **22 reusable components + 4 UI directives**, Tailwind 4 design tokens, light/dark themes, and local SVG icons (no Angular Material). | aazzaoui, yanflous |
| Notification system | Minor / 1 | Persistent per-user notifications, bell & center UI, unread badge, and real-time SignalR delivery across all 21 account, catalog, follow, admin, order, payment, and sale events. | ijoubair, aazzaoui |
| OAuth 2.0 | Minor / 1 | Google OAuth sign-in integrated with local Identity accounts via backend callback and Infisical-managed secrets. | mbousset, yanflous, imeslaki |
| Two-factor authentication (2FA) | Minor / 1 | Identity TOTP authenticator setup with QR code generation and second-factor login verification. | mbousset, yanflous |
| Three languages (i18n) | Minor / 1 | Transloco localization with complete English, French, and Arabic dictionaries and a live language switcher. | yanflous, aazzaoui |
| RTL support | Minor / 1 | Automatic `ltr`/`rtl` direction switching and logical CSS layout mirroring for the Arabic interface. | aazzaoui, yanflous |
| Additional browser support | Minor / 1 | Tested and verified across **Firefox** and **Brave** alongside Google Chrome, with standard CSS/Web APIs for consistent UI/UX. | aazzaoui, imeslaki |
| Data import & export | Minor / 1 | Bulk seller catalog ZIP export/import in CSV and JSON with product photos and server validation. | ijoubair, aazzaoui |
| Health checks, status page, backups & DR | Minor / 1 | `/health` and `/health/status` endpoints, public `/status` page, daily SQL + image volume backups, restore, and disaster recovery scripts. | imeslaki, aazzaoui |

### Module of choice — Stripe payment and order lifecycle (Major, 2 points)

#### Why we chose it

One buyer checkout can include items from several sellers. The app must charge the buyer once, split fulfillment per seller, keep stock accurate, and handle refunds safely.

#### Technical challenges

- **Server-side pricing & atomic stock:** Checkout calculates totals from SQL Server, splits one order into per-seller orders, and reserves stock in one transaction.
- **Safe retries across two systems:** PaymentIntents and refunds use durable idempotency keys and attempt timestamps to prevent duplicate charges or double restocks.
- **Reliable webhook handling:** Signed raw-body verification and event deduplication ensure delayed or repeated Stripe webhooks never corrupt order states.
- **Automatic recovery:** A background worker reconciles missed webhooks every 15 minutes and expires abandoned unpaid orders after 1 hour.

#### Value & Major scope

- Connects Stripe Elements checkout, Pay Again retries, seller partial refunds, and admin full refunds directly to live inventory.
- Spans Angular UI, authenticated API, Stripe gateway, SQL constraints, transactional stock, signed webhooks, and background recovery.
- See [Stripe setup & test checklist](docs/services/STRIPE_TEST_SETUP.md) for architecture and verification steps.

## Individual Contributions

### **ijoubair** — Imane Joubair (A)

- Order, follow, API-key, and notification data models and EF Core migrations
- Transactional order persistence (unit of work & order repository)
- Product ownership checks and Redis catalog caching
- Shop follow endpoints
- API key management and initial read-only public API
- Bulk catalog import and export (CSV/JSON ZIP)
- Notification endpoints and account, admin, API-key, and product event triggers
- **Challenge & fix:** Keeping one relational schema clean across products, orders, images, follows, and notifications without breaking existing data. Solved with explicit EF Core mappings, nullable foreign keys (`SetNull` on deleted products), and incremental migrations.

### **mbousset** — Mohamed Boussetta (B)

- Initial backend setup, core product/user/cart models, database context, and repository/specification pattern
- ASP.NET Core Identity, Google OAuth backend, and two-factor authentication backend
- Admin account seeding and admin user/role/soft-delete/order APIs
- Multi-seller order processing and seller fulfillment lifecycle
- Stripe payments, refunds, idempotent retries, signed webhooks, and background reconciliation
- Real-time SignalR hub, broadcasts, and multi-tab online presence tracking
- Batch cart product queries and paginated follows endpoints
- **Challenge & fix:** SQL Server and Stripe cannot share one database transaction, so retries or delayed webhooks risk double charges or wrong stock. Solved with durable checkout/retry idempotency keys, serializable webhook receipt deduplication, and a background reconciliation worker.
- *Full PR & architecture breakdown:* [Role B engineering guide](docs/SouqCraft_mbousset_README.md).

### **aazzaoui** — Alae Azzaoui (C)

- Angular architecture, routing, state management, and reusable UI design system (17 components and 2 directives)
- Marketplace screens (home, shop, product detail, product form, seller profile, following)
- Utility pages (notifications bell & center, `/status`, About)
- Real-time SignalR client, responsive layout, and RTL layout mirroring
- Redis Hash shopping cart (backend and frontend) and checkout validation/error fixes
- Order, payment, and sale notification triggers for buyers, sellers, and admins
- Public API write/import/export endpoints and cross-stack input length limits
- **Challenge & fix:** Concurrent tabs and rapid cart edits caused race conditions and stale UI after SignalR reconnects. Solved by moving signed-in carts to atomic Redis Hash operations with monotonic version tracking and automatic SignalR reconnect refreshes.

### **yanflous** — Youness Anflous (D)

- Authentication flows, Google sign-in callback, and two-factor authentication setup/login UI
- User profile, avatar upload/removal, and account settings
- Buyer orders, Pay Again, seller sales, and admin users/orders screens
- Stripe Elements payment step and delivery method selection
- Reusable UI pieces (5 components: toast, confirmation dialog, avatar, alert, status chip; 2 directives: input, separator)
- English, French, and Arabic translations, language switcher, and automatic LTR/RTL direction switching
- Privacy Policy and Terms of Service pages
- **Challenge & fix:** Keeping forms, guards, and error feedback consistent across guest/user/admin states and three languages (including Arabic RTL). Solved with shared dialogs/alerts/inputs, route guards, and full 3-language Transloco dictionaries.

### **imeslaki** — Ilyas Meslakiam (E)

- Docker Compose orchestration, HTTPS Nginx reverse proxy, Data Protection key encryption, and GitHub Actions CI (builds & Discord PR alerts)
- Infisical secret management (DB, admin, TLS, Data Protection, Google OAuth, Stripe)
- Product and avatar image upload services and persistent file storage
- API rate limiting and OpenAPI/Swagger documentation
- Health checks, daily SQL and image volume backups, restore, and disaster recovery scripts
- Project, service, and operations documentation
- **Challenge & fix:** Coordinating startup dependencies, secrets, and persistent backups across multiple containers without committing credentials. Solved with Docker health gates, one-shot Infisical secret-fetch jobs mounted read-only, cron SQL + upload backups, and portable disaster archives.
- *Full DevOps evidence & runbook:* [Role E guide](docs/ROLE_E_PRESENTATION.md).

## Operations and Recovery

### Make commands

| Command | Purpose |
| --- | --- |
| `make` / `make up` | Create missing `.env`, fetch secrets, and build/start the stack. |
| `make env` | Copy `.env.development.example` to `.env` if missing. |
| `make dev` / `make prod` | Copy the development or production template to `.env` and start the stack. |
| `make secrets` / `make infisical-login` | Authenticate with Infisical and fetch local runtime secrets into `secrets/`. |
| `make backup` / `make backup-logs` | Run a SQL + uploaded-images backup immediately, or follow backup container logs. |
| `make restore` | Verify and restore the newest SQL backup (stops/restarts API and clears product cache). |
| `make disaster-backup` / `make disaster-restore` | Create or restore a portable disaster archive (SQL backup, `.env`, `secrets/`, commit hash). |
| `make ps` / `make down` | Inspect running containers, or stop them while keeping data volumes. |
| `make fclean` / `make re` | Remove containers, local images, and app data volumes (preserves `mssql-backups` and Infisical login). |
| `make prune` | Destructive cleanup across the entire Docker daemon, including external volumes and `.env`. |

### Detailed guides

- **Secrets & Data Protection:** [Remote secrets setup](#2-remote-secrets-infisical) and [Data Protection setup](docs/data-protection-setup.md)
- **Stripe sandbox & local webhooks:** [Stripe test setup](docs/services/STRIPE_TEST_SETUP.md)
- **Daily cron backups, restore & disaster recovery:** [Database backups & recovery](docs/DEVOPS_DATABASE_BACKUPS.md) (`BACKUP_SCHEDULE` defaults to `0 4 * * *`, 7-day retention, stored in external volume `mssql-backups`)
- **All helper scripts:** [scripts/README.md](scripts/README.md)

## Repository Layout

```text
ft_transcendence/
├── backend/
│   ├── API/                 # Controllers, Identity, DTOs, hubs, application wiring
│   ├── Core/                # Domain entities, interfaces, specifications, options
│   ├── Infrastructure/      # EF context/migrations, repositories, Stripe/Redis/storage
│   └── Ecommerce.slnx
├── client/                  # Angular app, shared UI, translations, asset build
├── nginx/                   # HTTPS gateway, routing, static files, proxy policies
├── sqlServer/               # SQL Server/backup images and entrypoint
├── scripts/                 # Secret provisioning, startup, backup/restore tooling
├── docs/                    # Planning, specifications, service guides, test checklists
├── presentations/           # Presentation sources and exported artifacts
├── .github/workflows/       # Application/deployment build checks, PR notifications
├── .env.development.example
├── .env.production.example
├── docker-compose.yml
├── Makefile
├── LICENSE
└── README.md
```

Database migrations run automatically via the `ef-update` container on startup; see [EF service workflow](docs/services/EF_UPDATE_SERVICE.md) for creating new migrations.

## Known Limitations

- **External services required:** Full demos require your own Infisical project, Google OAuth credentials, and Stripe sandbox keys (`STRIPE_ENABLED=false` disables payments).
- **Stripe sandbox only:** Seller order splitting is handled internally; Stripe Connect onboarding and automatic seller payouts are out of scope.
- **2FA recovery codes:** TOTP authenticator setup and login verification are implemented without a recovery-code UI.
- **Import/export formats:** Seller catalog packages support CSV and JSON ZIP archives (XML is not implemented).
- **Disaster archive scope:** The portable disaster archive includes the SQL backup, `.env`, `secrets/`, and commit hash; Redis starts empty on a new host and Infisical login must be re-authenticated.

## Resources

### Documentation & references

- [Angular documentation](https://angular.dev/overview) — components, routing, signals, and forms.
- [ASP.NET Core documentation](https://learn.microsoft.com/en-us/aspnet/core/overview?view=aspnetcore-10.0) — controllers, middleware, Identity, and configuration.
- [Entity Framework Core](https://learn.microsoft.com/en-us/ef/core/) — relational mappings, queries, and migrations.
- [ASP.NET Core SignalR](https://learn.microsoft.com/en-us/aspnet/core/signalr/introduction?view=aspnetcore-10.0) — real-time WebSocket hubs and client reconnection.
- [Docker Compose documentation](https://docs.docker.com/compose/) — multi-container orchestration, volumes, and health dependencies.
- [Stripe webhooks](https://docs.stripe.com/webhooks) & [idempotent requests](https://docs.stripe.com/api/idempotent_requests) — signature verification and safe payment retries.
- **Course foundation:** Built initially from the Udemy course *Learn to build an e-commerce app with .Net Core and Angular* (Neil Cummings) — study breakdown in [docs/COURSE.md](docs/COURSE.md) — then extended into a multi-seller marketplace ([project plan](docs/TRANSCENDENCE.md)).

### Project guides

- [Team plan](docs/TEAM_PLAN.md), [module checklist](docs/Modules.md), and [feature testing](docs/FEATURE_TESTING.md)
- [Service guides](docs/services/), [script guide](scripts/README.md), and [Data Protection setup](docs/data-protection-setup.md)
- [Stripe sandbox setup](docs/services/STRIPE_TEST_SETUP.md) and [image uploads](docs/image-uploads.md)
- [Health reporting](docs/health-checks-and-status.md) and [database backups & recovery](docs/DEVOPS_DATABASE_BACKUPS.md)
- [Backend validation audit](docs/BACKEND_VALIDATION_AUDIT.md) and [payment validation audit](docs/PAYMENTS_VALIDATION_AUDIT.md)

### AI usage

AI assistants (including OpenAI Codex and Claude/Gemini coding assistants) were used during the project for:
- **Learning & architecture:** explaining ASP.NET Core, EF Core, Angular signals, SignalR, Redis, and Stripe patterns.
- **Development support:** drafting boilerplate, debugging edge cases, reviewing diffs, and maintaining English/French/Arabic translation parity (`client/public/i18n/`).
- **Documentation:** drafting and auditing `README.md`, architecture diagrams, and operational guides in `docs/`.

All code, migrations, configuration, and documentation merged to `main` were reviewed, tested, and understood by the team members responsible for each part.

## License

The repository includes an [MIT License](LICENSE). Preserve the license and
copyright notice when reusing the code.
