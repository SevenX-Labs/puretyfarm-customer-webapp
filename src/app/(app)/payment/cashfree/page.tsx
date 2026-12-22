"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { Loader2, AlertTriangle, ShieldCheck } from "lucide-react";

declare global {
  interface Window {
    Cashfree?: (options: { mode: "sandbox" | "production" }) => {
      checkout: (options: {
        paymentSessionId: string;
        redirectTarget?: "_self" | "_blank" | "_modal";
      }) => Promise<{ error?: { message?: string } } | void>;
    };
  }
}

const CASHFREE_SDK_URL = "https://sdk.cashfree.com/js/v3/cashfree.js";

function loadCashfreeSdk(): Promise<void> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined") {
      reject(new Error("Browser environment required"));
      return;
    }
    if (typeof window.Cashfree === "function") {
      resolve();
      return;
    }
    const existing = document.querySelector<HTMLScriptElement>(
      `script[src="${CASHFREE_SDK_URL}"]`
    );
    if (existing) {
      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener(
        "error",
        () => reject(new Error("Failed to load Cashfree checkout SDK")),
        { once: true }
      );
      return;
    }
    const script = document.createElement("script");
    script.src = CASHFREE_SDK_URL;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () =>
      reject(new Error("Failed to load Cashfree checkout SDK"));
    document.head.appendChild(script);
  });
}

function CashfreeCheckoutLauncher() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const sessionId = searchParams.get("sessionId") || "";
  const rawMode = (searchParams.get("mode") || "production").toLowerCase();
  const mode: "sandbox" | "production" =
    rawMode === "sandbox" ? "sandbox" : "production";

  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!sessionId) {
      setError("Missing payment session ID. Please return and try again.");
      return;
    }

    let cancelled = false;

    (async () => {
      try {
        await loadCashfreeSdk();
        if (cancelled) return;
        if (typeof window.Cashfree !== "function") {
          throw new Error("Cashfree checkout could not be initialized.");
        }
        const cashfree = window.Cashfree({ mode });
        const result = await cashfree.checkout({
          paymentSessionId: sessionId,
          redirectTarget: "_self",
        });
        if (!cancelled && result && result.error?.message) {
          setError(result.error.message);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "Could not open Cashfree checkout. Please try again."
          );
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [sessionId, mode]);

  return (
    <div className="min-h-[60vh] flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md rounded-2xl border border-[#e7d8c5] bg-[#fffdf8] p-6 text-center shadow-sm space-y-4">
        {error ? (
          <>
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-50 text-red-600">
              <AlertTriangle className="h-6 w-6" />
            </div>
            <h1 className="text-lg font-bold text-[#24130f]">
              Unable to open Cashfree Checkout
            </h1>
            <p className="text-sm text-[#715e50]">{error}</p>
            <button
              type="button"
              onClick={() => router.back()}
              className="mt-2 inline-flex items-center justify-center rounded-xl bg-[#5C1B13] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#47140e] cursor-pointer"
            >
              Go Back
            </button>
          </>
        ) : (
          <>
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#faf7f2] text-[#5C1B13]">
              <Loader2 className="h-6 w-6 animate-spin" />
            </div>
            <h1 className="text-lg font-bold text-[#24130f]">
              Opening Secure Cashfree Checkout...
            </h1>
            <p className="text-sm text-[#715e50]">
              Please wait while we redirect you to complete your payment. Do not close this window.
            </p>
            <div className="flex items-center justify-center gap-1.5 text-xs font-medium text-[#715e50]">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              <span>256-bit encrypted Cashfree Payment Gateway</span>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default function CashfreeCheckoutPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-[60vh] flex items-center justify-center">
          <Loader2 className="h-6 w-6 animate-spin text-[#5C1B13]" />
        </div>
      }
    >
      <CashfreeCheckoutLauncher />
    </Suspense>
  );
}
