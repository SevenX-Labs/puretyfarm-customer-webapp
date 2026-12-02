import { apiClient } from "@/lib/api/client";
import {
  generateIdempotencyKey,
  submitOnlineCheckoutForm,
} from "@/features/payments/api/paymentsApi";
import type {
  BuyNowPayload,
  BuyNowResponse,
  ListProductsResponse,
  ProductDetailResponse,
  SubmitReviewPayload,
} from "../types";

export const productsApi = {
  async listProducts(search?: string): Promise<ListProductsResponse> {
    return apiClient<ListProductsResponse>("/api/v1/customer/products", {
      params: search?.trim() ? { search: search.trim() } : undefined,
      timeoutMs: 12000,
    });
  },

  async getProduct(slugOrId: string): Promise<ProductDetailResponse> {
    return apiClient<ProductDetailResponse>(
      `/api/v1/customer/products/${encodeURIComponent(slugOrId)}`,
      { timeoutMs: 12000 }
    );
  },

  async buyNow(
    productId: string,
    payload: BuyNowPayload,
    options?: { autoRedirectOnline?: boolean; idempotencyKey?: string }
  ): Promise<BuyNowResponse> {
    const key = options?.idempotencyKey || generateIdempotencyKey();
    const res = await apiClient<BuyNowResponse>(
      `/api/v1/customer/products/${encodeURIComponent(productId)}/buy-now`,
      {
        method: "POST",
        headers: { "Idempotency-Key": key },
        body: JSON.stringify(payload),
        retries: 0,
        timeoutMs: 25000,
      }
    );

    if (
      payload.paymentMethod === "ONLINE" &&
      options?.autoRedirectOnline !== false &&
      res.checkout
    ) {
      submitOnlineCheckoutForm(res.checkout as any);
    }

    return res;
  },

  async submitReview(
    productId: string,
    payload: SubmitReviewPayload
  ): Promise<ProductDetailResponse> {
    return apiClient<ProductDetailResponse>(
      `/api/v1/customer/products/${encodeURIComponent(productId)}/reviews`,
      {
        method: "POST",
        body: JSON.stringify(payload),
        retries: 0,
      }
    );
  },
};
