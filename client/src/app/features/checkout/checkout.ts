import { Component, computed, effect, inject, signal } from "@angular/core";
import { AddressStep } from "./steps/address-step/address-step";
import { PaymentStep } from "./steps/payment-step/payment-step";
import { ReviewStep } from "./steps/review-step/review-step";
import { Icon } from "../../shared/components/icon/icon";
import { TranslocoPipe } from "@jsverse/transloco";
import { CurrencyPipe } from "@angular/common";
import { CartService } from "../../core/services/cart.service";
import { AccountService } from "../../core/services/account.service";
import { StripeService } from "../../core/services/stripe.service";
import { Address } from "../../shared/models/user";
import { DeliveryMethod } from "../../shared/models/order";
import { DeliveryStep } from "./steps/delivery-step/delivery-step";
import { Router } from "@angular/router";
import { Alert } from "../../shared/components/alert/alert";

@Component({
  imports: [
    AddressStep,
    PaymentStep,
    ReviewStep,
    TranslocoPipe,
    CurrencyPipe,
    Icon,
    DeliveryStep,
    Alert,
  ],
  selector: "app-checkout",
  styleUrl: "./checkout.css",
  templateUrl: "./checkout.html",
})
export class Checkout {
  checkoutSteps = signal<number>(1);
  cartServ = inject(CartService);
  accountServ = inject(AccountService);
  stripeServ = inject(StripeService);
  clientDeliveryMethod = signal<DeliveryMethod | null>(null);
  steps = ["address", "delivery", "payment", "review"];
  checkoutId = crypto.randomUUID();
  /*
    saving shipping address during checkout
    with or without (save check-box)
  */
  shippingAddress = signal<Address | null>(null);
  orderError = signal<string | null>(null);
  orderTotal = signal<number | null>(null);
  private router = inject(Router);
  private checkedCart = false;

  constructor() {
    effect(() => {
      this.checkoutSteps();
      this.orderError.set(null);
      window.scrollTo({ top: 0, behavior: "smooth" });
    });

    effect(() => {
      const cart = this.cartServ.cart();
      if (this.checkedCart || cart === null) return;
      this.checkedCart = true;
      if (cart.items.length === 0) {
        this.router.navigate(["/cart"], { replaceUrl: true });
      }
    });
  }

  count = this.cartServ.count;
  subtotal = computed(() =>
    (this.cartServ.cart()?.items ?? []).reduce(
      (sum, item) => sum + item.price * item.quantity,
      0,
    ),
  );

  total = computed(
    () =>
      this.orderTotal() ??
      this.subtotal() + (this.clientDeliveryMethod()?.price ?? 0),
  );

  submitOrder(payment: PaymentStep) {
    this.orderError.set(null);
    payment.pay();
  }
}
