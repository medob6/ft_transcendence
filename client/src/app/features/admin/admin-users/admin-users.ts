import { Component, DestroyRef, inject, signal } from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { merge, Subscription } from "rxjs";
import { Icon } from "../../../shared/components/icon/icon";
import { TranslocoPipe, TranslocoService } from "@jsverse/transloco";
import { FormsModule } from "@angular/forms";
import { Button } from "../../../shared/components/button/button";
import { InputField } from "../../../shared/directives/input";
import { HttpErrorResponse } from "@angular/common/http";
import { IconButton } from "../../../shared/components/icon-button/icon-button";
import { Avatar } from "../../../shared/components/avatar/avatar";
import { Menu } from "../../../shared/components/menu/menu";
import { SingleList } from "../../../shared/components/lists/single-list/single-list";
import { SingleOption } from "../../../shared/components/lists/single-list/single-option";
import { Paginator } from "../../../shared/components/paginator/paginator";
import { EmptyState } from "../../../shared/components/empty-state/empty-state";
import { Separator } from "../../../shared/directives/separator";
import { AdminService, ADMIN_PAGE_SIZE } from "../../../core/services/admin.service";
import { AccountService } from "../../../core/services/account.service";
import { ToastService, toastTypes } from "../../../core/services/toast.service";
import { ConfirmationDialogService } from "../../../core/services/confirmation-dialog.service";
import { SignalrService } from "../../../core/services/signalr.service";
import { DialogType } from "../../../shared/models/confirmation-dialog.model";
import { AdminRole, AdminUser } from "../../../shared/models/admin";
import { Pagination } from "../../../shared/models/pagination";

@Component({
  imports: [
    Icon,
    TranslocoPipe,
    FormsModule,
    Button,
    InputField,
    IconButton,
    Avatar,
    Menu,
    SingleList,
    SingleOption,
    Paginator,
    EmptyState,
    Separator,
  ],
  selector: "app-admin-users",
  styleUrl: "./admin-users.css",
  templateUrl: "./admin-users.html",
})
export class AdminUsers {
  private adminServ = inject(AdminService);
  private toastServ = inject(ToastService);
  private translocoServ = inject(TranslocoService);
  private confirmServ = inject(ConfirmationDialogService);
  private signalrService = inject(SignalrService);
  private destroyRef = inject(DestroyRef);
  accountServ = inject(AccountService);
  readonly pageSize = ADMIN_PAGE_SIZE;
  readonly roles: AdminRole[] = ["Admin", "User"];

  search = signal<string>("");
  appliedSearch = signal<string>("");
  pageIndex = signal<number>(0);
  users = signal<Pagination<AdminUser> | null>(null);
  private usersRequest?: Subscription;

  ngOnInit() {
    this.loadUsers();

    this.destroyRef.onDestroy(() => {
      this.usersRequest?.unsubscribe();
    });

    merge(this.signalrService.usersChanged, this.signalrService.reconnected)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.loadUsers();
      });
  }

  loadUsers() {
    this.usersRequest?.unsubscribe();
    this.usersRequest = this.adminServ.getUsers(this.appliedSearch(), this.pageIndex()).subscribe({
      next: (res) => {
        this.users.set(res);
      },
      error: () => {
        this.showError("admin.users.loadFailed");
      },
    });
  }

  onSearch() {
    this.appliedSearch.set(this.search().trim());
    this.pageIndex.set(0);
    this.loadUsers();
  }

  onPageChange(index: number) {
    this.pageIndex.set(index);
    this.loadUsers();
  }

  fullName(user: AdminUser) {
    return [user.firstName, user.lastName].filter(Boolean).join(" ") || user.email || "";
  }

  isMe(user: AdminUser) {
    return user.id === this.accountServ.currentUser()?.id;
  }

  onRoleChange(user: AdminUser, role: AdminRole) {
    if (role === user.role) return;
    const t = (key: string) => this.translocoServ.translate(key, { name: this.fullName(user) });
    this.confirmServ.open(
      {
        title: t("admin.users.roleConfirm.title"),
        message: t("admin.users.roleConfirm." + (role === "Admin" ? "toAdmin" : "toUser")),
        iconName: "person",
        confirmButtonLabel: t("admin.users.roleConfirm.confirm"),
        cancelButtonLabel: t("admin.users.cancel"),
        type: DialogType.normal,
      },
      (answer) => {
        if (!answer) {
          this.loadUsers();
          return;
        }
        this.adminServ.changeRole(user.id, role).subscribe({
          next: () => {
            this.toastServ.exposeToastEvent(t("admin.users.roleChanged"), toastTypes.Success);
            this.loadUsers();
          },
          error: (err: HttpErrorResponse) => {
            this.showError(err.status === 409 ? "admin.users.lastAdmin" : "admin.users.actionFailed");
            this.loadUsers();
          },
        });
      },
    );
  }

  onDelete(user: AdminUser) {
    const t = (key: string) => this.translocoServ.translate(key, { name: this.fullName(user) });
    this.confirmServ.open(
      {
        title: t("admin.users.deleteConfirm.title"),
        message: t("admin.users.deleteConfirm.message"),
        iconName: "delete",
        confirmButtonLabel: t("admin.users.deleteConfirm.confirm"),
        cancelButtonLabel: t("admin.users.cancel"),
        type: DialogType.danger,
      },
      (answer) => {
        if (!answer) return;
        this.adminServ.deleteUser(user.id).subscribe({
          next: () => {
            this.toastServ.exposeToastEvent(t("admin.users.deleted"), toastTypes.Success);
            /*
              if the deleted user on the last page alone and page > 0
              step back executed
            */
            if (this.users()?.data.length === 1 && this.pageIndex() > 0)
              this.pageIndex.update((i) => i - 1);
            this.loadUsers();
          },
          error: (err: HttpErrorResponse) => {
            this.showError(err.status === 409 ?
              "admin.users.demoteFirst" : "admin.users.actionFailed");
          },
        });
      },
    );
  }

  private showError(key: string) {
    this.toastServ.exposeToastEvent(this.translocoServ.translate(key), toastTypes.Error);
  }
}
