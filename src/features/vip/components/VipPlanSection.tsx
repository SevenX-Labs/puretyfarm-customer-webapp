"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Crown, CheckCircle2, X, Loader2, Sparkles } from "lucide-react";
import {
  CustomerVipPlan,
  CustomerVipPlansResponse,
  vipPlansApi,
} from "../api/vipPlansApi";
import { trackInitiateCheckout } from "@/lib/analytics/metaPixel";

function formatINR(paise: number): string {
  return `₹${(paise / 100).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;
}

export function VipPlanSection({ compact = false }: { compact?: boolean }) {
  const router = useRouter();
  const [data, setData] = useState<CustomerVipPlansResponse | null>(null);
  const [selectedPlan, setSelectedPlan] = useState<CustomerVipPlan | null>(null);

  // Monthly-identical milk schedule state
  const [frequency, setFrequency] = useState<"DAILY" | "ALTERNATE_DAYS">("DAILY");
  const [quantityMode, setQuantityMode] = useState<"FIXED" | "ALTERNATING">("FIXED");
  const [quantity, setQuantity] = useState<number>(1);
  const [quantityA, setQuantityA] = useState<number>(1);
  const [quantityB, setQuantityB] = useState<number>(2);
  const [paymentMethod, setPaymentMethod] = useState<"WALLET" | "CASH">("WALLET");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    vipPlansApi
      .listPlans()
      .then((res) => {
        if (!cancelled) setData(res);
      })
      .catch(() => {
        // Keep silent if VIP endpoint isn't configured or has no active plans
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!data || !data.plans || data.plans.length === 0) {
    return null;
  }

  const handleOpenPlan = (plan: CustomerVipPlan) => {
    trackInitiateCheckout({
      contentIds: [plan.id],
      contentName: plan.name,
      valueRupees: plan.topupAmountPaise / 100,
      numItems: 1,
    });
    setSelectedPlan(plan);
    setError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPlan) return;
    setSubmitting(true);
    setError(null);

    try {
      const res = await vipPlansApi.enroll(selectedPlan.id, {
        frequency,
        quantityMode,
        quantity: quantityMode === "FIXED" ? quantity : undefined,
        quantityA: quantityMode === "ALTERNATING" ? quantityA : undefined,
        quantityB: quantityMode === "ALTERNATING" ? quantityB : undefined,
        paymentMethod,
      });

      const params = new URLSearchParams({
        selectionId: res.planSelection.selectionId || "",
        plan: selectedPlan.name,
        amount: (selectedPlan.topupAmountPaise / 100).toFixed(2),
        method: paymentMethod,
        status: res.planSelection.status || "PENDING_APPROVAL",
      });
      setSelectedPlan(null);
      router.push(`/order-confirmation?${params.toString()}`);
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : "Could not enroll in VIP Membership Plan. Please try again.";
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <div className={compact ? "mt-3.5 space-y-2.5" : "mt-6 space-y-3"}>
        <div className="flex items-center gap-2">
          <Crown className="h-4 w-4 text-[#B45309] fill-[#FDE68A]" />
          <span className="text-xs font-extrabold uppercase tracking-wider text-[#5C1B13]">
            4th Plan — VIP Membership Plan
          </span>
        </div>

        <div className={compact ? "grid grid-cols-1 gap-2.5" : "grid grid-cols-1 md:grid-cols-2 gap-4"}>
          {data.plans.map((plan) => (
            <div
              key={plan.id}
              className="rounded-2xl border-2 border-[#D4A017] bg-gradient-to-br from-[#FFFDF2] via-[#FFF9E6] to-[#FEF3C7] p-4 shadow-sm flex flex-col justify-between gap-3"
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#5C1B13] text-[#FDE68A] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide">
                      <Sparkles className="h-3 w-3" />
                      VIP Plan
                    </span>
                    <h4 className="text-sm sm:text-base font-extrabold text-[#1A1008] mt-1">
                      {plan.name}
                    </h4>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-lg sm:text-xl font-extrabold text-[#5C1B13]">
                      {formatINR(plan.topupAmountPaise)}
                    </div>
                    {plan.cashbackPaise > 0 && (
                      <div className="text-[11px] font-bold text-emerald-700">
                        + {formatINR(plan.cashbackPaise)} Cashback
                      </div>
                    )}
                  </div>
                </div>

                <ul className="space-y-1 text-xs text-[#4A362B]">
                  {(plan.benefits || []).map((b, i) => (
                    <li key={i} className="flex items-start gap-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 mt-0.5 text-emerald-700" />
                      <span>{b}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <button
                type="button"
                onClick={() => handleOpenPlan(plan)}
                className="w-full rounded-xl bg-[#5C1B13] hover:bg-[#48150F] text-white py-2.5 px-4 text-xs font-bold transition-all cursor-pointer inline-flex items-center justify-center gap-1.5 shadow-sm"
              >
                <Crown className="h-3.5 w-3.5 text-[#FDE68A]" />
                <span>Join VIP Plan &amp; Choose Daily Milk</span>
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Monthly-identical Schedule & Enrollment Modal */}
      {selectedPlan && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
          <div className="relative w-full max-w-md rounded-3xl border border-[#E8DFD4] bg-[#FFFDF8] p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <button
              type="button"
              onClick={() => setSelectedPlan(null)}
              className="absolute right-4 top-4 rounded-full p-1.5 text-[#8C7A6B] hover:bg-[#FAF3EA] cursor-pointer"
              aria-label="Close"
            >
              <X className="h-4 w-4" />
            </button>

            <div>
              <span className="inline-flex items-center gap-1 rounded-full bg-[#FEF3C7] text-[#92400E] px-2.5 py-0.5 text-[10px] font-bold uppercase">
                <Crown className="h-3 w-3" />
                VIP Membership
              </span>
              <h3 className="text-lg font-extrabold text-[#1A1008] mt-1">
                {selectedPlan.name}
              </h3>
              <p className="text-xs text-[#6B584C]">
                Top-up <strong>{formatINR(selectedPlan.topupAmountPaise)}</strong>
                {selectedPlan.cashbackPaise > 0 && (
                  <> &bull; Get <strong className="text-emerald-700">{formatINR(selectedPlan.cashbackPaise)} flat cashback</strong> in wallet</>
                )}
              </p>
            </div>

            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-700">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Frequency (same as Monthly) */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[#1A1008] block">
                  Delivery Frequency
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(["DAILY", "ALTERNATE_DAYS"] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setFrequency(f)}
                      className={`rounded-xl border-2 py-2 text-xs font-bold cursor-pointer transition ${
                        frequency === f
                          ? "border-[#5C1B13] bg-[#5C1B13] text-white"
                          : "border-[#E8DFD4] bg-white text-[#4A362B]"
                      }`}
                    >
                      {f === "DAILY" ? "Daily" : "Alternate Days"}
                    </button>
                  ))}
                </div>
              </div>

              {/* Quantity Mode (same as Monthly) */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[#1A1008] block">
                  Quantity Mode
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(["FIXED", "ALTERNATING"] as const).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setQuantityMode(m)}
                      className={`rounded-xl border-2 py-2 text-xs font-bold cursor-pointer transition ${
                        quantityMode === m
                          ? "border-[#5C1B13] bg-[#5C1B13] text-white"
                          : "border-[#E8DFD4] bg-white text-[#4A362B]"
                      }`}
                    >
                      {m === "FIXED" ? "Fixed Litres" : "Alternating (A/B)"}
                    </button>
                  ))}
                </div>
              </div>

              {/* Quantity Inputs */}
              {quantityMode === "FIXED" ? (
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-[#1A1008] block">
                    Daily Requirement (Litres)
                  </label>
                  <div className="flex gap-2">
                    {[1, 2, 3, 4].map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => setQuantity(q)}
                        className={`flex-1 rounded-xl border-2 py-2 text-xs font-bold cursor-pointer ${
                          quantity === q
                            ? "border-[#5C1B13] bg-[#FEF3C7] text-[#5C1B13]"
                            : "border-[#E8DFD4] bg-white text-[#4A362B]"
                        }`}
                      >
                        {q}L
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-[#1A1008] block">
                      Day A (Litres)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={10}
                      value={quantityA}
                      onChange={(e) => setQuantityA(Math.max(1, Number(e.target.value) || 1))}
                      className="w-full rounded-xl border-2 border-[#E8DFD4] bg-white px-3 py-2 text-sm font-bold"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-bold text-[#1A1008] block">
                      Day B (Litres)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={10}
                      value={quantityB}
                      onChange={(e) => setQuantityB(Math.max(1, Number(e.target.value) || 1))}
                      className="w-full rounded-xl border-2 border-[#E8DFD4] bg-white px-3 py-2 text-sm font-bold"
                    />
                  </div>
                </div>
              )}

              {/* Payment Method */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[#1A1008] block">
                  Payment Method
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setPaymentMethod("WALLET")}
                    className={`rounded-xl border-2 py-2 text-xs font-bold cursor-pointer ${
                      paymentMethod === "WALLET"
                        ? "border-[#5C1B13] bg-[#5C1B13] text-white"
                        : "border-[#E8DFD4] bg-white text-[#4A362B]"
                    }`}
                  >
                    Wallet (Per Delivery)
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentMethod("CASH")}
                    className={`rounded-xl border-2 py-2 text-xs font-bold cursor-pointer ${
                      paymentMethod === "CASH"
                        ? "border-[#5C1B13] bg-[#5C1B13] text-white"
                        : "border-[#E8DFD4] bg-white text-[#4A362B]"
                    }`}
                  >
                    Doorstep Cash
                  </button>
                </div>
                <p className="text-[11px] text-[#715e50]">
                  Your daily milk schedule can be paused, skipped, or updated anytime — identical to Monthly.
                </p>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-xl bg-[#5C1B13] hover:bg-[#48150F] disabled:opacity-50 py-3 text-xs font-bold text-white cursor-pointer inline-flex items-center justify-center gap-2"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>Confirm VIP Membership Plan</span>
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
