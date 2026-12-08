import { Component, effect, inject, input, OnInit, output, signal } from "@angular/core";
import { Icon } from "../../../../shared/components/icon/icon";
import { Button } from "../../../../shared/components/button/button";
import { Separator } from "../../../../shared/directives/separator";
import { TranslocoPipe, TranslocoService } from "@jsverse/transloco";
import { OrderService } from "../../../../core/services/order.service";
import { AccountService } from "../../../../core/services/account.service";
import { StripeElements } from "@stripe/stripe-js";
import { StripeService } from "../../../../core/services/stripe.service";
import { Address } from "../../../../shared/models/user";
import { ThemeToggleService } from "../../../../core/services/theme-toggle.service";
import { CartService } from "../../../../core/services/cart.service";
import { Router } from "@angular/router";
import { ToastService, toastTypes } from "../../../../core/services/toast.service";
import { getApiErrorMessage } from "../../../../shared/utils/api-error-message";

@Component({
  imports: [Icon, Button, Separator, TranslocoPipe],
  selector: "app-payment-step",
  styleUrl: "../style.css",
  templateUrl: "./payment-step.html",
})
export class PaymentStep implements OnInit {
  orderServ = inject(OrderService);
  accountServ = inject(AccountService);
  stripeServ = inject(StripeService);
  themeServ = inject(ThemeToggleService);

  next = output<number>();
  back = output<number>();
  failed = output<void>();
  orderError = output<string>();
  orderTotal = output<number>();
  total = input<number>(0);
  checkoutId = input<string>("");
  address = input<Address | null>(null);
  elements?: StripeElements;
  paymentReady = signal(false);
  stripeUnavailable = signal(false);
  paying = signal<boolean>(false);
  cartServ = inject(CartService);
  router = inject(Router);
  toastServ = inject(ToastService);
  translocoServ = inject(TranslocoService);

  constructor() {
    /*
      if total change -> updating it into stripe elements too
      ex: delivery method changes <---> total change too
      (* 100) → Stripe counts in the smallest unit (cents), 12.00 → 1200
    */
    effect(() => {
      const amount = Math.round(this.total() * 100);
      if (amount > 0) this.elements?.update({ amount });
    });

    // the Stripe form follows the light/dark theme
    effect(() => {
      const theme = this.themeServ.themeToggle() ? "night" : "stripe";
      this.elements?.update({ appearance: { theme } });
    });
  }

  /*
    Executed right a way payment step is created.
    waiting stripe loading it's elements group then config elements
    - mode: show payment form now
    - currency: type of currency stripe charging will based on
    - appearance: theme
    after configuring stripe element we create the final elements will
    be showed up to the user on the payment checkout.

    .mount("#payment-element"): is a stripe method that mount
      stripe form object chape into HTML, by finding the element called
      payment-element -> <div id="payment-element"></div>
  */
  async ngOnInit() {
    const stripe = await this.stripeServ.stripe;
    if (!stripe) {
      this.stripeUnavailable.set(true);
      return;
    }

    this.elements = stripe.elements({
      mode: "payment", amount: Math.round(this.total() * 100) || 100,
      currency: "usd", appearance: { theme: this.themeServ.theme ? "night" : "stripe" }
    });
    this.elements.create("payment", { wallets: { applePay: "never", googlePay: "never" } }).mount("#payment-element");
    this.paymentReady.set(true);
  }

  async pay() {
    if (this.paying()) {
      return;
    }

    this.paying.set(true);

    const stripe = await this.stripeServ.stripe;
    const elements = this.elements;
    if (!stripe || !elements) {
      this.paying.set(false);
      return;
    }

    const result = await elements.submit();

    if (result?.error) {
      this.paying.set(false);
      this.failed.emit();
      return;
    }

    /*
      - elements: stripe elements used to charge client
      - clientSecret: created by Stripe in startPayment; the browser sends it
        with the card in confirmPayment so Stripe knows which payment to charge.
      - action after payment
      NOTE: return_url -> reload the page with a new page like clicking on a link
    */
    this.orderServ.createOrder(this.checkoutId(), this.address()!).subscribe({
      next: (order) => {
        this.orderTotal.emit(order.total);
        this.cartServ.refreshCart();
        this.orderServ.startPayment(order.id).subscribe({
          next: async (res) => {
            const payment = await stripe.confirmPayment({
              elements,
              clientSecret: res.clientSecret,
              confirmParams: {
                return_url:
                  window.location.origin +
                  "/checkout/success?orderId=" +
                  order.id,
              },
            });
            if (payment.error) {
              this.paying.set(false);
              this.toastServ.exposeToastEvent(
                this.translocoServ.translate("checkout.payAgain.declined"),
                toastTypes.Error,
              );
              this.router.navigate(["/checkout/pay-again", order.id]);
            }
          },
          error: (error) => {
            this.handleOrderError(error);
          },
        });
      },
      error: (error) => {
        this.handleOrderError(error);
      },
    });
  }

  private handleOrderError(error: unknown) {
    const fallback = this.translocoServ.translate("checkout.review.orderFailed");
    const message = getApiErrorMessage(error, fallback);
    this.orderError.emit(message);
    this.paying.set(false);
  }
}
