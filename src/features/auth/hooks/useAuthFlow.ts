"use client";

import { useState, useRef, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { authApi } from "../api/authApi";
import { AuthStep, VerifyOtpResponse } from "../types";

function hasPlaceholderUserName(name?: string | null): boolean {
  if (!name) return true;
  const trimmed = name.trim();
  const lower = trimmed.toLowerCase();
  return (
    trimmed.length === 0 ||
    trimmed.startsWith("Customer (") ||
    lower === "customer" ||
    lower === "customer user"
  );
}

function sanitizePostAuthRedirect(redirectUrl: string): string {
  if (!redirectUrl || !redirectUrl.startsWith("/") || redirectUrl.startsWith("//")) {
    return "/account";
  }
  if (redirectUrl.startsWith("/auth") || redirectUrl.startsWith("/login")) {
    return "/account";
  }
  if (redirectUrl.startsWith("/onboarding")) {
    // Allow explicit plan purchase intents (e.g. /onboarding?step=3&plan=trial),
    // but route generic onboarding redirects to /account for existing users.
    return redirectUrl.includes("plan=") ? redirectUrl : "/account";
  }
  return redirectUrl;
}

function resolvePostAuthDestination(
  u: { name?: string | null; onboardingStep?: string } | null | undefined,
  redirectUrl: string,
  verifyMeta?: Pick<VerifyOtpResponse, "isNewUser" | "onboardingStep">
): string {
  const authoritativeStep = verifyMeta?.onboardingStep || u?.onboardingStep;

  if (verifyMeta?.isNewUser === true || authoritativeStep === "profile_pending") {
    return "/onboarding?step=1";
  }
  if (authoritativeStep === "location_pending") {
    return "/onboarding?step=2";
  }
  if (authoritativeStep === "plan_pending") {
    return "/dashboard";
  }
  if (authoritativeStep === "complete") {
    return sanitizePostAuthRedirect(redirectUrl);
  }

  // Fallback only when onboardingStep is absent on both verify response and user:
  // only route to onboarding if user object explicitly shows a placeholder name.
  if (u && hasPlaceholderUserName(u.name)) {
    return "/onboarding?step=1";
  }

  return sanitizePostAuthRedirect(redirectUrl);
}

export function useAuthFlow() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectUrl = searchParams.get("redirect") || "/dashboard";
  const { isLoggedIn, user, status, refreshUser } = useAuth();
  const authStatus = status;

  const [step, setStep] = useState<AuthStep>("phone");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [otpValues, setOtpValues] = useState<string[]>(["", "", "", "", "", ""]);
  const [name, setName] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [email, setEmail] = useState("");

  const [loading, setLoading] = useState(false);
  const isSubmittingRef = useRef(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [countdown, setCountdown] = useState(0);

  // Prefetch destinations for instant routing
  useEffect(() => {
    router.prefetch("/account");
    router.prefetch("/dashboard");
  }, [router]);

  // Route existing sessions: only after session is confirmed authenticated
  useEffect(() => {
    if (status === "authenticated" && user && step === "phone") {
      const dest = resolvePostAuthDestination(user, redirectUrl);
      router.replace(dest);
    }
  }, [status, user, step, redirectUrl, router]);

  // References for OTP inputs
  const otpInputRefs = useRef<(HTMLInputElement | null)[]>([]);

  // Resend countdown timer
  useEffect(() => {
    if (countdown <= 0) return;
    const interval = setInterval(() => {
      setCountdown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, [countdown]);

  // Focus first OTP input when entering OTP step
  useEffect(() => {
    if (step === "otp") {
      setTimeout(() => {
        otpInputRefs.current[0]?.focus();
      }, 150);
    }
  }, [step]);

  // Handle phone input change
  const handlePhoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value.replace(/\D/g, "");
    if (raw.length <= 10) {
      setPhoneNumber(raw);
      setErrorMessage(null);
    }
  };

  const redirectLoggedInUser = () => {
    router.replace(resolvePostAuthDestination(user, redirectUrl));
  };

  // Step 1: Send OTP
  const handleSendOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (isLoggedIn) {
      redirectLoggedInUser();
      return;
    }
    if (phoneNumber.length !== 10) {
      setErrorMessage("Please enter a valid 10-digit Indian mobile number.");
      return;
    }
    if (loading || isSubmittingRef.current || countdown > 0) {
      return;
    }

    isSubmittingRef.current = true;
    setLoading(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const data = await authApi.sendOtp({
        mobile: phoneNumber,
        phone: phoneNumber,
      });

      if (!data.success) {
        setErrorMessage(data.error || data.message || "Failed to send verification code.");
        if (data.remainingCooldown) {
          setCountdown(data.remainingCooldown);
        }
        return;
      }

      setCountdown(data.cooldownSeconds || 60);
      setSuccessMessage("OTP sent successfully to your mobile number.");
      setStep("otp");
      setOtpValues(["", "", "", "", "", ""]);
    } catch (err: unknown) {
      const errorMsg =
        err instanceof Error
          ? err.message
          : "Network error. Please check your connection and try again.";
      setErrorMessage(errorMsg);
    } finally {
      setLoading(false);
      isSubmittingRef.current = false;
    }
  };

  // Step 2: Auto-verify function
  const triggerVerifyOtp = async (codeToVerify?: string) => {
    if (isLoggedIn) {
      redirectLoggedInUser();
      return;
    }
    if (loading || isSubmittingRef.current) return;
    const code = (codeToVerify || otpValues.join("")).trim();
    if (code.length !== 6) {
      return;
    }

    isSubmittingRef.current = true;
    setLoading(true);
    setErrorMessage(null);

    try {
      const data = await authApi.verifyOtp({
        mobile: phoneNumber,
        otp: code,
        phone: phoneNumber,
        code,
      });

      if (!data.success) {
        setErrorMessage(data.error || data.message || "Invalid verification code.");
        setOtpValues(["", "", "", "", "", ""]);
        setTimeout(() => {
          otpInputRefs.current[0]?.focus();
        }, 120);
        return;
      }

      // Await the authoritative user/profile state cleanly (no 3s fallback to onboarding).
      setSuccessMessage("Verified! Loading your account...");
      let refreshedUser = null;
      try {
        refreshedUser = await refreshUser();
      } catch {
        refreshedUser = null;
      }

      const targetUrl = resolvePostAuthDestination(
        refreshedUser || data.user,
        redirectUrl,
        {
          isNewUser: data.isNewUser,
          onboardingStep: data.onboardingStep,
        }
      );

      setSuccessMessage("Authentication successful! Redirecting...");
      router.replace(targetUrl);
    } catch (err: unknown) {
      const errorMsg =
        err instanceof Error ? err.message : "Verification failed. Please check your connection.";
      setErrorMessage(errorMsg);
      setOtpValues(["", "", "", "", "", ""]);
      setTimeout(() => {
        otpInputRefs.current[0]?.focus();
      }, 120);
    } finally {
      setLoading(false);
      isSubmittingRef.current = false;
    }
  };

  // Step 2: Automatic trigger whenever all 6 digits are filled
  useEffect(() => {
    if (step === "otp" && !loading && !isSubmittingRef.current) {
      const fullCode = otpValues.join("");
      if (fullCode.length === 6 && otpValues.every((d) => d.trim() !== "")) {
        void triggerVerifyOtp(fullCode);
      }
    }
  }, [otpValues, step, loading]);

  // Step 2: OTP input handlers
  const handleOtpDigitChange = (index: number, val: string) => {
    const numeric = val.replace(/\D/g, "");
    if (!numeric) {
      const next = [...otpValues];
      next[index] = "";
      setOtpValues(next);
      return;
    }

    if (numeric.length > 1) {
      // Handles autofill or multi-digit paste directly in input
      const next = [...otpValues];
      for (let i = 0; i < numeric.length && index + i < 6; i++) {
        next[index + i] = numeric[i];
      }
      setOtpValues(next);
      setErrorMessage(null);
      const nextFocus = Math.min(index + numeric.length, 5);
      otpInputRefs.current[nextFocus]?.focus();
      return;
    }

    const char = numeric.slice(-1);
    const next = [...otpValues];
    next[index] = char;
    setOtpValues(next);
    setErrorMessage(null);

    if (index < 5) {
      otpInputRefs.current[index + 1]?.focus();
    }
  };

  const handleOtpKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace") {
      if (!otpValues[index] && index > 0) {
        otpInputRefs.current[index - 1]?.focus();
      }
    } else if (e.key === "ArrowLeft" && index > 0) {
      otpInputRefs.current[index - 1]?.focus();
    } else if (e.key === "ArrowRight" && index < 5) {
      otpInputRefs.current[index + 1]?.focus();
    }
  };

  const handleOtpPaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
    if (!pasted) return;

    const next = [...otpValues];
    for (let i = 0; i < 6; i++) {
      next[i] = pasted[i] || "";
    }
    setOtpValues(next);
    setErrorMessage(null);

    const targetFocus = Math.min(pasted.length, 5);
    otpInputRefs.current[targetFocus]?.focus();
  };

  // Step 2: Manual Verify OTP (fallback on button click / enter key)
  const handleVerifyOtp = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    await triggerVerifyOtp();
  };

  // Step 3: Complete Onboarding Profile
  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoggedIn && user?.onboardingStep !== "profile_pending") {
      router.replace("/account");
      return;
    }
    if (!name.trim()) {
      setErrorMessage("Please enter your full name.");
      return;
    }

    setLoading(true);
    setErrorMessage(null);

    try {
      const data = await authApi.updateProfile({
        name: name.trim(),
        email: email.trim() || undefined,
        whatsappNumber: whatsapp.trim() || phoneNumber,
      });

      if (!data.success) {
        setErrorMessage(data.error || data.message || "Failed to save profile.");
        return;
      }

      await refreshUser();
      setSuccessMessage("Profile saved! Continuing to address...");
      setTimeout(() => {
        router.replace("/onboarding?step=2");
      }, 500);
    } catch (err: unknown) {
      const errorMsg =
        err instanceof Error ? err.message : "Error updating profile. Please try again.";
      setErrorMessage(errorMsg);
    } finally {
      setLoading(false);
    }
  };

  return {
    step,
    setStep,
    phoneNumber,
    otpValues,
    name,
    setName,
    whatsapp,
    setWhatsapp,
    email,
    setEmail,
    loading,
    errorMessage,
    setErrorMessage,
    successMessage,
    setSuccessMessage,
    countdown,
    otpInputRefs,
    handlePhoneChange,
    handleSendOtp,
    handleOtpDigitChange,
    handleOtpKeyDown,
    handleOtpPaste,
    handleVerifyOtp,
    handleSaveProfile,
    authStatus,
  };
}
