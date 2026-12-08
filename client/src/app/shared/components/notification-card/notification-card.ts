import { Component, computed, inject, input, output } from "@angular/core";
import { RouterLink } from "@angular/router";
import { TranslocoPipe } from "@jsverse/transloco";
import { languageService } from "../../../core/services/language.service";
import { Notification } from "../../models/notification";
import { timeAgo } from "../../utils/time-ago";
import { Icon } from "../icon/icon";
import { IconButton } from "../icon-button/icon-button";
import { Menu } from "../menu/menu";

@Component({
  selector: "app-notification-card",
  imports: [RouterLink, TranslocoPipe, Icon, IconButton, Menu],
  templateUrl: "./notification-card.html",
  styleUrl: "./notification-card.css",
})
export class NotificationCard {
  private languageService = inject(languageService);

  notification = input.required<Notification>();

  // true in the bell: smaller text, the message on 2 lines at most
  compact = input(false);

  // A click on the card's link (the bell closes its list)
  opened = output<void>();

  // The rows of the ⋮ menu. The parent calls the API
  markRead = output<void>();
  remove = output<void>();

  // The icon of its kind: a product, an order, an API key, the account
  icon = computed(() => {
    const type = this.notification().type;
    if (type.startsWith("Product") || type === "NewProduct") {
      return "inventory_2";
    }
    if (type.startsWith("Order") || type === "PaymentFailed") {
      return "receipt_long";
    }
    if (type.startsWith("ApiKey")) {
      return "key";
    }
    return "security";
  });

  // "5 minutes ago", in the language of the page
  time = computed(() => {
    const createdAt = this.notification().createdAt;
    return timeAgo(createdAt, this.languageService.lang());
  });

  // The page the card opens. null: no page (the item is gone, or no page yet)
  link = computed(() => {
    const notification = this.notification();
    switch (notification.type) {
      case "ProductCreated":
      case "ProductUpdated":
      case "NewProduct":
        return notification.referenceId ? "/shop/" + notification.referenceId : null;
      case "OrderPlaced":
      case "OrderPaid":
      case "PaymentFailed":
      case "OrderCancelled":
      case "OrderShipped":
      case "OrderDelivered":
      case "OrderRefunded":
        return notification.referenceId
          ? "/account/order-details/" + notification.referenceId
          : null;
      case "OrderReceived":
        return notification.referenceId
          ? "/account/sale-details/" + notification.referenceId
          : "/account/sales";
      case "ApiKeyCreated":
      case "ApiKeyRevoked":
        return "/account/settings/api-keys";
      case "AccountCreated":
      case "ProfileUpdated":
      case "AvatarUpdated":
      case "AvatarRemoved":
        return "/account/settings/profile";
      default:
        return null;
    }
  });

}