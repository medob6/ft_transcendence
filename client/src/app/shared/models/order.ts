import { ChipStatus } from "../components/status-chip/status-chip"
import { Address } from "./user"

export type DeliveryMethod = {
  id: number;
  shortName: string;
  description: string;
  deliveryTime: string;
  price: number;
};

export type OrderItem = {
  id: number,
  productId: number | null,
  productName: string,
  pictureUrl: string,
  unitPrice: number,
  quantity: number,
  lineTotal: number
}

export type SellerOrder = {
  id: number,
  sellerId: string,
  sellerName: string,
  fulfillmentStatus: ChipStatus,
  subtotal: number,
  items: OrderItem[],
  sellerAvatarUrl: string | null
}

export type Order = {
  id: number,
  orderDate: string,
  status: "PendingPayment" | "Paid" | "PaymentFailed" | "Cancelled" | "Refunded",
  currency: string,
  shippingAddress: Address,
  deliveryMethodId: number | null,
  subtotal: number,
  deliveryFee: number,
  total: number,
  sellerOrders: SellerOrder[]
}

export type OrderCounts = {
  all: number,
  inProgress: number,
  delivered: number,
  cancelled: number
}

export type SellerSaleCounts = {
  processing: number,
  shipped: number,
  delivered: number,
  cancelled: number,
  all: number,
}

export type SellerSaleList = {
  id: number,
  orderId: number,
  createdAt: string,
  buyerName: string,
  itemCount: number,
  subtotal: number,
  status: ChipStatus,
}

export type SellerSalePage = {
  page: number,
  pageSize: number,
  totalCount: number,
  counts: SellerSaleCounts,
  items: SellerSaleList[],
}

export type SellerSaleSummary = {
  toShip: number,
  onTheWay: number,
  thisMonthRevenue: number,
}

export type Sale = {
  id: number,
  orderId: number,
  paidAt: string,
  status: ChipStatus,
  buyerName: string,
  shippingAddress: Address,
  deliveryMethodName: string | null,
  items: OrderItem[],
  subtotal: number,
  shippedAt: string | null,
  deliveredAt: string | null,
}

/*
  back-end answer shape -> 'startPayment'
  - paymentIntentId: every payment on stripe has an id
    back-end used it to track the stat of the order
    ex: 'pi_3UfjLH2QwJBJpzsx1'
  - clientSecret: ticket stripe generated it for browser payment
    ex: 'pi_3UfjLH2QwJBJpzsx1_secret_TJ3H'
*/
export type PaymentStart = {
  paymentIntentId: string,
  clientSecret: string
}

// What the hub sends to the buyer when one of their orders changes
export type OrderEvent = {
  id: number;
};

// What the hub sends to the seller when one of their sales changes
export type SaleEvent = {
  id: number;
};
