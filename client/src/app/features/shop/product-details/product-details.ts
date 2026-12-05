import { Component, computed, DestroyRef, inject, linkedSignal, signal } from "@angular/core";
import { ActivatedRoute, Router, RouterLink } from "@angular/router";
import { HttpErrorResponse } from "@angular/common/http";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { CurrencyPipe } from "@angular/common";
import { TranslocoPipe, TranslocoService } from "@jsverse/transloco";
import { finalize, Subscription } from "rxjs";
import { ShopService } from "../../../core/services/shop.service";
import { Product } from "../../../shared/models/product";
import { Seller } from "../../../shared/models/seller";
import { Icon } from "../../../shared/components/icon/icon";
import { Button } from "../../../shared/components/button/button";
import { QtyStepper } from "../../../shared/components/qty-stepper/qty-stepper";
import { CartService } from "../../../core/services/cart.service";
import { ToastService, toastTypes } from "../../../core/services/toast.service";
import { ErrorPage } from "../../../shared/components/error-page/error-page";
import { Avatar } from "../../../shared/components/avatar/avatar";
import { AccountService } from "../../../core/services/account.service";
import { SignalrService } from "../../../core/services/signalr.service";

// 5 or fewer: "Only 3 left"
const LOW_STOCK = 5;

// The API takes 1 to 99 of one product
const MAX_QUANTITY = 99;

type StockLevel = "in" | "low" | "out";

@Component({
  selector: "app-product-details",
  imports: [RouterLink, CurrencyPipe, TranslocoPipe, Icon, Button, QtyStepper, ErrorPage, Avatar],
  templateUrl: "./product-details.html",
  styleUrl: "./product-details.css",
})
export class ProductDetails {
  private shopService = inject(ShopService);
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private cartService = inject(CartService);
  private toastService = inject(ToastService);
  private transloco = inject(TranslocoService);
  private accountService = inject(AccountService);
  private signalrService = inject(SignalrService);

  // null while it loads, and when it failed
  product = signal<Product | null>(null);
  state = signal<"loading" | "ready" | "notFound" | "error">("loading");

  // "in", "low" or "out": the class, the icon and the words of the stock line
  stock = computed<StockLevel>(() => {
    const quantity = this.product()?.quantityInStock ?? 0;
    if (quantity === 0) return "out";
    return quantity <= LOW_STOCK ? "low" : "in";
  });

  // The product's photos, in order: the first is the main photo
  photos = computed(() => {
    const product = this.product();
    return product ? product.images : [];
  });

  // The place in photos() of the photo in the big frame
  shown = signal(0);

  stockIcons: Record<StockLevel, string> = { in: "check_circle", low: "warning", out: "cancel" };

  // Never more than the stock, and 99 at most
  maxQuantity = computed(() => Math.min(this.product()?.quantityInStock ?? 0, MAX_QUANTITY));

  // How many of this product the cart has (0: none)
  inCart = computed(() => {
    const product = this.product();
    return product ? this.cartService.quantityOf(product.id) : 0;
  });

  // true when you sell this product: Edit product in place of Add to cart
  isMine = computed(() => {
    const product = this.product();
    const user = this.accountService.currentUser();
    return !!product && !!user && product.ownerId === user.id;
  });

  // The number in the stepper: the number in the cart (1 if none), never over the max.
  // It starts again each time the product or the cart changes
  quantity = linkedSignal(() => Math.min(Math.max(this.inCart(), 1), this.maxQuantity()));

  // true while the cart is saved: the button waits
  saving = signal(false);

  // The seller of the product. null while it loads, and when it did not load
  seller = signal<Seller | null>(null);

  private id = 0;
  private request?: Subscription;
  private sellerRequest?: Subscription;

  constructor() {
    // The id in the address. A new id (Back, a link to another product) loads again
    this.route.paramMap.pipe(takeUntilDestroyed()).subscribe((params) => {
      this.id = Number(params.get("id"));
      this.load();
    });

    // Someone changed this product (price, stock, photos): load it again
    this.signalrService.productUpdated
      .pipe(takeUntilDestroyed())
      .subscribe((event) => {
        if (event.id === this.id) {
          this.load();
        }
      });

    // Someone deleted this product: the "not found" box
    this.signalrService.productDeleted
      .pipe(takeUntilDestroyed())
      .subscribe((event) => {
        if (event.id === this.id) {
          this.state.set("notFound");
        }
      });

    // Back after a lost connection: the product may be old
    this.signalrService.reconnected
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.load());

    // Leaving the page stops the requests that are still running
    inject(DestroyRef).onDestroy(() => {
      this.request?.unsubscribe();
      this.sellerRequest?.unsubscribe();
    });
  }

  // Also the "Try again" button
  load() {
    this.request?.unsubscribe();
    this.sellerRequest?.unsubscribe();
    this.product.set(null);
    this.seller.set(null);
    this.shown.set(0);

    // /shop/abc, /shop/0, /shop/1.5: no such product, no request
    if (!Number.isInteger(this.id) || this.id < 1) {
      this.state.set("notFound");
      return;
    }

    this.state.set("loading");
    this.request = this.shopService.getProduct(this.id).subscribe({
      next: (product) => {
        this.product.set(product);
        this.state.set("ready");
        this.loadSeller(product.ownerId);
      },
      // The page shows the error, not the console
      error: (error: HttpErrorResponse) => {
        this.state.set(error.status === 404 ? "notFound" : "error");
      },
    });
  }

  // The seller box. A product with no owner has no box
  private loadSeller(ownerId: string | null) {
    if (!ownerId) {
      return;
    }

    this.sellerRequest = this.shopService
      .getSeller(ownerId)
      .subscribe({
        next: (seller) => this.seller.set(seller),
        // The box stays hidden
        error: () => this.seller.set(null),
      });
  }

  addToCart(product: Product) {
    if (!this.accountService.currentUser()) {
      this.router.navigate(["/account/login"], {
        queryParams: { returnUrl: this.router.url },
      });
      return;
    }
    const wasInCart = this.inCart() > 0;
    this.saving.set(true);
    const request = wasInCart
      ? this.cartService.setQuantity(product.id, this.quantity())
      : this.cartService.add(product.id, this.quantity());
    request.pipe(
      finalize(() => this.saving.set(false)),
    ).subscribe({
      next: () => {
        this.toast(
          wasInCart ? "product.cartUpdated" : "product.added",
          toastTypes.Success,
        );
      },
    });
  }

  private toast(key: string, type: toastTypes) {
    this.toastService.exposeToastEvent(this.transloco.translate(key), type);
  }
}
