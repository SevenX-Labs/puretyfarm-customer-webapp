export type OrderStatus =
  | "PENDING"
  | "CONFIRMED"
  | "PROCESSING"
  | "OUT_FOR_DELIVERY"
  | "DELIVERED"
  | "COMPLETED"
  | "CANCELLED"
  | "FAILED"
  | "Placed"
  | "Confirmed"
  | "Out for delivery"
  | "Delivered"
  | "Cancelled";

export type PaymentStatus = "PENDING" | "PAID" | "FAILED";

export type PlanType = "BUY_ONCE" | "SEVEN_DAY_TRIAL" | "MONTHLY";

export interface OrderItem {
  id?: string;
  productId?: string | null;
  name?: string;
  productNameSnapshot?: string;
  quantity: number;
  unitPricePaise?: number;
  discountPaise?: number;
  taxPaise?: number;
  totalPaise?: number;
  price?: number; // legacy fallback in rupees
  unit?: string;  // legacy fallback
}

export interface AddressSnapshot {
  fullName?: string;
  mobile?: string;
  phone?: string;
  houseNumber?: string;
  buildingName?: string;
  streetName?: string;
  street?: string;
  locality?: string;
  landmark?: string;
  city?: string;
  pincode?: string;
  addressType?: string;
  alternatePhone?: string;
}

export interface OrderInvoiceSummary {
  invoiceNumber: string;
  issuedAt: string;
}

export interface OrderInvoiceDetail {
  invoiceNumber: string;
  orderNumber: string;
  issuedAt: string;
  financialSnapshot: {
    subtotalPaise: number;
    deliveryFeePaise: number;
    totalPaise: number;
    discountPaise?: number;
    taxPaise?: number;
    items?: OrderItem[];
  };
  addressSnapshot: AddressSnapshot;
}

export interface CustomerOrder {
  id: string;
  orderNumber?: string;
  orderType?: "SUBSCRIPTION" | "PRODUCT";
  planType?: PlanType | string | null;
  status: OrderStatus;
  paymentStatus?: PaymentStatus | string;
  items: OrderItem[];
  subtotalPaise?: number;
  discountPaise?: number;
  taxPaise?: number;
  deliveryFeePaise?: number;
  totalPaise?: number;
  totalAmount?: number; // legacy fallback
  deliveryDate?: string;
  deliveryStartTime?: string;
  deliveryEndTime?: string;
  addressSnapshot?: AddressSnapshot;
  deliveryAddress?: AddressSnapshot; // legacy fallback
  invoice?: OrderInvoiceSummary;
  reorderedFromOrderId?: string | null;
  /** Server-stamped completion time; present only for COMPLETED orders. */
  completedAt?: string | null;
  /** PER_DELIVERY = charged when delivered; PREPAID_LEGACY = plan paid upfront. */
  billingModel?: "PER_DELIVERY" | "PREPAID_LEGACY" | null;
  /** When the delivery was confirmed. Not the scheduled date. */
  deliveredAt?: string | null;
  /** PENDING | SETTLED | OUTSTANDING; null when not charged per delivery. */
  settlementStatus?: "PENDING" | "SETTLED" | "OUTSTANDING" | null;
  /** When the delivery charge was deducted from the wallet. */
  settledAt?: string | null;
  walletTransactionId?: string | null;
  /** What this delivery is expected to cost, in paise. */
  expectedAmountPaise?: number;
  /** What was actually deducted; null until charged. */
  chargedAmountPaise?: number | null;
  planDelivery?: {
    id: string;
    status: "SCHEDULED" | "DELIVERED" | "SKIPPED" | string;
    quantityLitres: number;
  } | null;
  createdAt: string;
  updatedAt?: string;
  userId?: string;
}

export interface ListOrdersParams {
  status?: OrderStatus;
  planType?: PlanType;
  startDate?: string;
  endDate?: string;
  orderNumber?: string;
  page?: number;
  limit?: number;
}

export interface PendingPlanPurchase {
  id: string;
  selectionId: string;
  planType: PlanType | string;
  status: string;
  purchaseStatus?: string;
  approvalStatus: "PENDING" | "APPROVED" | string;
  schedulingStatus: "NOT_SCHEDULED" | "SCHEDULED" | string;
  billingModel?: "PER_DELIVERY" | "PREPAID_LEGACY" | string;
  paymentMethod?: string;
  frequency?: string | null;
  quantityMode?: string | null;
  quantity?: number | null;
  quantityA?: number | null;
  quantityB?: number | null;
  expectedAmountPaise?: number;
  unitPricePaise?: number;
  funding: {
    status: "CONFIRMED" | "PENDING_APPROVAL" | "NOT_FUNDED" | string;
    walletBalancePaise: number;
    pendingCreditPaise: number;
    hasCompletedCredit: boolean;
  };
  createdAt: string;
}

export interface ListOrdersResponse {
  data: CustomerOrder[];
  pendingPlanPurchases?: PendingPlanPurchase[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface CreateOrderPayload {
  planDeliveryId: string;
  addressId: string;
}

export interface CreateOrderResponse {
  success: boolean;
  message?: string;
  order: CustomerOrder;
}

export interface ReorderPayload {
  addressId?: string;
}

export interface ReorderResponse {
  success: boolean;
  message?: string;
  order: CustomerOrder;
}

export interface PayOrderPayload {
  paymentMethod: "WALLET";
}

export interface PayOrderResponse {
  success: boolean;
  orderId: string;
  paymentMethod: "WALLET";
  paymentStatus: "PAID";
  orderStatus: "CONFIRMED";
  message?: string;
}
