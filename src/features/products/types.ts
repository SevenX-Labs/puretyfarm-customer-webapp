export type ProductStockStatus = "IN_STOCK" | "LOW_STOCK" | "OUT_OF_STOCK";

export interface ProductImageItem {
  id: string;
  url: string | null;
  isCover: boolean;
  sortOrder: number;
}

export interface ProductFaqItem {
  id: string;
  question: string;
  answer: string;
}

export interface ProductReviewItem {
  id: string;
  rating: number;
  title?: string | null;
  comment?: string | null;
  isVerifiedPurchase: boolean;
  createdAt: string;
  reviewerName: string;
  isMine: boolean;
}

export interface CustomerProductListItem {
  id: string;
  skuId: string;
  title: string;
  slug: string;
  description: string;
  originalPricePaise: number;
  sellingPricePaise: number;
  vipPricePaise: number | null;
  effectivePricePaise: number;
  isVip: boolean;
  stockQuantity: number;
  trackStock: boolean;
  stockStatus: ProductStockStatus;
  inStock: boolean;
  averageRating: number;
  reviewCount: number;
  coverImageUrl: string | null;
}

export interface CustomerProductDetail extends CustomerProductListItem {
  lowStockThreshold: number;
  ratingBreakdown: Record<number, number>;
  images: ProductImageItem[];
  faqs: ProductFaqItem[];
  reviews: ProductReviewItem[];
  myReview?: {
    id: string;
    rating: number;
    title?: string | null;
    comment?: string | null;
  } | null;
}

export interface ListProductsResponse {
  isVip: boolean;
  products: CustomerProductListItem[];
}

export interface ProductDetailResponse {
  isVip: boolean;
  canReview: boolean;
  product: CustomerProductDetail;
}

export type ProductBuyNowPaymentMethod = "WALLET" | "ONLINE" | "CASH";

export interface BuyNowPayload {
  quantity: number;
  addressId: string;
  paymentMethod: ProductBuyNowPaymentMethod;
}

export interface BuyNowResponse {
  success: boolean;
  paymentMethod: ProductBuyNowPaymentMethod;
  cashCollectionId?: string;
  order: {
    id: string;
    orderNumber: string;
    status: string;
    paymentStatus: string;
    totalPaise: number;
    deliveryDate: string;
  };
  payment?: {
    id: string;
    transactionId: string;
  };
  checkout?: {
    endpoint: string;
    method: string;
    fields: Record<string, string | undefined>;
  };
  message: string;
}

export interface SubmitReviewPayload {
  rating: number;
  title?: string;
  comment?: string;
}
