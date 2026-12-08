import { Component, computed, DestroyRef, inject, signal } from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { Subscription } from "rxjs";
import { Icon } from "../../../shared/components/icon/icon";
import { TranslocoPipe, TranslocoService } from "@jsverse/transloco";
import { CurrencyPipe, DatePipe } from "@angular/common";
import { ActivatedRoute, RouterLink } from "@angular/router";
import { Button } from "../../../shared/components/button/button";
import { Separator } from "../../../shared/directives/separator";
import { StatusChip } from "../../../shared/components/status-chip/status-chip";
import { SaleService } from "../../../core/services/sale.service";
import { DeliveryMethod, Sale } from "../../../shared/models/order";
import { DeliveryService } from "../../../core/services/delivery.service";
import { ToastService, toastTypes } from "../../../core/services/toast.service";
import { DialogRequest, DialogType } from "../../../shared/models/confirmation-dialog.model";
import { ConfirmationDialogService } from "../../../core/services/confirmation-dialog.service";
import { SignalrService } from "../../../core/services/signalr.service";

@Component({
  imports: [
    Icon,
    TranslocoPipe,
    CurrencyPipe,
    DatePipe,
    RouterLink,
    Button,
    Separator,
    StatusChip
  ],
  selector: "app-sale-details",
  styleUrls: ["../style.css", "./sale-details.css"],
  templateUrl: "./sale-details.html",
})
export class SaleDetails {
  saleServ = inject(SaleService);
  sale = signal<Sale | null>(null);
  toastServ = inject(ToastService);
  translocoServ = inject(TranslocoService);
  route = inject(ActivatedRoute);
  confirmationDialogServ = inject(ConfirmationDialogService);
  deliveryServ = inject(DeliveryService);
  deliveryMethods = signal<DeliveryMethod[]>([]);
  private signalrService = inject(SignalrService);
  private destroyRef = inject(DestroyRef);
  private saleRequest?: Subscription;

  // The sale only gives the method's name (UPS2), so find the full method by name
  deliveryMethod = computed(() => {
    return this.deliveryMethods().find((method) => {
      return method.shortName === this.sale()?.deliveryMethodName;
    });
  });

  ngOnInit() {
    this.deliveryServ.getDeliveryMethods().subscribe({
      next: (res) => {
        this.deliveryMethods.set(res);
      },
    });

    const id = Number(this.route.snapshot.paramMap.get("id"));
    this.loadSale(id);

    this.destroyRef.onDestroy(() => {
      this.saleRequest?.unsubscribe();
    });

    this.signalrService.saleUpdated
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((event) => {
        if (event.id === id) {
          this.loadSale(id);
        }
      });

    this.signalrService.reconnected
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.loadSale(id);
      });
  }

  private loadSale(id: number) {
    this.saleRequest?.unsubscribe();
    this.saleRequest = this.saleServ.getSale(id).subscribe({
      next: (res) => {
        this.sale.set(res);
      },
      error: () => {
        this.toastServ.exposeToastEvent(
          this.translocoServ.translate("sales.details.loadFailed"),
          toastTypes.Error
        );
      },
    });
  }

  onShip(id: number) {
    const dialogReq: DialogRequest = {
      title: this.translocoServ.translate("sales.details.shipConfirm.title"),
      message: this.translocoServ.translate("sales.details.shipConfirm.message"),
      iconName: "local_shipping",
      confirmButtonLabel: this.translocoServ.translate("sales.details.shipConfirm.confirm"),
      cancelButtonLabel: this.translocoServ.translate("sales.details.shipConfirm.cancel"),
      type: DialogType.normal
    }
    this.confirmationDialogServ.open(dialogReq, (answer) => {
      if (answer) {
        this.saleServ.ship(id).subscribe({
          next: (res) => {
            this.sale.set(res);
            this.toastServ.exposeToastEvent(
              this.translocoServ.translate("sales.details.shippedToast"),
              toastTypes.Success
            )
          },
          error: () => {
            this.toastServ.exposeToastEvent(
              this.translocoServ.translate("sales.details.actionFailed"),
              toastTypes.Error
            )
          }
        })
      }
    });
  }

  onDeliver(id: number) {
    const dialogReq: DialogRequest = {
      title: this.translocoServ.translate("sales.details.deliverConfirm.title"),
      message: this.translocoServ.translate("sales.details.deliverConfirm.message"),
      iconName: "check_circle",
      confirmButtonLabel: this.translocoServ.translate("sales.details.deliverConfirm.confirm"),
      cancelButtonLabel: this.translocoServ.translate("sales.details.deliverConfirm.cancel"),
      type: DialogType.normal
    }
    this.confirmationDialogServ.open(dialogReq, (answer) => {
      if (answer) {
        this.saleServ.deliver(id).subscribe({
          next: (res) => {
            this.sale.set(res);
            this.toastServ.exposeToastEvent(
              this.translocoServ.translate("sales.details.deliveredToast"),
              toastTypes.Success
            )
          },
          error: () => {
            this.toastServ.exposeToastEvent(
              this.translocoServ.translate("sales.details.actionFailed"),
              toastTypes.Error
            )
          }
        })
      }
    });
  }

  onCancel(id: number) {
    const dialogReq: DialogRequest = {
      title: this.translocoServ.translate("sales.details.cancelConfirm.title"),
      message: this.translocoServ.translate("sales.details.cancelConfirm.message"),
      iconName: "cancel",
      confirmButtonLabel: this.translocoServ.translate("sales.details.cancelConfirm.confirm"),
      cancelButtonLabel: this.translocoServ.translate("sales.details.cancelConfirm.cancel"),
      type: DialogType.danger
    }
    this.confirmationDialogServ.open(dialogReq, (answer) => {
      if (answer) {
        this.saleServ.cancel(id).subscribe({
          next: (res) => {
            this.sale.set(res);
            this.toastServ.exposeToastEvent(
              this.translocoServ.translate("sales.details.cancelledToast"),
              toastTypes.Success
            )
          },
          error: () => {
            this.toastServ.exposeToastEvent(
              this.translocoServ.translate("sales.details.actionFailed"),
              toastTypes.Error
            )
          }
        })
      }
    });
  }
}
