# Database Schema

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

Deleting an order cascades to its seller orders and items. Buyer/seller references
restrict hard deletion; deleting a product sets historical item references to
null and cascades its image metadata. Monetary values use decimal precision;
application timestamps use UTC.
