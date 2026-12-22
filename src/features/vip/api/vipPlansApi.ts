import { apiClient } from "@/lib/api/client";

export interface CustomerVipPlan {
  id: string;
  name: string;
  topupAmountPaise: number;
  cashbackPaise: number;
  benefits: string[];
  isActive: boolean;
  sortOrder: number;
}

export interface CustomerVipPlansResponse {
  plans: CustomerVipPlan[];
  membershipType: "NORMAL" | "VIP";
  latestEnrollment: {
    id: string;
    vipPlanId: string;
    status: string;
    cashbackCredited: boolean;
    topupAmountPaise: number;
    cashbackPaise: number;
    vipPlan: { id: string; name: string };
  } | null;
}

export interface EnrollVipPayload {
  frequency: "DAILY" | "ALTERNATE_DAYS";
  quantityMode: "FIXED" | "ALTERNATING";
  quantity?: number;
  quantityA?: number;
  quantityB?: number;
  paymentMethod: "WALLET" | "CASH";
}

export interface EnrollVipResponse {
  success: boolean;
  message: string;
  topupAmountPaise: number;
  cashbackPaise: number;
  enrollment: { id: string; status: string };
  planSelection: {
    selectionId: string;
    status: string;
    expectedTotalPaise?: number;
  };
}

export const vipPlansApi = {
  async listPlans(): Promise<CustomerVipPlansResponse> {
    return apiClient.get<CustomerVipPlansResponse>("/api/v1/customer/vip-plans", {
      retries: 0,
    });
  },

  async enroll(
    vipPlanId: string,
    payload: EnrollVipPayload
  ): Promise<EnrollVipResponse> {
    return apiClient.post<EnrollVipResponse>(
      `/api/v1/customer/vip-plans/${vipPlanId}/enroll`,
      payload
    );
  },
};
