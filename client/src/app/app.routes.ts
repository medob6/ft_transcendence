import { Routes } from "@angular/router";
import { guestGuard } from "./core/guards/guest-guard";
import { authGuard } from "./core/guards/auth-guard";
import { adminGuard } from "./core/guards/admin-guard";
import { rateLimitGuard } from "./core/guards/rate-limit-guard";

export const routes: Routes = [
  {
    path: "",
    canActivateChild: [rateLimitGuard],
    children: [
      {
        path: "",
        loadComponent: () => import("./features/home/home").then((m) => m.Home),
      },
      {
        path: "shop",
        loadComponent: () => import("./features/shop/shop").then((m) => m.Shop),
      },
      {
        path: "about",
        loadComponent: () => import("./features/about/about").then((m) => m.About),
      },
      {
        path: "status",
        loadComponent: () => import("./features/status/status").then((m) => m.Status),
      },
      {
        path: "shop/:id",
        loadComponent: () =>
          import("./features/shop/product-details/product-details").then(
            (m) => m.ProductDetails,
          ),
      },
      {
        path: "products/new",
        loadComponent: () =>
          import("./features/product-form/product-form").then((m) => m.ProductForm),
        canActivate: [authGuard],
      },
      {
        path: "products/:id/edit",
        loadComponent: () =>
          import("./features/product-form/product-form").then((m) => m.ProductForm),
        canActivate: [authGuard],
      },
      {
        path: "sellers/:id",
        loadComponent: () =>
          import("./features/seller-profile/seller-profile").then((m) => m.SellerProfile),
        canActivate: [authGuard],
      },
      {
        path: "cart",
        loadComponent: () => import("./features/cart/cart").then((m) => m.Cart),
        canActivate: [authGuard],
      },
      {
        path: "checkout",
        loadComponent: () =>
          import("./features/checkout/checkout").then((m) => m.Checkout),
        canActivate: [authGuard],
      },
      {
        path: "notifications",
        loadComponent: () =>
          import("./features/notifications/notifications").then((m) => m.Notifications),
        canActivate: [authGuard],
      },
      {
        path: "following",
        loadComponent: () =>
          import("./features/following/following").then((m) => m.Following),
        canActivate: [authGuard],
      },
      {
        path: "account/login",
        loadComponent: () =>
          import("./features/account/login/login").then((m) => m.LoginComponent),
        canActivate: [guestGuard],
      },
      {
        path: "account/register",
        loadComponent: () =>
          import("./features/account/register/register").then(
            (m) => m.RegisterComponent,
          ),
        canActivate: [guestGuard],
      },
      {
        path: "account/auth-callback",
        loadComponent: () =>
          import("./features/account/auth-callback/auth-callback").then(
            (m) => m.AuthCallback,
          ),
      },
      {
        path: "privacy-policy",
        loadComponent: () =>
          import("./features/legal/privacy/privacy").then((m) => m.Privacy),
      },
      {
        path: "terms-of-service",
        loadComponent: () =>
          import("./features/legal/terms/terms").then((m) => m.Terms),
      },
      {
        path: "account/settings",
        loadComponent: () =>
          import("./features/settings/settings").then((m) => m.Settings),
        canActivate: [authGuard],
        children: [
          { path: "", redirectTo: "profile", pathMatch: "full" },
          {
            path: "profile",
            loadComponent: () =>
              import("./features/settings/profile/profile").then((m) => m.Profile),
          },
          {
            path: "preferences",
            loadComponent: () =>
              import("./features/settings/preferences/preferences").then(
                (m) => m.Preferences,
              ),
          },
          {
            path: "security",
            loadComponent: () =>
              import("./features/settings/security/security").then(
                (m) => m.Security,
              ),
          },
          {
            path: "api-keys",
            loadComponent: () =>
              import("./features/settings/api-keys/api-keys").then(
                (m) => m.ApiKeys,
              ),
          },
        ],
      },
      {
        path: "account/my-orders",
        loadComponent: () =>
          import("./features/orders/my-orders/my-orders").then((m) => m.MyOrders),
        canActivate: [authGuard],
      },
      {
        path: "account/order-details/:id",
        loadComponent: () =>
          import("./features/orders/order-details/order-details").then(
            (m) => m.OrderDetails,
          ),
        canActivate: [authGuard],
      },
      {
        path: "account/sales",
        loadComponent: () =>
          import("./features/orders/sales/sales").then((m) => m.Sales),
        canActivate: [authGuard],
      },
      {
        path: "account/sale-details/:id",
        loadComponent: () =>
          import("./features/orders/sale-details/sale-details").then(
            (m) => m.SaleDetails,
          ),
        canActivate: [authGuard],
      },
      {
        path: "checkout/success",
        loadComponent: () =>
          import("./features/checkout/checkout-success/checkout-success").then(
            (m) => m.CheckoutSuccess,
          ),
        canActivate: [authGuard],
      },
      {
        path: "checkout/pay-again/:id",
        loadComponent: () =>
          import("./features/checkout/pay-again/pay-again").then((m) => m.PayAgain),
        canActivate: [authGuard],
      },
      {
        path: "admin",
        loadComponent: () =>
          import("./features/admin/admin/admin").then((m) => m.Admin),
        canActivate: [adminGuard],
        children: [
          { path: "", redirectTo: "users", pathMatch: "full" },
          {
            path: "users",
            loadComponent: () =>
              import("./features/admin/admin-users/admin-users").then((m) => m.AdminUsers),
          },
          {
            path: "orders",
            loadComponent: () =>
              import("./features/admin/admin-orders/admin-orders").then((m) => m.AdminOrders),
          },
        ],
      },
    ],
  },
  {
    path: "not-found",
    loadComponent: () =>
      import("./features/errors/not-found/not-found").then((m) => m.NotFound),
  },
  {
    path: "server-error",
    loadComponent: () =>
      import("./features/errors/server-error/server-error").then(
        (m) => m.ServerError,
      ),
  },
  {
    path: "too-many-requests",
    loadComponent: () =>
      import("./features/errors/too-many-requests/too-many-requests").then(
        (m) => m.TooManyRequests,
      ),
  },
  { path: "**", redirectTo: "not-found", pathMatch: "full" },
];
