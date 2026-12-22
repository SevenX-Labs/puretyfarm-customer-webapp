"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  Banknote,
  CheckCircle2,
  CreditCard,
  Crown,
  Loader2,
  MapPin,
  Package,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { CustomerHeader } from "@/components/pf/layout/CustomerHeader";
import { PfBadge, PfButton, PfCard, PfSkeleton } from "@/components/pf";
import { useAuth } from "@/context/AuthContext";
import { locationApi, CustomerAddress } from "@/features/location/api/locationApi";
import { walletApi } from "@/features/wallet/api/walletApi";
import { trackInitiateCheckout } from "@/lib/analytics/metaPixel";
import { productsApi } from "./api/productsApi";
import type {
  CustomerProductDetail,
  ProductBuyNowPaymentMethod,
} from "./types";

function rupees(paise: number): string {
  const val = paise / 100;
  return `₹${val.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}

export function ProductCheckoutView({ slug }: { slug: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user, isLoggedIn, loading: authLoading } = useAuth();

  const rawQty = Number(searchParams.get("qty") || "1");
  const initialQty = Number.isInteger(rawQty) && rawQty > 0 ? Math.min(50, rawQty) : 1;

  const [product, setProduct] = useState<CustomerProductDetail | null>(null);
  const [isVip, setIsVip] = useState(false);
  const [addresses, setAddresses] = useState<CustomerAddress[]>([]);
  const [selectedAddressId, setSelectedAddressId] = useState<string>("");
  const [walletBalancePaise, setWalletBalancePaise] = useState<number>(0);
  const [quantity, setQuantity] = useState<number>(initialQty);
  const [paymentMethod, setPaymentMethod] =
    useState<ProductBuyNowPaymentMethod>("ONLINE");

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!authLoading && !isLoggedIn) {
      const target = `/products/${slug}/checkout?qty=${initialQty}`;
      router.replace(`/auth?redirect=${encodeURIComponent(target)}`);
    }
  }, [authLoading, isLoggedIn, router, slug, initialQty]);

  const loadCheckoutData = useCallback(async () => {
    if (!isLoggedIn) return;
    setLoading(true);
    setError(null);
    try {
      const [prodRes, addrList, walletRes] = await Promise.all([
        productsApi.getProduct(slug),
        locationApi.getAddresses().catch(() => [] as CustomerAddress[]),
        walletApi.getWallet().catch(() => null),
      ]);

      setProduct(prodRes.product);
      setIsVip(Boolean(prodRes.isVip || user?.membershipType === "VIP"));
      setAddresses(addrList);
      if (addrList.length > 0) {
        setSelectedAddressId(addrList[0].id);
      }

      const bal = walletRes?.balancePaise ?? 0;
      setWalletBalancePaise(bal);

      const maxAvail = prodRes.product.trackStock
        ? Math.max(1, prodRes.product.stockQuantity)
        : 50;
      const clampedQty = Math.min(initialQty, maxAvail);
      setQuantity(clampedQty);

      const total = prodRes.product.effectivePricePaise * clampedQty;
      if (bal >= total) {
        setPaymentMethod("WALLET");
      }
    } catch (err: any) {
      setError(err?.message || "Unable to load checkout details.");
    } finally {
      setLoading(false);
    }
  }, [isLoggedIn, slug, initialQty, user?.membershipType]);

  useEffect(() => {
    if (!authLoading && isLoggedIn) {
      void loadCheckoutData();
    }
  }, [authLoading, isLoggedIn, loadCheckoutData]);

  const handlePlaceOrder = async () => {
    if (!product || submitting) return;
    setError(null);

    if (!selectedAddressId) {
      setError("Please add a delivery address before placing your order.");
      return;
    }

    const totalPaise = product.effectivePricePaise * quantity;
    if (paymentMethod === "WALLET" && walletBalancePaise < totalPaise) {
      setError(
        `Insufficient wallet balance. Need ${rupees(totalPaise)}, wallet has ${rupees(walletBalancePaise)}. Choose Online Payment, Doorstep Cash, or recharge wallet.`
      );
      return;
    }

    setSubmitting(true);
    trackInitiateCheckout({
      contentIds: [product.id],
      contentName: product.title,
      valueRupees: totalPaise / 100,
      numItems: quantity,
      contentType: "product",
    });
    try {
      const res = await productsApi.buyNow(
        product.id,
        {
          quantity,
          addressId: selectedAddressId,
          paymentMethod,
        },
        { autoRedirectOnline: true }
      );

      // For ONLINE payment, buyNow() redirects to PhonePe automatically.
      if (paymentMethod === "ONLINE") {
        return;
      }

      const params = new URLSearchParams({
        mode: "product",
        orderId: res.order.id,
        orderNumber: res.order.orderNumber,
        plan: `${product.title} × ${quantity}`,
        amount: (res.order.totalPaise / 100).toFixed(2),
        method: paymentMethod,
        status: res.order.status,
      });
      if (res.cashCollectionId) {
        params.set("cashCollectionId", res.cashCollectionId);
      }
      router.replace(`/order-confirmation?${params.toString()}`);
    } catch (err: any) {
      const msg = err?.data?.message || err?.message || "Failed to place order. Please try again.";
      setError(Array.isArray(msg) ? msg.join(", ") : String(msg));
      setSubmitting(false);
    }
  };

  if (authLoading || loading) {
    return (
      <div className="max-w-3xl mx-auto space-y-6">
        <PfSkeleton className="h-8 w-48" />
        <PfSkeleton className="h-44 w-full rounded-3xl" />
        <PfSkeleton className="h-64 w-full rounded-3xl" />
      </div>
    );
  }

  if (!product) {
    return (
      <PfCard padding="lg">
        <h2 className="text-lg font-bold text-[var(--pf-text)]">Product Unavailable</h2>
        <p className="text-sm text-[var(--pf-text-secondary)] mt-1">
          {error || "This product could not be loaded."}
        </p>
        <div className="mt-4">
          <PfButton href="/products">Back to Products</PfButton>
        </div>
      </PfCard>
    );
  }

  const totalPaise = product.effectivePricePaise * quantity;
  const walletShortfallPaise = Math.max(0, totalPaise - walletBalancePaise);
  const canPayWallet = walletBalancePaise >= totalPaise;

  return (
    <div className="max-w-3xl mx-auto space-y-6 pb-12">
      <div>
        <Link
          href={`/products/${product.slug}`}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--pf-text-secondary)] hover:text-[var(--pf-text)]"
        >
          <ArrowLeft size={14} />
          <span>Back to product details</span>
        </Link>
      </div>

      <CustomerHeader
        title="Checkout & Payment"
        subtitle="Confirm delivery address and choose how you'd like to pay."
      />

      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs sm:text-sm text-rose-900 flex items-start gap-2.5">
          <AlertCircle size={18} className="text-rose-600 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* 1. Order Item Summary */}
      <PfCard padding="lg">
        <div className="flex items-start gap-4">
          <div className="w-20 h-20 rounded-2xl border border-[var(--pf-border)] bg-white overflow-hidden shrink-0 flex items-center justify-center">
            {product.coverImageUrl ? (
              <img
                src={product.coverImageUrl}
                alt={product.title}
                className="w-full h-full object-cover"
              />
            ) : (
              <Package size={28} className="text-[var(--pf-text-muted)]" />
            )}
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono text-[11px] font-bold text-[var(--pf-text-muted)]">
                {product.skuId}
              </span>
              {isVip && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FFF4D4] border border-[#D4A43E] text-[#8E6518] text-[10px] font-bold">
                  <Crown size={10} /> VIP Price Applied
                </span>
              )}
            </div>
            <h3 className="text-base sm:text-lg font-bold text-[var(--pf-text)] mt-0.5">
              {product.title}
            </h3>
            <p className="text-xs text-[var(--pf-text-secondary)] mt-1">
              {rupees(product.effectivePricePaise)} × {quantity} unit{quantity > 1 ? "s" : ""}
            </p>
          </div>

          <div className="text-right shrink-0">
            <div className="text-lg font-extrabold text-[var(--pf-brown)]">
              {rupees(totalPaise)}
            </div>
            <div className="text-[11px] text-emerald-700 font-semibold">
              Free Delivery
            </div>
          </div>
        </div>
      </PfCard>

      {/* 2. Delivery Address */}
      <PfCard padding="lg">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <MapPin size={17} className="text-[var(--pf-brown)]" />
            <h3 className="text-sm font-bold uppercase tracking-wider text-[var(--pf-text)]">
              Delivery Address
            </h3>
          </div>
          <Link
            href="/account?tab=addresses"
            className="text-xs font-bold text-[var(--pf-brown)] hover:underline"
          >
            Manage Addresses
          </Link>
        </div>

        {addresses.length === 0 ? (
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 space-y-3">
            <p className="text-xs sm:text-sm font-medium text-amber-900">
              No saved delivery address found on your account. Please save your Raipur address first.
            </p>
            <PfButton href="/onboarding?step=2" size="sm">
              Add Delivery Address
            </PfButton>
          </div>
        ) : (
          <div className="space-y-2.5">
            {addresses.map((addr) => {
              const selected = selectedAddressId === addr.id;
              return (
                <label
                  key={addr.id}
                  className={`block rounded-2xl border p-3.5 cursor-pointer transition-all ${
                    selected
                      ? "border-[var(--pf-brown)] bg-[#FCF9F2] ring-1 ring-[var(--pf-brown)]"
                      : "border-[var(--pf-border)] bg-white hover:border-[var(--pf-brown)]/40"
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <input
                      type="radio"
                      name="deliveryAddress"
                      checked={selected}
                      onChange={() => setSelectedAddressId(addr.id)}
                      className="mt-1 accent-[var(--pf-brown)]"
                    />
                    <div className="text-xs sm:text-sm">
                      <div className="font-bold text-[var(--pf-text)]">
                        {addr.fullName} • <span className="font-mono">{addr.mobile}</span>
                      </div>
                      <div className="text-[var(--pf-text-secondary)] mt-0.5">
                        {[
                          addr.houseNumber,
                          addr.buildingName,
                          addr.streetName,
                          addr.landmark,
                          addr.area,
                          addr.city,
                          addr.pincode,
                        ]
                          .filter(Boolean)
                          .join(", ")}
                      </div>
                    </div>
                  </div>
                </label>
              );
            })}
          </div>
        )}
      </PfCard>

      {/* 3. Payment Method Selection */}
      <PfCard padding="lg">
        <div className="flex items-center gap-2 mb-4">
          <ShieldCheck size={17} className="text-[var(--pf-brown)]" />
          <h3 className="text-sm font-bold uppercase tracking-wider text-[var(--pf-text)]">
            Select Payment Method
          </h3>
        </div>

        <div className="space-y-3">
          {/* Option A: PuretyFarm Wallet */}
          <label
            className={`block rounded-2xl border p-4 cursor-pointer transition-all ${
              paymentMethod === "WALLET"
                ? "border-[var(--pf-brown)] bg-[#FCF9F2] ring-1 ring-[var(--pf-brown)]"
                : "border-[var(--pf-border)] bg-white hover:border-[var(--pf-brown)]/40"
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <input
                  type="radio"
                  name="paymentMethod"
                  checked={paymentMethod === "WALLET"}
                  onChange={() => setPaymentMethod("WALLET")}
                  className="mt-1 accent-[var(--pf-brown)]"
                />
                <div>
                  <div className="flex items-center gap-2 font-bold text-sm text-[var(--pf-text)]">
                    <Wallet size={16} className="text-[var(--pf-brown)]" />
                    <span>PuretyFarm Wallet</span>
                    {canPayWallet ? (
                      <PfBadge tone="success">Instant</PfBadge>
                    ) : (
                      <PfBadge tone="warning">Low Balance</PfBadge>
                    )}
                  </div>
                  <p className="text-xs text-[var(--pf-text-secondary)] mt-1">
                    Current balance:{" "}
                    <strong className="font-mono">{rupees(walletBalancePaise)}</strong>
                    {!canPayWallet && (
                      <span className="text-amber-800 ml-1">
                        (Short by {rupees(walletShortfallPaise)} —{" "}
                        <Link href="/wallet" className="underline font-bold">
                          Add Money
                        </Link>
                        )
                      </span>
                    )}
                  </p>
                </div>
              </div>
            </div>
          </label>

          {/* Option B: Online Payment (Cashfree / UPI / Card) */}
          <label
            className={`block rounded-2xl border p-4 cursor-pointer transition-all ${
              paymentMethod === "ONLINE"
                ? "border-[var(--pf-brown)] bg-[#FCF9F2] ring-1 ring-[var(--pf-brown)]"
                : "border-[var(--pf-border)] bg-white hover:border-[var(--pf-brown)]/40"
            }`}
          >
            <div className="flex items-start gap-3">
              <input
                type="radio"
                name="paymentMethod"
                checked={paymentMethod === "ONLINE"}
                onChange={() => setPaymentMethod("ONLINE")}
                className="mt-1 accent-[var(--pf-brown)]"
              />
              <div>
                <div className="flex items-center gap-2 font-bold text-sm text-[var(--pf-text)]">
                  <CreditCard size={16} className="text-[var(--pf-brown)]" />
                  <span>Online Payment (UPI / Cards / NetBanking)</span>
                </div>
                <p className="text-xs text-[var(--pf-text-secondary)] mt-1">
                  Pay securely via Cashfree checkout using any UPI app, debit/credit card, or net banking.
                </p>
              </div>
            </div>
          </label>

          {/* Option C: Doorstep Cash (COD) */}
          <label
            className={`block rounded-2xl border p-4 cursor-pointer transition-all ${
              paymentMethod === "CASH"
                ? "border-[var(--pf-brown)] bg-[#FCF9F2] ring-1 ring-[var(--pf-brown)]"
                : "border-[var(--pf-border)] bg-white hover:border-[var(--pf-brown)]/40"
            }`}
          >
            <div className="flex items-start gap-3">
              <input
                type="radio"
                name="paymentMethod"
                checked={paymentMethod === "CASH"}
                onChange={() => setPaymentMethod("CASH")}
                className="mt-1 accent-[var(--pf-brown)]"
              />
              <div>
                <div className="flex items-center gap-2 font-bold text-sm text-[var(--pf-text)]">
                  <Banknote size={16} className="text-[var(--pf-brown)]" />
                  <span>Doorstep Cash (Cash on Delivery)</span>
                </div>
                <p className="text-xs text-[var(--pf-text-secondary)] mt-1">
                  Pay {rupees(totalPaise)} in cash to our delivery partner when your order arrives.
                </p>
              </div>
            </div>
          </label>
        </div>

        {/* Confirm Button */}
        <div className="mt-6 pt-5 border-t border-[var(--pf-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="text-xs text-[var(--pf-text-muted)]">Total Payable</div>
            <div className="text-2xl font-extrabold text-[var(--pf-brown)]">
              {rupees(totalPaise)}
            </div>
          </div>

          <button
            type="button"
            disabled={
              submitting ||
              !selectedAddressId ||
              !product.inStock ||
              (paymentMethod === "WALLET" && !canPayWallet)
            }
            onClick={handlePlaceOrder}
            className="h-12 px-7 rounded-2xl bg-[var(--pf-brown)] hover:bg-[#48150F] disabled:bg-stone-300 disabled:text-stone-500 text-white font-bold text-sm flex items-center justify-center gap-2 transition-all shadow-sm cursor-pointer disabled:cursor-not-allowed"
          >
            {submitting ? (
              <>
                <Loader2 size={16} className="animate-spin" />
                <span>
                  {paymentMethod === "ONLINE" ? "Redirecting to Cashfree..." : "Placing Order..."}
                </span>
              </>
            ) : paymentMethod === "ONLINE" ? (
              <>
                <span>Pay {rupees(totalPaise)} Online</span>
                <CreditCard size={16} />
              </>
            ) : paymentMethod === "WALLET" ? (
              <>
                <CheckCircle2 size={16} />
                <span>Pay {rupees(totalPaise)} with Wallet</span>
              </>
            ) : (
              <>
                <CheckCircle2 size={16} />
                <span>Place COD Order ({rupees(totalPaise)})</span>
              </>
            )}
          </button>
        </div>
      </PfCard>
    </div>
  );
}
