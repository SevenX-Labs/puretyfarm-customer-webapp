"use client";

import React, { useState, useEffect, useRef, useCallback, KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import {
  Sparkles,
  X,
  Check,
  CheckCircle2,
  AlertCircle,
  CreditCard,
  Banknote,
  RefreshCw,
  ExternalLink,
  ArrowRight,
} from "lucide-react";
import {
  FrequencyRadioGroup,
  ModeSegmentedControl,
  QuantityStepper,
  PricingSummary,
  useSubscriptionDraft,
} from "@/features/subscription";
import {
  plansApi,
  OrderCutoffPolicy,
} from "@/features/plans/api/plansApi";
import { paymentsApi } from "@/features/payments/api/paymentsApi";
import { walletApi } from "@/features/wallet/api/walletApi";
import { CustomerWallet } from "@/features/wallet/types";
import { formatDeliveryWindow } from "@/features/dashboard/utils";
import {
  trackInitiateCheckout,
  trackPurchaseOnce,
  trackSubscribeOnce,
} from "@/lib/analytics/metaPixel";

export interface MonthlyUpgradeModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  isMonthlyActive?: boolean;
  deliveryStartTime?: string | null;
  deliveryEndTime?: string | null;
  orderCutoff?: OrderCutoffPolicy | null;
}

export function MonthlyUpgradeModal({
  isOpen,
  onClose,
  onSuccess,
  isMonthlyActive = false,
  deliveryStartTime,
  deliveryEndTime,
  orderCutoff = null,
}: MonthlyUpgradeModalProps) {
  const [mounted, setMounted] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<"WALLET" | "CASH">("WALLET");
  const [wallet, setWallet] = useState<CustomerWallet | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Hook encapsulates frequency, mode, volume steppers, debounced quote fetch and pricing calculation
  const {
    frequency,
    mode,
    fixedLitres,
    day1Litres,
    day2Litres,
    pricingResult,
    schedulePreview,
    serverQuote,
    isQuoteLoading,
    quoteError,
    retryQuote,
    setFrequency,
    setMode,
    setFixedLitres,
    setDay1Litres,
    setDay2Litres,
  } = useSubscriptionDraft();

  // Load wallet balance on mount and whenever window regains focus (e.g. user returns from top-up tab)
  const refreshWallet = useCallback(() => {
    walletApi.getWallet().then(setWallet).catch(() => null);
  }, []);

  useEffect(() => {
    if (isOpen) {
      refreshWallet();
      window.addEventListener("focus", refreshWallet);
      return () => window.removeEventListener("focus", refreshWallet);
    }
  }, [isOpen, refreshWallet]);

  // Lock body scroll when modal is open
  useEffect(() => {
    if (!isOpen) return;
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = originalOverflow;
    };
  }, [isOpen]);

  // Handle Escape key
  const handleKeyDown = useCallback(
    (e: KeyboardEvent<HTMLDivElement>) => {
      if (e.key === "Escape" && !submitting) {
        onClose();
      }
    },
    [submitting, onClose]
  );

  const resolvedDeliveryWindow = formatDeliveryWindow(deliveryStartTime, deliveryEndTime);

  const walletBalanceRupees = wallet ? wallet.balancePaise / 100 : 0;
  const shortfallRupees = Math.max(0, Math.ceil(pricingResult.totalPrice - walletBalanceRupees));
  const isWalletLow =
    paymentMethod === "WALLET" &&
    wallet !== null &&
    shortfallRupees > 0;

  const handleConfirm = async () => {
    if (submitting || isQuoteLoading || !serverQuote || !pricingResult.isValid) return;

    setSubmitting(true);
    setError(null);
    setSuccess(null);

    trackInitiateCheckout({
      contentIds: [serverQuote.quoteId],
      contentName: "Monthly Subscription",
      valueRupees: pricingResult.totalPrice,
      numItems: 1,
      contentType: "product",
    });

    try {
      // If paying via wallet and wallet balance is lower than plan total, route to payment gateway checkout
      if (paymentMethod === "WALLET" && shortfallRupees > 0) {
        if (typeof window !== "undefined") {
          const checkoutPayload = {
            quoteId: serverQuote.quoteId,
            planName: "Monthly Subscription",
            amountRupees: pricingResult.totalPrice.toFixed(2),
          };
          window.sessionStorage.setItem("purety_pending_plan_checkout", JSON.stringify(checkoutPayload));
          window.localStorage.setItem("purety_pending_plan_checkout", JSON.stringify(checkoutPayload));
        }

        const shortfallPaise = Math.round(shortfallRupees * 100);
        const res = await paymentsApi.initiateOnlineTopup(shortfallPaise, {
          autoRedirect: true,
          quoteId: serverQuote.quoteId,
        });

        if (!res.checkout) {
          setSuccess("Payment initialized. Redirecting to payment gateway...");
        }
        return;
      }

      const res = await plansApi.confirmPlanQuote({
        quoteId: serverQuote.quoteId,
        paymentMethod,
      });

      if (res.status === "CONFIRMED" || res.selectionId) {
        const dedupeKey = res.selectionId || serverQuote.quoteId;
        trackPurchaseOnce(dedupeKey, {
          valueRupees: pricingResult.totalPrice,
          contentIds: [dedupeKey],
          contentName: "Monthly Subscription",
          numItems: 1,
          contentType: "product",
        });
        trackSubscribeOnce(dedupeKey, {
          valueRupees: pricingResult.totalPrice,
          contentIds: [dedupeKey],
          contentName: "Monthly Subscription",
        });

        setSuccess(
          paymentMethod === "CASH"
            ? "Monthly plan registered! Doorstep cash collection has been requested and is awaiting verification."
            : res.status === "PENDING_APPROVAL"
            ? "Monthly plan confirmed. Deliveries will be charged per delivery from your wallet."
            : "Successfully upgraded to Monthly Subscription!"
        );
        setTimeout(() => {
          onClose();
          onSuccess();
        }, 1200);
      } else {
        setError(
          res.message ||
            "Failed to confirm plan. Please check wallet balance or choose Doorstep Cash."
        );
      }
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : "Failed to confirm upgrade. Please check your connection and try again.";
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  if (!isOpen || !mounted) return null;

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="upgrade-modal-title"
      onKeyDown={handleKeyDown}
      className="fixed inset-0 z-[100] flex justify-end overflow-hidden"
    >
      {/* Backdrop overlay */}
      <div
        onClick={() => !submitting && onClose()}
        className="fixed inset-0 bg-black/50 backdrop-blur-xs transition-opacity animate-in fade-in duration-200"
        aria-hidden="true"
      />

      {/* Drawer Panel: Slide-over on Desktop (full height) & Bottom-Sheet on Mobile */}
      <div
        onClick={(e) => e.stopPropagation()}
        className={`
          relative z-50 bg-white border-[#E8DFD4] shadow-2xl flex flex-col outline-none w-full
          animate-in duration-200
          bottom-0 left-0 right-0 h-[92vh] max-h-[92vh] rounded-t-3xl border-t mt-auto overflow-hidden slide-in-from-bottom
          sm:bottom-auto sm:left-auto sm:right-0 sm:top-0 sm:h-screen sm:max-h-screen sm:w-[540px] sm:max-w-[100vw] sm:rounded-none sm:border-l sm:border-t-0 sm:slide-in-from-right sm:slide-in-from-bottom-0
        `}
      >
        {/* Sticky Header */}
        <div className="px-5 py-4 sm:px-6 sm:py-5 border-b border-[#E8DFD4] flex items-center justify-between gap-3 bg-[#FFFDF7] shrink-0">
          <div className="min-w-0">
            <span className="text-[10px] font-bold text-[#5C1B13] uppercase tracking-wider block">
              PuretyFarm Monthly Plan
            </span>
            <h2
              id="upgrade-modal-title"
              className="text-base sm:text-lg font-bold text-[#1A1008] flex items-center gap-2 truncate mt-0.5"
            >
              <Sparkles size={16} className="text-[#5C1B13] shrink-0" />
              <span>{isMonthlyActive ? "Modify Monthly Subscription" : "Upgrade to Monthly Plan"}</span>
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close upgrade modal"
            className="w-9 h-9 rounded-xl border border-[#E8DFD4] flex items-center justify-center text-[#1A1008] hover:bg-[#FAF3EA] transition-colors cursor-pointer shrink-0 disabled:opacity-50"
          >
            <X size={18} />
          </button>
        </div>

        {/* Scrollable Body - Smooth 2-finger / Mouse Wheel Scrolling */}
        <div
          ref={scrollContainerRef}
          tabIndex={0}
          className="px-5 py-5 sm:px-6 sm:py-6 pb-12 sm:pb-14 overflow-y-auto min-h-0 flex-1 custom-scrollbar space-y-6 overscroll-contain focus:outline-none"
          style={{ WebkitOverflowScrolling: "touch", touchAction: "pan-y" }}
        >
          {/* Alerts */}
          {success && (
            <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-center gap-2.5">
              <CheckCircle2 size={17} className="text-emerald-600 shrink-0" />
              <span className="font-semibold">{success}</span>
            </div>
          )}

          {error && (
            <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-900 text-xs space-y-2">
              <div className="flex items-center gap-2.5">
                <AlertCircle size={17} className="text-rose-600 shrink-0" />
                <span className="font-medium">{error}</span>
              </div>
              {error.toLowerCase().includes("top up") && (
                <div className="pt-1 flex items-center gap-2">
                  <Link
                    href="/wallet"
                    target="_blank"
                    className="inline-flex items-center gap-1 text-xs font-bold text-[#5C1B13] hover:underline"
                  >
                    <span>Open Wallet Top-Up Page</span>
                    <ExternalLink size={12} />
                  </Link>
                </div>
              )}
            </div>
          )}

          {/* 1. Delivery Frequency */}
          <FrequencyRadioGroup
            value={frequency}
            onChange={setFrequency}
            disabled={submitting}
          />

          {/* 2. Quantity Pattern Mode */}
          <ModeSegmentedControl
            value={mode}
            onChange={setMode}
            day1Litres={day1Litres}
            day2Litres={day2Litres}
            disabled={submitting}
          />

          {/* 3. Quantity Steppers based on mode */}
          <div className="space-y-3">
            <label className="text-xs font-bold text-[#1A1008] uppercase tracking-wider block">
              {mode === "pattern" ? "Delivery Volume by Sequence" : "Daily Delivery Volume"}
            </label>

            {mode === "fixed" ? (
              <QuantityStepper
                label="Delivery Volume"
                sublabel={
                  frequency === "daily"
                    ? "Same litres delivered every single day"
                    : "Same litres delivered every alternate day"
                }
                value={fixedLitres}
                onChange={setFixedLitres}
                showChips={true}
                disabled={submitting}
              />
            ) : (
              <div className="space-y-4">
                <QuantityStepper
                  label="Day 1 Delivery"
                  sublabel={
                    frequency === "daily"
                      ? "Day 1: odd days (1st, 3rd, 5th delivery...)"
                      : "Day 1: 1st, 3rd, 5th... delivery"
                  }
                  value={day1Litres}
                  onChange={setDay1Litres}
                  showChips={true}
                  disabled={submitting}
                />

                <QuantityStepper
                  label="Day 2 Delivery"
                  sublabel={
                    frequency === "daily"
                      ? "Day 2: even days (2nd, 4th, 6th...)"
                      : "Day 2: 2nd, 4th, 6th... delivery"
                  }
                  value={day2Litres}
                  onChange={setDay2Litres}
                  showChips={true}
                  disabled={submitting}
                />
              </div>
            )}
          </div>

          {/* 4. Live Server Pricing Summary & Delivery Schedule Preview */}
          <PricingSummary
            result={pricingResult}
            schedulePreview={schedulePreview}
            isQuoteLoading={isQuoteLoading}
            quoteError={quoteError}
            onRetryQuote={retryQuote}
            deliveryWindow={resolvedDeliveryWindow}
            orderCutoff={orderCutoff}
          />

          {/* 5. Payment Method Selector */}
          <div className="space-y-2.5">
            <label className="text-xs font-bold text-[#1A1008] uppercase tracking-wider block">
              Payment Method
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {/* Prepaid Wallet Option */}
              <div
                onClick={() => !submitting && setPaymentMethod("WALLET")}
                className={
                  "p-3.5 rounded-2xl border text-left transition-all cursor-pointer relative " +
                  (paymentMethod === "WALLET"
                    ? "border-[#5C1B13] bg-[#FAF3EA] ring-2 ring-[#5C1B13]/10"
                    : "border-[#E8DFD4] bg-white hover:border-[#5C1B13]/40")
                }
              >
                <div className="flex items-center justify-between mb-1">
                  <div className="flex items-center gap-2">
                    <CreditCard
                      size={16}
                      className={
                        paymentMethod === "WALLET" ? "text-[#5C1B13]" : "text-[#8C7A6B]"
                      }
                    />
                    <span className="text-xs font-bold text-[#1A1008]">Prepaid Wallet</span>
                  </div>
                  {wallet && (
                    <span
                      className={`text-[10.5px] font-mono font-bold px-2 py-0.5 rounded-full ${
                        isWalletLow
                          ? "bg-rose-100 text-rose-800 border border-rose-200"
                          : "bg-stone-100 text-stone-700"
                      }`}
                    >
                      ₹{walletBalanceRupees.toFixed(0)}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-[#715E50]">
                  Charged per delivery from your wallet. If balance is below plan total, you will be redirected to payment gateway to fund your wallet.
                </p>

                {isWalletLow && (
                  <div className="mt-2.5 pt-2.5 border-t border-rose-200/80 bg-rose-50/70 -mx-3.5 -mb-3.5 p-3 rounded-b-2xl space-y-2">
                    <div className="flex items-start gap-1.5">
                      <AlertCircle size={14} className="shrink-0 text-rose-600 mt-0.5" />
                      <p className="text-[11px] text-rose-900 font-semibold leading-snug">
                        Wallet balance (₹{walletBalanceRupees.toFixed(0)}) is lower than this plan total (₹{pricingResult.totalPrice.toFixed(0)}). Click &ldquo;Pay Online &amp; Upgrade&rdquo; below to complete checkout via Cashfree, or switch to Doorstep Cash:
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setPaymentMethod("CASH");
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-[#D5C7B8] text-[#1A1008] text-[10.5px] font-bold hover:bg-[#FAF8F5] transition-all cursor-pointer"
                      >
                        <Banknote size={11} />
                        <span>Switch to Doorstep Cash</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Doorstep Cash Option */}
              <div
                onClick={() => !submitting && setPaymentMethod("CASH")}
                className={
                  "p-3.5 rounded-2xl border text-left transition-all cursor-pointer " +
                  (paymentMethod === "CASH"
                    ? "border-[#5C1B13] bg-[#FAF3EA] ring-2 ring-[#5C1B13]/10"
                    : "border-[#E8DFD4] bg-white hover:border-[#5C1B13]/40")
                }
              >
                <div className="flex items-center justify-between mb-1">
                  <div className="flex items-center gap-2">
                    <Banknote
                      size={16}
                      className={
                        paymentMethod === "CASH" ? "text-[#5C1B13]" : "text-[#8C7A6B]"
                      }
                    />
                    <span className="text-xs font-bold text-[#1A1008]">Doorstep Cash</span>
                  </div>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
                    Zero Pre-payment
                  </span>
                </div>
                <p className="text-[11px] text-[#715E50]">
                  Add cash to your wallet from the Wallet page. Charged per delivery.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Sticky Footer */}
        <div className="px-5 py-4 sm:px-6 sm:py-4 border-t border-[#E8DFD4] bg-[#FFFDF7] shrink-0 flex items-center justify-between gap-4 shadow-lg z-10">
          <div className="min-w-0">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#715E50] block">
              Monthly Plan Total
            </span>
            {isQuoteLoading ? (
              <div className="h-7 w-24 bg-[#E8DFD4]/70 animate-pulse rounded-md mt-1" />
            ) : (
              <span className="text-2xl sm:text-[26px] font-black text-[#5C1B13] tabular-nums leading-none block mt-1">
                ₹{pricingResult.totalPrice.toLocaleString("en-IN")}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="min-h-[44px] px-4 py-2 rounded-xl border border-[#E8DFD4] text-xs font-bold text-[#3A241C] hover:bg-[#FAF3EA] transition-colors cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>

              <button
                type="button"
                onClick={handleConfirm}
                disabled={
                  submitting ||
                  isQuoteLoading ||
                  !pricingResult.isValid ||
                  !serverQuote ||
                  Boolean(quoteError)
                }
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#5C1B13] hover:bg-[#48150f] text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 cursor-pointer transition-all shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {submitting ? (
                  <>
                    <RefreshCw size={14} className="animate-spin" />
                    <span>
                      {paymentMethod === "WALLET" && shortfallRupees > 0
                        ? "Connecting to Payment Gateway..."
                        : "Confirming Plan..."}
                    </span>
                  </>
                ) : isQuoteLoading ? (
                  <>
                    <RefreshCw size={14} className="animate-spin" />
                    <span>Updating Quote...</span>
                  </>
                ) : paymentMethod === "WALLET" && shortfallRupees > 0 ? (
                  <>
                    <CreditCard size={15} />
                    <span>Pay ₹{shortfallRupees.toLocaleString("en-IN")} Online & Upgrade</span>
                  </>
                ) : paymentMethod === "WALLET" ? (
                  <>
                    <Check size={16} />
                    <span>Confirm Plan (Pay from Wallet)</span>
                  </>
                ) : (
                  <>
                    <Banknote size={16} />
                    <span>Confirm Plan (Doorstep Cash)</span>
                  </>
                )}
              </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
