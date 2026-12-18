"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { onboardingApi } from "../api/onboardingApi";
import { tokenStorage } from "@/lib/auth/tokenStorage";
import { locationApi, CustomerAddress } from "@/features/location/api/locationApi";
import { plansApi, PlanQuote } from "@/features/plans/api/plansApi";
import { paymentsApi } from "@/features/payments/api/paymentsApi";
import { walletApi } from "@/features/wallet/api/walletApi";
import { Address } from "@/types/models";
import { PlanDefinition } from "@/features/plans";
import {
  trackCompleteRegistrationOnce,
  trackInitiateCheckout,
} from "@/lib/analytics/metaPixel";
import { StepKey } from "../types";

let prefetchScheduled = false;

function prefetchOnboardingData() {
  if (typeof window === "undefined" || prefetchScheduled) return;
  prefetchScheduled = true;

  const runner = (cb: () => void) => {
    if (typeof (window as any).requestIdleCallback === "function") {
      (window as any).requestIdleCallback(cb);
    } else {
      setTimeout(cb, 150);
    }
  };

  runner(() => {
    // 1. Pre-warm location catalog (states -> cities -> areas for Raipur/CG)
    locationApi.getStates().then((states) => {
      const activeState = states[0]?.id;
      if (activeState) {
        locationApi.getCities(activeState).then((cities) => {
          const activeCity = cities[0]?.id;
          if (activeCity) {
            locationApi.getAreas(activeCity).catch(() => {});
          }
        }).catch(() => {});
      }
    }).catch(() => {});

    // 2. Pre-warm plans overview, configs, and pricing quotes in background
    Promise.allSettled([
      plansApi.getPlansOverview(),
      plansApi.getMonthlyConfig(),
      plansApi.getBuyOnceEligibility(),
      plansApi.getTrialEligibility(),
      plansApi.createTrialQuote(1),
      plansApi.createBuyOnceQuote(1),
      plansApi.createMonthlyQuote({ frequency: "DAILY", quantityMode: "FIXED", quantity: 1 }),
    ]).catch(() => {});

    // 3. Pre-warm wallet balance if token is present
    if (tokenStorage.hasAccessToken()) {
      walletApi.getWallet().catch(() => {});
    }
  });
}

export function useOnboardingFlow() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, loading: authLoading, isProfileLoaded, refreshUser } = useAuth();

  // Step state (1: Profile, 2: Delivery Address, 3: Plan, 4: Payment)
  const [currentStep, setCurrentStep] = useState<StepKey>(1);
  const [maxAllowedStep, setMaxAllowedStep] = useState<StepKey>(1);
  const [initialLoading, setInitialLoading] = useState(true);

  // Step 1: Profile form state
  const [profileName, setProfileName] = useState("");
  const [profileWhatsapp, setProfileWhatsapp] = useState("");
  const [profileEmail, setProfileEmail] = useState("");
  const [profileAvatar, setProfileAvatar] = useState("");
  const [profileGender, setProfileGender] = useState("");
  const [profileDob, setProfileDob] = useState("");
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  // Step 2: Location / Delivery Area selection state
  const [selectedStateId, setSelectedStateId] = useState("");
  const [selectedCityId, setSelectedCityId] = useState("");
  const [selectedAreaId, setSelectedAreaId] = useState("");
  const [selectedAreaPincode, setSelectedAreaPincode] = useState("");
  const [selectedAreaName, setSelectedAreaName] = useState("");
  const [selectedCityName, setSelectedCityName] = useState("");
  const [coords, setCoords] = useState<{ lat?: number; lng?: number }>({});

  // Step 2/3: Address state
  const [savedAddress, setSavedAddress] = useState<Address | null>(null);
  const [addressDraft, setAddressDraft] = useState<{
    houseNumber: string;
    buildingName: string;
    streetName: string;
    landmark: string;
    fullName: string;
    mobile: string;
    addressType: "Home" | "Work" | "Other";
  }>({
    houseNumber: "",
    buildingName: "",
    streetName: "",
    landmark: "",
    fullName: "",
    mobile: "",
    addressType: "Home",
  });

  // Step 3: Plan selection state
  const initialPlanParam = searchParams.get("plan");
  const initialPlan =
    initialPlanParam === "trial" || initialPlanParam === "single" || initialPlanParam === "monthly"
      ? initialPlanParam
      : "monthly";
  const [selectedPlanId, setSelectedPlanId] = useState<"trial" | "monthly" | "single">(initialPlan);
  const [planSubmitting, setPlanSubmitting] = useState(false);
  const [planError, setPlanError] = useState<string | null>(null);

  // Step 4: Payment & quote state
  const [pendingQuote, setPendingQuote] = useState<PlanQuote | null>(null);
  const [pendingPlan, setPendingPlan] = useState<PlanDefinition | null>(null);
  const [walletBalancePaise, setWalletBalancePaise] = useState<number>(0);
  const [walletAutoCredit, setWalletAutoCredit] = useState(false);
  const [walletLoading, setWalletLoading] = useState(false);
  const [paymentSubmitting, setPaymentSubmitting] = useState(false);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [paymentNotice, setPaymentNotice] = useState<string | null>(null);

  // Synchronize state with authenticated user
  const hasInitialized = useRef(false);

  const initUserData = useCallback(async () => {
    if (hasInitialized.current) return;
    if (authLoading) return;

    let redirectingOut = false;

    if (!user) {
      if (tokenStorage.hasAccessToken()) {
        return;
      }
      router.replace("/auth?redirect=/onboarding");
      return;
    }

    // Prefill profile fields (do not autofill placeholder names like "Customer (1566)")
    const rawName = user.name || "";
    const isPlaceholder = !rawName || rawName.startsWith("Customer (") || rawName.toLowerCase() === "customer";
    setProfileName(isPlaceholder ? "" : rawName);
    setProfileWhatsapp((user as any)?.whatsappNumber || user.phone || "");
    setProfileEmail(user.email || "");
    setProfileAvatar(user.avatarUrl || "");
    setProfileGender(user.gender || "");
    setProfileDob(user.dob || "");

    try {
      // Fetch user's saved addresses
      const addresses = await locationApi.getAddresses().catch(() => []);

      if (addresses && addresses.length > 0) {
        const defaultServiceable = addresses[0];
        setAddressDraft({
          houseNumber: defaultServiceable.houseNumber || "",
          buildingName: defaultServiceable.buildingName || "",
          streetName: defaultServiceable.streetName || "",
          landmark: defaultServiceable.landmark || "",
          fullName: defaultServiceable.fullName || "",
          mobile: defaultServiceable.mobile || "",
          addressType: "Home",
        });
        setSavedAddress({
          id: defaultServiceable.id,
          userId: defaultServiceable.userId,
          fullName: defaultServiceable.fullName,
          phone: defaultServiceable.mobile,
          street: `${defaultServiceable.houseNumber}, ${
            defaultServiceable.buildingName ? defaultServiceable.buildingName + ", " : ""
          }${defaultServiceable.streetName || ""}`.trim(),
          locality: defaultServiceable.area,
          landmark: defaultServiceable.landmark,
          city: defaultServiceable.city,
          pincode: defaultServiceable.pincode,
          isDefault: true,
          isServiceable: true,
          createdAt: defaultServiceable.createdAt,
        });

        setSelectedStateId(defaultServiceable.stateId || "");
        setSelectedCityId(defaultServiceable.cityId || "");
        setSelectedAreaId(defaultServiceable.areaId || "");
        setSelectedAreaPincode(defaultServiceable.pincode || "");
        setSelectedAreaName(defaultServiceable.area || "");
        setSelectedCityName(defaultServiceable.city || "Raipur");
      }

      const hasProfile = Boolean(
        user.name &&
        !user.name.startsWith("Customer (") &&
        user.name.toLowerCase() !== "customer" &&
        user.name.toLowerCase() !== "customer user" &&
        user.name.trim() !== "" &&
        user.onboardingStep !== "profile_pending"
      );
      const hasAddress = Boolean(addresses && addresses.length > 0);
      const requestedStep = searchParams.get("step");
      const requestedPlan = searchParams.get("plan");
      const hasExplicitPlanIntent = Boolean(
        requestedPlan === "trial" ||
          requestedPlan === "monthly" ||
          requestedPlan === "single" ||
          requestedStep === "3" ||
          requestedStep === "4"
      );

      // Only lock to Step 1 when profile setup is confirmed missing or pending.
      const isProfileMissingConfirmed =
        user.onboardingStep === "profile_pending" || (isProfileLoaded && !hasProfile);

      if (isProfileMissingConfirmed) {
        setMaxAllowedStep(1);
        setCurrentStep(1);
        return;
      }

      const isAlreadyOnboarded =
        user.onboardingStep === "complete" || (hasProfile && hasAddress);

      // Redirect completed users straight inside unless they explicitly opened
      // plan selection / payment (Steps 3 or 4, e.g. ?step=3&plan=trial).
      if (isAlreadyOnboarded && !hasExplicitPlanIntent) {
        redirectingOut = true;
        hasInitialized.current = true;
        router.replace("/account");
        return;
      }

      if (!hasAddress) {
        setMaxAllowedStep(2);
        setCurrentStep(2);
      } else {
        // Profile and delivery address exist; user must complete plan & payment
        setMaxAllowedStep(4);
        if (requestedPlan === "trial" || requestedPlan === "monthly" || requestedPlan === "single") {
          setSelectedPlanId(requestedPlan);
        }
        if (requestedStep === "4") {
          setCurrentStep(4);
        } else {
          setCurrentStep(3);
        }
      }

      hasInitialized.current = true;
      // Pre-warm background data (location catalogs, plan overview, quotes, wallet) in idle time
      prefetchOnboardingData();
    } catch (err) {
      console.error("[initUserData error]", err);
    } finally {
      if (!redirectingOut) {
        setInitialLoading(false);
      }
    }
  }, [authLoading, isProfileLoaded, user, router, searchParams]);

  useEffect(() => {
    initUserData();
  }, [initUserData]);

  // Synchronize URL search params (step & plan) whenever searchParams changes
  useEffect(() => {
    const requestedPlan = searchParams.get("plan");
    if (requestedPlan === "trial" || requestedPlan === "monthly" || requestedPlan === "single") {
      setSelectedPlanId(requestedPlan);
    }
    const requestedStep = searchParams.get("step");
    if (requestedStep === "1" || requestedStep === "2" || requestedStep === "3" || requestedStep === "4") {
      const stepNum = Number(requestedStep) as StepKey;
      if (stepNum <= maxAllowedStep) {
        setCurrentStep(stepNum);
      }
    }
  }, [searchParams, maxAllowedStep]);

  // Navigate explicitly between unlocked steps
  const handleGoToStep = useCallback((stepNum: StepKey) => {
    if (stepNum <= maxAllowedStep) {
      setCurrentStep(stepNum);
    }
  }, [maxAllowedStep]);

  // ─── STEP 1 HANDLER: Save Profile ───
  const handleSaveProfile = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = profileName.trim();
    if (!cleanName || cleanName.startsWith("Customer (") || cleanName.toLowerCase() === "customer") {
      setProfileError("Please enter your actual full name to continue.");
      return;
    }
    if (cleanName.length < 2) {
      setProfileError("Full name must be at least 2 characters long.");
      return;
    }

    const cleanWhatsapp = profileWhatsapp.trim();
    if (!cleanWhatsapp) {
      setProfileError("Please enter your WhatsApp number for delivery notifications.");
      return;
    }
    const cleanWhatsappDigits = cleanWhatsapp.replace(/\D/g, "");
    if (cleanWhatsappDigits.length < 10) {
      setProfileError("Please enter a valid 10-digit WhatsApp number.");
      return;
    }

    const cleanEmail = profileEmail.trim();
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setProfileError("Please enter a valid email address (e.g. name@domain.com) or leave it blank.");
      return;
    }

    setProfileSaving(true);
    setProfileError(null);

    try {
      const data = await onboardingApi.updateProfile({
        name: cleanName,
        email: cleanEmail || undefined,
        whatsappNumber: cleanWhatsapp,
        avatarUrl: profileAvatar,
        gender: profileGender || undefined,
        dob: profileDob.trim() || undefined,
      });

      if (!data.success) {
        setProfileError(data.error || "Failed to update profile. Please try again.");
        return;
      }

      // Optimistically advance step immediately without waiting for refreshUser network cascade
      setMaxAllowedStep((prev) => Math.max(prev, 2) as StepKey);
      setCurrentStep(2);
      void refreshUser().catch(() => {});
    } catch {
      setProfileError("Network error while updating profile. Please try again.");
    } finally {
      setProfileSaving(false);
    }
  }, [
    profileName,
    profileWhatsapp,
    profileEmail,
    profileAvatar,
    profileGender,
    profileDob,
    refreshUser,
  ]);

  // ─── STEP 2 HANDLER: Address Saved (Immediate Transition to Step 3 Plan) ───
  const handleSaveVerifiedAddress = useCallback((createdAddr?: CustomerAddress) => {
    if (createdAddr) {
      setAddressDraft({
        houseNumber: createdAddr.houseNumber || "",
        buildingName: createdAddr.buildingName || "",
        streetName: createdAddr.streetName || "",
        landmark: createdAddr.landmark || "",
        fullName: createdAddr.fullName || "",
        mobile: createdAddr.mobile || "",
        addressType: "Home",
      });
      setSavedAddress({
        id: createdAddr.id,
        userId: createdAddr.userId,
        fullName: createdAddr.fullName,
        phone: createdAddr.mobile,
        street: `${createdAddr.houseNumber}, ${
          createdAddr.buildingName ? createdAddr.buildingName + ", " : ""
        }${createdAddr.streetName || ""}`.trim(),
        locality: createdAddr.area || selectedAreaName || "Area",
        landmark: createdAddr.landmark,
        city: createdAddr.city || selectedCityName || "City",
        pincode: createdAddr.pincode || selectedAreaPincode || "",
        isDefault: true,
        isServiceable: true,
        createdAt: createdAddr.createdAt || new Date().toISOString(),
      });
    }
    setMaxAllowedStep((prev) => Math.max(prev, 3) as StepKey);
    setCurrentStep(3);
    trackCompleteRegistrationOnce(createdAddr?.userId || user?.id);
    void refreshUser().catch(() => {});
  }, [selectedAreaName, selectedCityName, selectedAreaPincode, refreshUser, user?.id]);

  // Helper to load wallet balance
  const reloadWallet = useCallback(async () => {
    if (!tokenStorage.getAccessToken() && !tokenStorage.getRefreshToken()) {
      setWalletBalancePaise(0);
      return;
    }
    setWalletLoading(true);
    try {
      const summary = await walletApi.getWallet();
      setWalletBalancePaise(summary.balancePaise || 0);
      setWalletAutoCredit(summary.autoCreditEnabled ?? false);
    } catch (err) {
      console.warn("Could not load wallet balance:", err);
      setWalletBalancePaise(0);
    } finally {
      setWalletLoading(false);
    }
  }, []);

  // ─── STEP 3 HANDLER: Select Plan → Build Quote → Advance to Payment (Step 4) ───
  const handleCompletePlanSelection = useCallback(async (
    plan: PlanDefinition,
    existingQuote?: PlanQuote | null
  ) => {
    if (!savedAddress) {
      setCurrentStep(2);
      return;
    }

    setSelectedPlanId(plan.id);
    setPlanSubmitting(true);
    setPlanError(null);

    try {
      let quotePromise: Promise<PlanQuote | null>;

      // Check if existing quote is valid and fresh (expires in > 30s)
      const isQuoteFresh = Boolean(
        existingQuote &&
        existingQuote.quoteId &&
        (!existingQuote.expiresAt || new Date(existingQuote.expiresAt).getTime() > Date.now() + 30000)
      );

      if (isQuoteFresh) {
        quotePromise = Promise.resolve(existingQuote!);
      } else if (plan.id === "trial") {
        quotePromise = plansApi.createTrialQuote(1);
      } else if (plan.id === "single") {
        quotePromise = plansApi.createBuyOnceQuote(1);
      } else {
        let draft = null;
        try {
          const raw =
            typeof window !== "undefined"
              ? localStorage.getItem("pf_subscription_draft_v2") ||
                localStorage.getItem("pf_subscription_draft")
              : null;
          if (raw) draft = JSON.parse(raw);
        } catch {}

        const freq = draft?.frequency === "alternate" ? "ALTERNATE_DAYS" : "DAILY";
        const mode = (freq === "DAILY" && draft?.mode === "pattern") ? "ALTERNATING" : "FIXED";

        quotePromise = plansApi.createMonthlyQuote({
          frequency: freq,
          quantityMode: mode,
          quantity: mode === "FIXED" ? (draft?.fixedLitres || 1) : undefined,
          quantityA: mode === "ALTERNATING" ? (draft?.day1Litres || 1) : undefined,
          quantityB: mode === "ALTERNATING" ? (draft?.day2Litres || 2) : undefined,
        });
      }

      const quote = await quotePromise;

      if (!quote) {
        throw new Error("Could not calculate pricing quote for the selected plan.");
      }

      setPendingQuote(quote);
      setPendingPlan(plan);
      trackInitiateCheckout({
        contentIds: [quote.quoteId],
        contentName: plan.name,
        valueRupees: quote.totalSellingAmount / 100,
        numItems: 1,
        contentType: "product",
      });

      if (typeof window !== "undefined") {
        const checkoutPayload = {
          quoteId: quote.quoteId,
          planName: plan.name,
          amountRupees: (quote.totalSellingAmount / 100).toFixed(2),
        };
        window.sessionStorage.setItem("purety_pending_plan_checkout", JSON.stringify(checkoutPayload));
        window.localStorage.setItem("purety_pending_plan_checkout", JSON.stringify(checkoutPayload));
      }

      setMaxAllowedStep((prev) => Math.max(prev, 4) as StepKey);
      setCurrentStep(4);
      void reloadWallet();
    } catch (err: any) {
      const msg = err?.data?.message || err?.message || "Failed to proceed with selected plan.";
      setPlanError(Array.isArray(msg) ? msg.join(", ") : String(msg));
    } finally {
      setPlanSubmitting(false);
    }
  }, [savedAddress, reloadWallet]);

  // Redirect to Order Confirmation using the backend-authoritative confirm response
  const recordAndRedirectConfirmedOrder = useCallback(async (
    method: "WALLET" | "CASH",
    confirmResult?: {
      selectionId?: string;
      status?: "PENDING_APPROVAL" | "CONFIRMED" | "PENDING_PAYMENT" | string;
      paidAmountPaise?: number;
      expectedTotalPaise?: number;
      cashCollectionId?: string;
    }
  ) => {
    if (!pendingPlan || !pendingQuote) return;

    const selectionId = confirmResult?.selectionId || "";
    const status = confirmResult?.status || "PENDING_APPROVAL";
    // The plan's quoted total, shown for reference. A per-delivery plan debits
    // nothing at purchase, so `paidAmountPaise` (0) is not what is displayed.
    const amountRupees = (
      (confirmResult?.expectedTotalPaise ?? pendingQuote.totalSellingAmount) / 100
    ).toFixed(2);

    try {
      window.localStorage.removeItem("pf_onboarding_pending_quote");
      window.localStorage.setItem("pf_onboarding_completed", "true");
    } catch {}

    void refreshUser().catch(() => {});

    const params = new URLSearchParams({
      selectionId,
      plan: pendingPlan.name,
      amount: amountRupees,
      method,
      status,
    });
    if (confirmResult?.cashCollectionId) {
      params.set("cashCollectionId", confirmResult.cashCollectionId);
    }
    router.push(`/order-confirmation?${params.toString()}`);
  }, [pendingPlan, pendingQuote, refreshUser, router]);

  // ─── STEP 4 HANDLERS: Payment Methods ───
  const handlePayFromWallet = useCallback(async () => {
    if (!pendingQuote || !pendingPlan) return;
    setPaymentSubmitting(true);
    setPaymentError(null);
    setPaymentNotice(null);

    try {
      const confirmRes = await plansApi.confirmPlanQuote({
        quoteId: pendingQuote.quoteId,
        paymentMethod: "WALLET",
      });

      await recordAndRedirectConfirmedOrder("WALLET", confirmRes);
    } catch (err: any) {
      const msg =
        err?.data?.message ||
        err?.message ||
        "Wallet payment failed. Please recharge or choose another payment method.";
      setPaymentError(Array.isArray(msg) ? msg.join(", ") : String(msg));
    } finally {
      setPaymentSubmitting(false);
    }
  }, [pendingQuote, pendingPlan, recordAndRedirectConfirmedOrder]);

  const handlePayOnline = useCallback(async () => {
    if (!pendingQuote || !pendingPlan) return;
    setPaymentSubmitting(true);
    setPaymentError(null);
    setPaymentNotice(null);

    const shortfall = Math.max(pendingQuote.totalSellingAmount - walletBalancePaise, 0);
    if (shortfall === 0) {
      return handlePayFromWallet();
    }

    try {
      if (typeof window !== "undefined") {
        const checkoutPayload = {
          quoteId: pendingQuote.quoteId,
          planName: pendingPlan.name,
          amountRupees: (pendingQuote.totalSellingAmount / 100).toFixed(2),
        };
        window.sessionStorage.setItem("purety_pending_plan_checkout", JSON.stringify(checkoutPayload));
        window.localStorage.setItem("purety_pending_plan_checkout", JSON.stringify(checkoutPayload));
      }

      const res = await paymentsApi.initiateOnlineTopup(shortfall, {
        autoRedirect: true,
        quoteId: pendingQuote.quoteId,
      });

      if (!res.checkout) {
        setPaymentNotice("Payment initialized. Redirecting to payment gateway...");
      }
    } catch (err: any) {
      const msg =
        err?.data?.message ||
        err?.message ||
        "Could not connect to payment gateway. Please check your connection or choose Cash.";
      setPaymentError(Array.isArray(msg) ? msg.join(", ") : String(msg));
      setPaymentSubmitting(false);
    }
  }, [pendingQuote, pendingPlan, walletBalancePaise, handlePayFromWallet]);

  const handlePayCash = useCallback(async () => {
    if (!pendingQuote || !pendingPlan) return;
    setPaymentSubmitting(true);
    setPaymentError(null);
    setPaymentNotice(null);

    try {
      const confirmRes = await plansApi.confirmPlanQuote({
        quoteId: pendingQuote.quoteId,
        paymentMethod: "CASH",
      });

      await recordAndRedirectConfirmedOrder("CASH", confirmRes);
    } catch (err: any) {
      const msg = err?.data?.message || err?.message || "Cash request could not be registered.";
      const strMsg = Array.isArray(msg) ? msg.join(", ") : String(msg);
      if (strMsg.includes("Quote is no longer pending")) {
        await recordAndRedirectConfirmedOrder("CASH", {
          selectionId: "",
          status: "PENDING_APPROVAL",
        });
        return;
      }
      setPaymentError(strMsg);
    } finally {
      setPaymentSubmitting(false);
    }
  }, [pendingQuote, pendingPlan, recordAndRedirectConfirmedOrder]);

  const handleCancelPendingQuote = useCallback(() => {
    setPendingQuote(null);
    setPendingPlan(null);
    setPaymentError(null);
    setPaymentNotice(null);
    setCurrentStep(3);
  }, []);

  return {
    user,
    refreshUser,
    authLoading,
    initialLoading,
    currentStep,
    maxAllowedStep,
    handleGoToStep,
    // Step 1: Profile
    profileName,
    setProfileName,
    profileWhatsapp,
    setProfileWhatsapp,
    profileEmail,
    setProfileEmail,
    profileAvatar,
    setProfileAvatar,
    profileGender,
    setProfileGender,
    profileDob,
    setProfileDob,
    profileSaving,
    profileError,
    setProfileError,
    handleSaveProfile,
    // Step 2: Delivery Address & Service Area
    selectedStateId,
    setSelectedStateId,
    selectedCityId,
    setSelectedCityId,
    selectedAreaId,
    setSelectedAreaId,
    selectedAreaPincode,
    setSelectedAreaPincode,
    selectedAreaName,
    setSelectedAreaName,
    selectedCityName,
    setSelectedCityName,
    coords,
    setCoords,
    savedAddress,
    addressDraft,
    setAddressDraft,
    handleSaveVerifiedAddress,
    // Step 3: Plan
    selectedPlanId,
    setSelectedPlanId,
    planSubmitting,
    planError,
    handleCompletePlanSelection,
    // Step 4: Payment
    pendingQuote,
    pendingPlan,
    walletBalancePaise,
    walletAutoCredit,
    walletLoading,
    paymentSubmitting,
    paymentError,
    paymentNotice,
    reloadWallet,
    handlePayFromWallet,
    handlePayOnline,
    handlePayCash,
    handleCancelPendingQuote,
  };
}
