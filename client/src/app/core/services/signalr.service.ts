import { computed, effect, inject, Injectable, signal } from "@angular/core";
import { Router } from "@angular/router";
import { TranslocoService } from "@jsverse/transloco";
import { HubConnection, HubConnectionBuilder, LogLevel } from "@microsoft/signalr";
import { Subject, take } from "rxjs";
import { environment } from "../../../environments/environment";
import { AccountService } from "./account.service";
import { LogoutService } from "./logout.service";
import { NotificationService } from "./notification.service";
import { RateLimitService } from "./rate-limit.service";
import { ToastService, toastTypes } from "./toast.service";
import { ProductEvent } from "../../shared/models/product";
import { SellerEvent } from "../../shared/models/seller";
import { OrderEvent, SaleEvent } from "../../shared/models/order";

@Injectable({ providedIn: "root" })
export class SignalrService {
  private accountService = inject(AccountService);
  private notificationService = inject(NotificationService);
  private rateLimitService = inject(RateLimitService);
  private toastService = inject(ToastService);
  private transloco = inject(TranslocoService);
  private logoutService = inject(LogoutService);
  private router = inject(Router);
  private hubUrl = environment.hubUrl;
  private hubConnection?: HubConnection;
  private retryTimer?: ReturnType<typeof setTimeout>;
  private readonly retryWaitsMs = [5000, 10000, 30000];
  private retryStep = 0;

  // The state of the live connection
  connectionState = signal<"connected" | "reconnecting" | "disconnected">("disconnected");

  // The connection is back after a loss. The events sent while it was lost
  // never came: pages load their data again
  private reconnectedSubject = new Subject<void>();
  reconnected = this.reconnectedSubject.asObservable();

  // A product was created, changed or deleted. Pages subscribe to them
  private productCreatedSubject = new Subject<ProductEvent>();
  productCreated = this.productCreatedSubject.asObservable();
  private productUpdatedSubject = new Subject<ProductEvent>();
  productUpdated = this.productUpdatedSubject.asObservable();
  private productDeletedSubject = new Subject<ProductEvent>();
  productDeleted = this.productDeletedSubject.asObservable();

  // A seller changed (only for a tab on their page) or was deleted (for everyone)
  private sellerUpdatedSubject = new Subject<SellerEvent>();
  sellerUpdated = this.sellerUpdatedSubject.asObservable();
  private sellerDeletedSubject = new Subject<SellerEvent>();
  sellerDeleted = this.sellerDeletedSubject.asObservable();

  // One of your orders changed: paid, shipped, cancelled...
  private orderUpdatedSubject = new Subject<OrderEvent>();
  orderUpdated = this.orderUpdatedSubject.asObservable();

  // One of your sales changed: paid, refunded, shipped, delivered, cancelled
  private saleUpdatedSubject = new Subject<SaleEvent>();
  saleUpdated = this.saleUpdatedSubject.asObservable();

  // Admin list events: any user or order changed
  private usersChangedSubject = new Subject<void>();
  usersChanged = this.usersChangedSubject.asObservable();
  private ordersChangedSubject = new Subject<OrderEvent>();
  ordersChanged = this.ordersChangedSubject.asObservable();

  // The signed-in user's cart changed on another tab or after checkout
  private cartUpdatedSubject = new Subject<void>();
  cartUpdated = this.cartUpdatedSubject.asObservable();

  // The ids of the users who are online now. Empty for a visitor
  onlineUserIds = signal<string[]>([]);

  // null for a visitor. A new user object with the same id (a saved profile)
  // gives the same value, so the effect below does not run again
  private userId = computed(() => this.accountService.currentUser()?.id ?? null);

  // false until the app knows the user (or knows it is a visitor): no connection before that
  private userKnown = signal(false);

  constructor() {
    // Visitors get the live product updates too.
    // Runs each time the user changes (app start, log in, log out): the hub
    // reads the cookie only when the connection opens, so it opens again
    effect(() => {
      if (this.rateLimitService.isBlocked()) {
        void this.stopHubConnection();
        return;
      }
      // Read first, so the effect runs again when it turns true
      if (!this.userKnown()) {
        return;
      }
      const userId = this.userId();
      this.stopHubConnection()
        .then(() => {
          if (this.userId() === userId) {
            this.createHubConnection();
          }
        })
        .catch(() => {
          this.connectionState.set("disconnected");
          this.showToast("realtime.connectionFailed", toastTypes.Error);
        });
    });
  }

  // Called by InitService once the user is known: the first connection opens
  startAfterInit() {
    this.userKnown.set(true);
  }

  // Opens the live connection to the API. With the cookie of a user, or as a visitor
  createHubConnection(isRetry = false) {
    this.clearRetryTimer();

    if (this.rateLimitService.isBlocked() || this.rateLimitService.isActive()) {
      return;
    }

    // Already open: keep it
    if (this.hubConnection) {
      return;
    }

    const connection = new HubConnectionBuilder()
      .withUrl(this.hubUrl, { withCredentials: true })
      .withAutomaticReconnect()
      .configureLogging(LogLevel.None)
      .build();

    this.hubConnection = connection;

    // A new notification for this user: the bell's number goes up
    connection.on("ReceivedNotification", () => {
      this.notificationService.unreadCount.update((count) => count + 1);
    });

    // Sent once on each connect: every user who is online now
    connection.on("OnlineUsers", (ids: string[]) => {
      this.onlineUserIds.set(ids);
    });

    // Another user comes online: add their id
    connection.on("UserIsOnline", (id: string) => {
      this.onlineUserIds.update((ids) => {
        if (ids.includes(id)) {
          return ids;
        }
        return [...ids, id];
      });
    });

    // Another user goes offline: remove their id
    connection.on("UserIsOffline", (id: string) => {
      this.onlineUserIds.update((ids) => ids.filter((onlineId) => onlineId !== id));
    });

    // Product events, for everyone on the site
    connection.on("ProductCreated", (event: ProductEvent) => {
      this.productCreatedSubject.next(event);
    });
    connection.on("ProductUpdated", (event: ProductEvent) => {
      this.productUpdatedSubject.next(event);
    });
    connection.on("ProductDeleted", (event: ProductEvent) => {
      this.productDeletedSubject.next(event);
    });

    // Seller events
    connection.on("SellerUpdated", (event: SellerEvent) => {
      this.sellerUpdatedSubject.next(event);
    });
    connection.on("SellerDeleted", (event: SellerEvent) => {
      this.sellerDeletedSubject.next(event);
    });

    // Order events, only for the buyer
    connection.on("OrderUpdated", (event: OrderEvent) => {
      this.orderUpdatedSubject.next(event);
    });

    // Sale events, only for the seller
    connection.on("SaleUpdated", (event: SaleEvent) => {
      this.saleUpdatedSubject.next(event);
    });

    // Admin events, only for users in the Admins group
    connection.on("UsersChanged", () => {
      this.usersChangedSubject.next();
    });
    connection.on("OrdersChanged", (event: OrderEvent) => {
      this.ordersChangedSubject.next(event);
    });

    // Cart events, only for the signed-in user
    connection.on("CartUpdated", () => {
      this.cartUpdatedSubject.next();
    });

    connection.on("RoleChanged", () => {
      this.showToast("realtime.roleChanged", toastTypes.Info);
      this.refreshUserAfterRoleChange();
    });

    // An admin deleted this user: log out at once
    connection.on("ForceLogout", () => {
      this.logoutService.logout();
    });

    // Lost: SignalR tries again by itself
    connection.onreconnecting(() => {
      if (this.hubConnection !== connection) {
        return;
      }
      this.connectionState.set("reconnecting");
      this.showToast("realtime.connectionLost", toastTypes.Warning);
    });

    // Back after a loss. The notifications sent while it was lost never
    // came: the bell loads its number again
    connection.onreconnected(() => {
      if (this.hubConnection !== connection) {
        return;
      }
      this.retryStep = 0;
      this.handleReconnected();
    });

    // Stopped (the user changed), or SignalR stopped trying
    connection.onclose(() => {
      if (this.hubConnection !== connection) {
        return;
      }
      this.hubConnection = undefined;
      this.connectionState.set("disconnected");
      this.scheduleRetry();
    });

    connection
      .start()
      .then(() => {
        if (this.hubConnection !== connection) {
          return;
        }
        this.retryStep = 0;
        if (isRetry) {
          this.handleReconnected();
        } else {
          this.connectionState.set("connected");
        }
      })
      .catch(() => {
        if (this.hubConnection !== connection) {
          return;
        }
        this.hubConnection = undefined;
        this.connectionState.set("disconnected");
        this.showToast("realtime.connectionFailed", toastTypes.Error);
        this.scheduleRetry();
      });
  }

  // Closes the live connection. Done when the promise ends
  stopHubConnection(): Promise<void> {
    this.clearRetryTimer();
    this.retryStep = 0;
    const connection = this.hubConnection;
    this.hubConnection = undefined;
    this.onlineUserIds.set([]);
    this.connectionState.set("disconnected");
    if (!connection) {
      return Promise.resolve();
    }

    return connection.stop();
  }

  // The hub sends this seller's events to this tab (the group "seller-" + id)
  joinSellerPage(sellerId: string) {
    this.hubConnection
      ?.invoke("JoinSellerPage", sellerId)
      .catch(() =>
        this.showToast("realtime.sellerGroupFailed", toastTypes.Error),
      );
  }

  // The hub stops sending this seller's events to this tab
  leaveSellerPage(sellerId: string) {
    this.hubConnection
      ?.invoke("LeaveSellerPage", sellerId)
      .catch(() =>
        this.showToast("realtime.sellerGroupFailed", toastTypes.Error),
      );
  }

  private handleReconnected() {
    this.connectionState.set("connected");
    if (this.accountService.currentUser()) {
      this.notificationService.loadUnreadCount();
    }
    this.reconnectedSubject.next();
    this.showToast("realtime.connectionBack", toastTypes.Success);
  }

  // Tries to open the connection again after 5 s, 10 s, 30 s, then every 30 s
  private scheduleRetry() {
    this.clearRetryTimer();
    if (this.rateLimitService.isBlocked() || this.rateLimitService.isActive()) {
      return;
    }
    const index = Math.min(this.retryStep, this.retryWaitsMs.length - 1);
    const delay = this.retryWaitsMs[index];
    this.retryStep++;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = undefined;
      this.createHubConnection(true);
    }, delay);
  }

  private clearRetryTimer() {
    if (this.retryTimer !== undefined) {
      clearTimeout(this.retryTimer);
      this.retryTimer = undefined;
    }
  }

  private refreshUserAfterRoleChange() {
    this.accountService
      .getUserInfo()
      .pipe(take(1))
      .subscribe({
        next: (user) => {
          const isAdminRoute = this.router.url.startsWith("/admin");
          const isAdmin = user.roles?.includes("Admin") ?? false;
          if (isAdminRoute && !isAdmin) {
            this.router.navigateByUrl("/");
          }
          this.restartHubConnection(user.id);
        },
        error: () => {
          // Ignore transient errors; the next request will refresh the cookie.
        },
      });
  }

  private restartHubConnection(userId: string) {
    this.stopHubConnection()
      .then(() => {
        if (this.userId() === userId) {
          this.createHubConnection();
        }
      })
      .catch(() => {
        this.connectionState.set("disconnected");
        this.showToast("realtime.connectionFailed", toastTypes.Error);
      });
  }

  private showToast(key: string, type: toastTypes) {
    this.transloco
      .selectTranslate(key)
      .pipe(take(1))
      .subscribe((text) => this.toastService.exposeToastEvent(text, type));
  }
}
