import { Component, computed, DestroyRef, inject, signal } from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { merge, Subscription } from "rxjs";
import { CurrencyPipe, DatePipe } from "@angular/common";
import { FormsModule } from "@angular/forms";
import { HttpErrorResponse } from "@angular/common/http";
import { TranslocoPipe, TranslocoService } from "@jsverse/transloco";
import { Icon } from "../../../shared/components/icon/icon";
import { Button } from "../../../shared/components/button/button";
import { IconButton } from "../../../shared/components/icon-button/icon-button";
import { Menu } from "../../../shared/components/menu/menu";
import { SingleList } from "../../../shared/components/lists/single-list/single-list";
import { SingleOption } from "../../../shared/components/lists/single-list/single-option";
import { Paginator } from "../../../shared/components/paginator/paginator";
import { EmptyState } from "../../../shared/components/empty-state/empty-state";
import { StatusChip } from "../../../shared/components/status-chip/status-chip";
import { Separator } from "../../../shared/directives/separator";
import { AdminService, ADMIN_PAGE_SIZE } from "../../../core/services/admin.service";
import { ToastService, toastTypes } from "../../../core/services/toast.service";
import { ConfirmationDialogService } from "../../../core/services/confirmation-dialog.service";
import { SignalrService } from "../../../core/services/signalr.service";
import { DialogType } from "../../../shared/models/confirmation-dialog.model";
import { AdminOrder, AdminOrderStatus } from "../../../shared/models/admin";
import { Pagination } from "../../../shared/models/pagination";

type StatusFilter = AdminOrderStatus | "all";

@Component({
  imports: [
    CurrencyPipe,
    DatePipe,
    FormsModule,
    TranslocoPipe,
    Icon,
    Button,
    IconButton,
    Menu,
    SingleList,
    SingleOption,
    Paginator,
    EmptyState,
    StatusChip,
    Separator,
  ],
  selector: "app-admin-orders",
  styleUrls: ["../admin-users/admin-users.css", "./admin-orders.css"],
  templateUrl: "./admin-orders.html",
})
export class AdminOrders {
  private adminServ = inject(AdminService);
  private toastServ = inject(ToastService);
  private translocoServ = inject(TranslocoService);
  private confirmServ = inject(ConfirmationDialogService);
  private signalrService = inject(SignalrService);
  private destroyRef = inject(DestroyRef);

  readonly pageSize = ADMIN_PAGE_SIZE;

  readonly filters: { value: StatusFilter; label: string }[] = [
    { value: "all", label: "admin.orders.all" },
    { value: "PendingPayment", label: "status.waiting" },
    { value: "Paid", label: "status.paid" },
    { value: "PaymentFailed", label: "status.paymentFailed" },
    { value: "Cancelled", label: "status.cancelled" },
    { value: "Refunded", label: "status.refunded" },
  ];

  status = signal<StatusFilter>("all");
  pageIndex = signal<number>(0);
  orders = signal<Pagination<AdminOrder> | null>(null);
  private ordersRequest?: Subscription;

  statusLabel = computed(
    () => this.filters.find((f) => f.value === this.status())?.label ?? "admin.orders.all",
  );

  ngOnInit() {
    this.loadOrders();

    this.destroyRef.onDestroy(() => {
      this.ordersRequest?.unsubscribe();
    });

    merge(this.signalrService.ordersChanged, this.signalrService.reconnected)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.loadOrders();
      });
  }

  loadOrders() {
    this.ordersRequest?.unsubscribe();
    const status = this.status() === "all" ? null : (this.status() as AdminOrderStatus);
    this.ordersRequest = this.adminServ.getOrders(status, this.pageIndex()).subscribe({
      next: (res) => {
        this.orders.set(res);
      },
      error: () => {
        this.showError("admin.orders.loadFailed");
      },
    });
  }

  onStatusChange(status: StatusFilter) {
    this.status.set(status);
    this.pageIndex.set(0);
    this.loadOrders();
  }

  onPageChange(index: number) {
    this.pageIndex.set(index);
    this.loadOrders();
  }

  onRefund(order: AdminOrder) {
    const t = (key: string) => this.translocoServ.translate(key, { id: order.orderId });
    this.confirmServ.open(
      {
        title: t("admin.orders.refundConfirm.title"),
        message: t("admin.orders.refundConfirm.message"),
        iconName: "undo",
        confirmButtonLabel: t("admin.orders.refundConfirm.confirm"),
        cancelButtonLabel: t("admin.users.cancel"),
        type: DialogType.danger,
      },
      (answer) => {
        if (!answer) return;
        this.adminServ.refundOrder(order.orderId).subscribe({
          next: () => {
            this.toastServ.exposeToastEvent(t("admin.orders.refunded"), toastTypes.Success);
            this.loadOrders();
          },
          error: (err: HttpErrorResponse) => {
            this.showError(err.status === 409 ? "admin.orders.cannotRefund" : "admin.users.actionFailed");
            this.loadOrders();
          },
        });
      },
    );
  }

  private showError(key: string) {
    this.toastServ.exposeToastEvent(this.translocoServ.translate(key), toastTypes.Error);
  }
}
