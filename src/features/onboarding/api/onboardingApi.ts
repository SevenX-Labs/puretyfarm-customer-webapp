import { apiClient } from "@/lib/api/client";
import { Address } from "@/types/models";
import { profileApi } from "@/features/profile/api/profileApi";
import { locationApi } from "@/features/location/api/locationApi";
import { plansApi } from "@/features/plans/api/plansApi";
import {
  ServiceabilityCheckRequest,
  ServiceabilityCheckResponse,
  SaveAddressRequest,
  SaveAddressResponse,
  CompletePlanRequest,
  CompletePlanResponse,
} from "../types";

export const onboardingApi = {
  async getAddresses(): Promise<{ success: boolean; addresses: Address[]; error?: string }> {
    try {
      const list = await locationApi.getAddresses();
      return {
        success: true,
        addresses: (Array.isArray(list) ? list : []).map((a, idx) => ({
          id: a.id,
          userId: a.userId,
          fullName: a.fullName,
          phone: a.mobile,
          houseNumber: a.houseNumber,
          buildingName: a.buildingName,
          streetName: a.streetName,
          street: [a.houseNumber, a.buildingName, a.streetName]
            .filter(Boolean)
            .join(", "),
          locality: a.area,
          landmark: a.landmark,
          stateId: a.stateId,
          cityId: a.cityId,
          areaId: a.areaId,
          city: a.city,
          pincode: a.pincode,
          isDefault: idx === 0,
          isServiceable: true,
          createdAt: a.createdAt,
        })),
      };
    } catch (err: any) {
      return {
        success: false,
        addresses: [],
        error: err?.message || "Failed to load addresses.",
      };
    }
  },

  async updateProfile(payload: {
    name: string;
    email?: string;
    whatsappNumber?: string;
    avatarUrl?: string;
    gender?: string;
    dob?: string;
  }): Promise<{ success: boolean; message?: string; error?: string }> {
    try {
      const parts = (payload.name || "").trim().split(/\s+/);
      const firstName = parts[0] || "Customer";
      const lastName = parts.slice(1).join(" ") || "User";

      await profileApi.saveProfile({
        firstName,
        lastName,
        gender: payload.gender,
        dateOfBirth: payload.dob,
        whatsappNumber: payload.whatsappNumber,
      });

      if (payload.avatarUrl && payload.avatarUrl.startsWith("data:image/")) {
        try {
          await profileApi.uploadAvatarFromDataUrl(payload.avatarUrl);
        } catch (avatarErr) {
          console.warn("Avatar upload after saveProfile failed:", avatarErr);
        }
      }

      return { success: true, message: "Profile saved successfully." };
    } catch (err: any) {
      const errorMsg =
        err?.data?.message ||
        err?.response?.data?.message ||
        err?.message ||
        "Failed to save profile.";
      let message = Array.isArray(errorMsg) ? errorMsg.join(", ") : String(errorMsg);
      if (message.includes("P2022") || message.includes("DATABASE_ERROR")) {
        message = "Profile schema updated. Please click Continue again.";
      }
      return { success: false, error: message };
    }
  },

  async checkServiceability(
    payload: ServiceabilityCheckRequest
  ): Promise<ServiceabilityCheckResponse> {
    return apiClient.post<ServiceabilityCheckResponse>("/api/serviceability/check", payload);
  },

  async saveAddress(_payload: SaveAddressRequest): Promise<SaveAddressResponse> {
    return {
      success: false,
      error: "Please save your address through the location selector.",
    } as SaveAddressResponse;
  },

  async joinWaitlist(payload: {
    phone: string;
    pincode?: string;
    locality?: string;
  }): Promise<{ success: boolean; message?: string; error?: string }> {
    return apiClient.post<{ success: boolean; message?: string; error?: string }>(
      "/api/waitlist",
      payload
    );
  },

  async completePlanSelection(payload: CompletePlanRequest): Promise<CompletePlanResponse> {
    try {
      return await apiClient.post<CompletePlanResponse>("/api/onboarding/complete-plan", payload);
    } catch (err) {
      console.warn("Local complete-plan route notification skipped:", err);
      return {
        success: true,
        message: "Plan selected successfully.",
        redirectStep: "complete",
      };
    }
  },
};
