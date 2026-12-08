"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Crown,
  HelpCircle,
  Maximize2,
  Minus,
  Package,
  Plus,
  Share2,
  ShieldCheck,
  Star,
  Truck,
  X,
} from "lucide-react";
import { CustomerHeader } from "@/components/pf/layout/CustomerHeader";
import { PfBadge, PfButton, PfCard, PfSkeleton } from "@/components/pf";
import { useAuth } from "@/context/AuthContext";
import { useRealtimeSync } from "@/lib/useRealtimeSync";
import { trackInitiateCheckout, trackViewContent } from "@/lib/analytics/metaPixel";
import { productsApi } from "./api/productsApi";
import type { CustomerProductDetail } from "./types";

function rupees(paise: number): string {
  const val = paise / 100;
  return `₹${val.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}

export function ProductDetailView({ slug }: { slug: string }) {
  const router = useRouter();
  const { user, isLoggedIn } = useAuth();

  const [product, setProduct] = useState<CustomerProductDetail | null>(null);
  const [isVip, setIsVip] = useState(false);
  const [canReview, setCanReview] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const viewTrackedIdRef = useRef<string | null>(null);

  const [selectedImageIdx, setSelectedImageIdx] = useState(0);
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const [quantity, setQuantity] = useState(1);
  const [openFaqId, setOpenFaqId] = useState<string | null>(null);

  // Review state
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewTitle, setReviewTitle] = useState("");
  const [reviewComment, setReviewComment] = useState("");
  const [submittingReview, setSubmittingReview] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [reviewSuccess, setReviewSuccess] = useState<string | null>(null);

  const loadProduct = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      setError(null);
      try {
        const res = await productsApi.getProduct(slug);
        setProduct(res.product);
        setIsVip(Boolean(res.isVip || user?.membershipType === "VIP"));
        setCanReview(Boolean(res.canReview));

        if (res.product.myReview) {
          setReviewRating(res.product.myReview.rating);
          setReviewTitle(res.product.myReview.title || "");
          setReviewComment(res.product.myReview.comment || "");
        }
        if (res.product.faqs.length > 0 && !openFaqId) {
          setOpenFaqId(res.product.faqs[0].id);
        }
      } catch (err: any) {
        if (!silent) {
          setError(err?.message || "Product could not be loaded.");
        }
      } finally {
        setLoading(false);
      }
    },
    [slug, user?.membershipType, openFaqId]
  );

  useEffect(() => {
    void loadProduct(false);
  }, [loadProduct]);

  useRealtimeSync(() => loadProduct(true), {
    intervalMs: 45000,
    events: ["products.updated"],
  });

  useEffect(() => {
    if (!isLightboxOpen) return;
    const total = product?.images?.length ?? 0;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsLightboxOpen(false);
      } else if (e.key === "ArrowLeft" && total > 1) {
        setSelectedImageIdx((prev) => (prev - 1 + total) % total);
      } else if (e.key === "ArrowRight" && total > 1) {
        setSelectedImageIdx((prev) => (prev + 1) % total);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isLightboxOpen, product?.images?.length]);

  useEffect(() => {
    if (!product?.id || viewTrackedIdRef.current === product.id) return;
    viewTrackedIdRef.current = product.id;
    trackViewContent({
      contentIds: [product.id],
      contentName: product.title,
      valueRupees: product.effectivePricePaise / 100,
      contentType: "product",
    });
  }, [product?.id, product?.title, product?.effectivePricePaise]);

  const handleBuyNow = () => {
    if (!product || !product.inStock) return;
    trackInitiateCheckout({
      contentIds: [product.id],
      contentName: product.title,
      valueRupees: (product.effectivePricePaise * quantity) / 100,
      numItems: quantity,
      contentType: "product",
    });
    const targetUrl = `/products/${product.slug}/checkout?qty=${quantity}`;
    if (!isLoggedIn) {
      router.push(`/auth?redirect=${encodeURIComponent(targetUrl)}`);
      return;
    }
    router.push(targetUrl);
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!product || submittingReview) return;
    setSubmittingReview(true);
    setReviewError(null);
    setReviewSuccess(null);

    try {
      const updated = await productsApi.submitReview(product.id, {
        rating: reviewRating,
        title: reviewTitle.trim() || undefined,
        comment: reviewComment.trim() || undefined,
      });
      setProduct(updated.product);
      setCanReview(Boolean(updated.canReview));
      setReviewSuccess("Thank you! Your verified review has been saved.");
    } catch (err: any) {
      setReviewError(err?.message || "Could not submit review.");
    } finally {
      setSubmittingReview(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <PfSkeleton className="h-6 w-36" />
        <div className="grid lg:grid-cols-2 gap-8">
          <PfSkeleton className="h-96 w-full rounded-3xl" />
          <div className="space-y-4">
            <PfSkeleton className="h-10 w-3/4" />
            <PfSkeleton className="h-6 w-1/3" />
            <PfSkeleton className="h-24 w-full" />
            <PfSkeleton className="h-12 w-full rounded-xl" />
          </div>
        </div>
      </div>
    );
  }

  if (error || !product) {
    return (
      <PfCard padding="lg">
        <h2 className="text-xl font-bold text-[var(--pf-text)]">Product Not Found</h2>
        <p className="text-sm text-[var(--pf-text-secondary)] mt-1">
          {error || "This product does not exist or is no longer available."}
        </p>
        <div className="mt-4">
          <PfButton href="/products">Browse All Products</PfButton>
        </div>
      </PfCard>
    );
  }

  const images = product.images || [];
  const safeImageIdx =
    images.length > 0 ? Math.min(selectedImageIdx, images.length - 1) : 0;
  const activeImage = images[safeImageIdx] || null;
  const maxQty = product.trackStock ? Math.min(50, Math.max(1, product.stockQuantity)) : 50;
  const lineTotal = product.effectivePricePaise * quantity;
  const savingsTotal = Math.max(
    0,
    (product.originalPricePaise - product.effectivePricePaise) * quantity
  );

  const handlePrevImage = () => {
    if (images.length <= 1) return;
    setSelectedImageIdx((prev) => (prev - 1 + images.length) % images.length);
  };

  const handleNextImage = () => {
    if (images.length <= 1) return;
    setSelectedImageIdx((prev) => (prev + 1) % images.length);
  };

  const handleShare = async () => {
    const shareUrl = typeof window !== "undefined" ? window.location.href : "";
    try {
      if (typeof navigator !== "undefined" && navigator.share) {
        await navigator.share({
          title: product.title,
          text: product.description,
          url: shareUrl,
        });
        return;
      }
      if (typeof navigator !== "undefined" && navigator.clipboard && shareUrl) {
        await navigator.clipboard.writeText(shareUrl);
        setShareCopied(true);
        setTimeout(() => setShareCopied(false), 2000);
      }
    } catch {
      // ignore user cancel
    }
  };

  return (
    <div className="space-y-8 pb-12">
      <div>
        <Link
          href="/products"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--pf-text-secondary)] hover:text-[var(--pf-text)]"
        >
          <ArrowLeft size={14} />
          <span>Back to all products</span>
        </Link>
      </div>

      {/* Main Product Section: Amazon/Flipkart-style Vertical Side Thumbnails + Buy Box */}
      <div className="grid lg:grid-cols-[1.1fr_1fr] gap-8 items-start">
        {/* Left: Side Thumbnail Rail + Main Gallery Viewer */}
        <div className="flex flex-col-reverse sm:flex-row gap-3 items-start lg:sticky lg:top-6">
          {/* Vertical Thumbnail Rail at Side */}
          {images.length > 0 && (
            <div className="flex sm:flex-col gap-2 w-full sm:w-16 shrink-0 overflow-x-auto sm:overflow-visible pb-1 sm:pb-0">
              {images.slice(0, 6).map((img, idx) => (
                <button
                  key={img.id}
                  type="button"
                  onClick={() => setSelectedImageIdx(idx)}
                  onMouseEnter={() => setSelectedImageIdx(idx)}
                  aria-label={`View image ${idx + 1}`}
                  className={`relative w-14 h-14 sm:w-16 sm:h-16 shrink-0 rounded-xl overflow-hidden bg-white cursor-pointer transition-all ${
                    safeImageIdx === idx
                      ? "border-2 border-[#C85A32] ring-2 ring-[#C85A32]/15 shadow-xs"
                      : "border border-[#E5DDD0] hover:border-[#B59D84]"
                  }`}
                >
                  {img.url && (
                    <img
                      src={img.url}
                      alt={`${product.title} preview ${idx + 1}`}
                      className="w-full h-full object-contain p-1"
                    />
                  )}
                </button>
              ))}
            </div>
          )}

          {/* Main Showcase Viewer */}
          <div className="relative flex-1 w-full aspect-square rounded-[22px] border border-[#E5DDD0] bg-white overflow-hidden shadow-xs">
            {activeImage?.url ? (
              <img
                src={activeImage.url}
                alt={product.title}
                onClick={() => setIsLightboxOpen(true)}
                className="w-full h-full object-contain p-3 sm:p-6 cursor-zoom-in transition-transform duration-300"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-[var(--pf-text-muted)]">
                <Package size={56} strokeWidth={1.3} />
              </div>
            )}

            {/* VIP Rate Pill (Top-Left so it never overlaps Share button) */}
            {isVip && (
              <span className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-[#FFF4D4]/95 border border-[#D4A43E] text-[#8E6518] text-[11px] font-bold inline-flex items-center gap-1 shadow-2xs">
                <Crown size={12} />
                VIP Rate
              </span>
            )}

            {/* Top-Right Share Circle */}
            <button
              type="button"
              onClick={handleShare}
              title={shareCopied ? "Link copied!" : "Share product"}
              aria-label="Share product"
              className="absolute top-3 right-3 w-9 h-9 rounded-full bg-white/95 hover:bg-white border border-[#E5DDD0] text-[#3D2417] shadow-sm flex items-center justify-center cursor-pointer transition-transform hover:scale-105"
            >
              {shareCopied ? (
                <Check size={15} className="text-emerald-600" />
              ) : (
                <Share2 size={15} />
              )}
            </button>

            {/* Left / Right Circular Navigation Arrows */}
            {images.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={handlePrevImage}
                  aria-label="Previous image"
                  className="absolute left-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-white/95 hover:bg-white border border-[#E5DDD0] text-[#3D2417] shadow-sm flex items-center justify-center cursor-pointer transition-transform hover:scale-105"
                >
                  <ChevronLeft size={18} />
                </button>
                <button
                  type="button"
                  onClick={handleNextImage}
                  aria-label="Next image"
                  className="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-white/95 hover:bg-white border border-[#E5DDD0] text-[#3D2417] shadow-sm flex items-center justify-center cursor-pointer transition-transform hover:scale-105"
                >
                  <ChevronRight size={18} />
                </button>
              </>
            )}

            {/* Bottom-Center Counter Pill */}
            {images.length > 0 && (
              <span className="absolute bottom-3 left-1/2 -translate-x-1/2 px-2.5 py-0.5 rounded-full bg-stone-900/75 backdrop-blur-xs text-white text-[11px] font-semibold tracking-wide">
                {safeImageIdx + 1} / {images.length}
              </span>
            )}

            {/* Bottom-Right Fullscreen Zoom Button */}
            {activeImage?.url && (
              <button
                type="button"
                onClick={() => setIsLightboxOpen(true)}
                title="View full image"
                aria-label="Expand image"
                className="absolute bottom-3 right-3 w-9 h-9 rounded-full bg-white/95 hover:bg-white border border-[#E5DDD0] text-[#3D2417] shadow-sm flex items-center justify-center cursor-pointer transition-transform hover:scale-105"
              >
                <Maximize2 size={15} />
              </button>
            )}
          </div>
        </div>

        {/* Right: Title, Pricing, Stock & Direct Buy Now */}
        <div className="bg-[var(--pf-surface)] rounded-[26px] border border-[var(--pf-border)] p-6 sm:p-8 shadow-xs space-y-5">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="font-mono text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-[#FAF3EA] text-[#5C1B13] border border-[#E8DFD4]">
                SKU: {product.skuId}
              </span>

              {product.reviewCount > 0 && (
                <a
                  href="#reviews"
                  className="inline-flex items-center gap-1 text-xs font-bold text-[#1A1008] hover:underline"
                >
                  <Star size={14} className="fill-amber-400 text-amber-500" />
                  <span>{product.averageRating.toFixed(1)}</span>
                  <span className="text-[var(--pf-text-muted)] font-normal">
                    ({product.reviewCount} verified {product.reviewCount === 1 ? "review" : "reviews"})
                  </span>
                </a>
              )}
            </div>

            <h1 className="text-2xl sm:text-3xl font-bold text-[var(--pf-text)] leading-tight">
              {product.title}
            </h1>
          </div>

          {/* Pricing Block */}
          <div className="rounded-2xl bg-[#FAF8F5] border border-[#E8DFD4] p-4 space-y-2">
            <div className="flex items-baseline gap-3 flex-wrap">
              <span className="text-3xl font-extrabold text-[var(--pf-brown)]">
                {rupees(product.effectivePricePaise)}
              </span>
              {product.originalPricePaise > product.effectivePricePaise && (
                <span className="text-base text-[var(--pf-text-muted)] line-through">
                  MRP {rupees(product.originalPricePaise)}
                </span>
              )}
              {savingsTotal > 0 && (
                <PfBadge tone="success">
                  Save {rupees(product.originalPricePaise - product.effectivePricePaise)} / unit
                </PfBadge>
              )}
            </div>

            {isVip && (
              <div className="flex flex-wrap items-center gap-3 text-xs pt-1">
                <span className="inline-flex items-center gap-1 font-bold text-[#8E6518]">
                  <Crown size={13} />
                  Exclusive VIP Member Price Applied
                </span>
              </div>
            )}
          </div>

          {/* Stock Badge */}
          <div className="flex items-center gap-2 text-xs font-semibold">
            {product.stockStatus === "OUT_OF_STOCK" ? (
              <PfBadge tone="error">Out of Stock</PfBadge>
            ) : product.stockStatus === "LOW_STOCK" ? (
              <PfBadge tone="warning">Hurry — Only {product.stockQuantity} left in stock</PfBadge>
            ) : (
              <PfBadge tone="success" dot>
                In Stock {product.trackStock ? `(${product.stockQuantity} available)` : ""}
              </PfBadge>
            )}
          </div>

          {/* Quantity + Direct Buy Now */}
          <div className="space-y-3 pt-1">
            <div className="flex items-center justify-between gap-4">
              <span className="text-xs font-bold uppercase tracking-wider text-[var(--pf-text-muted)]">
                Select Quantity
              </span>
              <div className="inline-flex items-center rounded-xl border border-[var(--pf-border-strong)] bg-white">
                <button
                  type="button"
                  disabled={quantity <= 1 || !product.inStock}
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  className="w-10 h-10 flex items-center justify-center text-[var(--pf-text)] disabled:opacity-40 cursor-pointer"
                  aria-label="Decrease quantity"
                >
                  <Minus size={15} />
                </button>
                <span className="w-10 text-center font-mono font-bold text-sm text-[var(--pf-text)]">
                  {quantity}
                </span>
                <button
                  type="button"
                  disabled={quantity >= maxQty || !product.inStock}
                  onClick={() => setQuantity((q) => Math.min(maxQty, q + 1))}
                  className="w-10 h-10 flex items-center justify-center text-[var(--pf-text)] disabled:opacity-40 cursor-pointer"
                  aria-label="Increase quantity"
                >
                  <Plus size={15} />
                </button>
              </div>
            </div>

            <button
              type="button"
              disabled={!product.inStock}
              onClick={handleBuyNow}
              className="w-full h-12 rounded-2xl bg-[var(--pf-brown)] hover:bg-[#48150F] disabled:bg-stone-300 disabled:text-stone-500 text-white font-bold text-sm flex items-center justify-center gap-2 transition-all shadow-sm cursor-pointer disabled:cursor-not-allowed"
            >
              {product.inStock ? (
                <>
                  <span>Buy Now — {rupees(lineTotal)}</span>
                  <ArrowRight size={16} />
                </>
              ) : (
                <span>Currently Out of Stock</span>
              )}
            </button>

            <div className="grid grid-cols-2 gap-2 text-[11px] text-[var(--pf-text-secondary)] pt-1">
              <div className="flex items-center gap-1.5">
                <Truck size={14} className="text-[var(--pf-brown)] shrink-0" />
                <span>Free Farm Delivery</span>
              </div>
              <div className="flex items-center gap-1.5">
                <ShieldCheck size={14} className="text-[var(--pf-brown)] shrink-0" />
                <span>Wallet, PhonePe & COD</span>
              </div>
            </div>
          </div>

          {/* Description */}
          <div className="pt-4 border-t border-[var(--pf-border)] space-y-2">
            <h2 className="text-sm font-bold uppercase tracking-wider text-[var(--pf-text)]">
              Product Description
            </h2>
            <p className="text-sm text-[var(--pf-text-secondary)] leading-relaxed whitespace-pre-line">
              {product.description}
            </p>
          </div>
        </div>
      </div>

      {/* FAQs Section */}
      {product.faqs && product.faqs.length > 0 && (
        <PfCard padding="lg">
          <div className="flex items-center gap-2 mb-4">
            <HelpCircle size={18} className="text-[var(--pf-brown)]" />
            <h2 className="text-lg font-bold text-[var(--pf-text)]">
              Frequently Asked Questions
            </h2>
          </div>

          <div className="divide-y divide-[var(--pf-border)]">
            {product.faqs.map((faq) => {
              const open = openFaqId === faq.id;
              return (
                <div key={faq.id} className="py-3 first:pt-0 last:pb-0">
                  <button
                    type="button"
                    onClick={() => setOpenFaqId(open ? null : faq.id)}
                    className="w-full flex items-center justify-between gap-3 text-left text-sm font-bold text-[var(--pf-text)] cursor-pointer"
                  >
                    <span>{faq.question}</span>
                    <ChevronDown
                      size={16}
                      className={`shrink-0 transition-transform ${open ? "rotate-180" : ""}`}
                    />
                  </button>
                  {open && (
                    <p className="mt-2 text-xs sm:text-sm text-[var(--pf-text-secondary)] leading-relaxed whitespace-pre-line">
                      {faq.answer}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </PfCard>
      )}

      {/* Ratings & Reviews Section (Verified Buyers Only) */}
      <section id="reviews">
        <PfCard padding="lg">
          <div className="grid lg:grid-cols-[280px_1fr] gap-8">
            {/* Summary Column */}
            <div className="space-y-4">
              <div>
                <h2 className="text-lg font-bold text-[var(--pf-text)]">
                  Customer Reviews
                </h2>
                <div className="mt-2 flex items-baseline gap-2">
                  <span className="text-4xl font-extrabold text-[var(--pf-text)]">
                    {product.reviewCount > 0 ? product.averageRating.toFixed(1) : "0.0"}
                  </span>
                  <div className="flex items-center gap-0.5">
                    {[1, 2, 3, 4, 5].map((s) => (
                      <Star
                        key={s}
                        size={16}
                        className={
                          s <= Math.round(product.averageRating)
                            ? "fill-amber-400 text-amber-500"
                            : "text-stone-300"
                        }
                      />
                    ))}
                  </div>
                </div>
                <p className="text-xs text-[var(--pf-text-muted)] mt-1">
                  Based on {product.reviewCount} verified {product.reviewCount === 1 ? "review" : "reviews"}
                </p>
              </div>

              {/* 5..1 Breakdown Bars */}
              <div className="space-y-1.5 text-xs">
                {[5, 4, 3, 2, 1].map((star) => {
                  const count = product.ratingBreakdown?.[star] || 0;
                  const pct =
                    product.reviewCount > 0
                      ? Math.round((count / product.reviewCount) * 100)
                      : 0;
                  return (
                    <div key={star} className="flex items-center gap-2">
                      <span className="w-7 font-mono font-bold text-[var(--pf-text-secondary)]">
                        {star}★
                      </span>
                      <div className="flex-1 h-2 rounded-full bg-[#EFE7DB] overflow-hidden">
                        <div
                          className="h-full bg-amber-400 rounded-full"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <span className="w-7 text-right font-mono text-[var(--pf-text-muted)]">
                        {count}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Write Review Form + Reviews List */}
            <div className="space-y-6">
              {canReview ? (
                <form
                  onSubmit={handleReviewSubmit}
                  className="rounded-2xl bg-[#FAF8F5] border border-[#E8DFD4] p-4 sm:p-5 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-[#1A1008]">
                      {product.myReview ? "Update Your Verified Review" : "Write a Verified Review"}
                    </h3>
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                      <CheckCircle2 size={11} /> Verified Buyer
                    </span>
                  </div>

                  {/* Star selector */}
                  <div className="flex items-center gap-1.5">
                    {[1, 2, 3, 4, 5].map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setReviewRating(s)}
                        className="p-1 cursor-pointer"
                        aria-label={`Rate ${s} stars`}
                      >
                        <Star
                          size={22}
                          className={
                            s <= reviewRating
                              ? "fill-amber-400 text-amber-500"
                              : "text-stone-300"
                          }
                        />
                      </button>
                    ))}
                    <span className="ml-2 text-xs font-bold text-[#5C1B13]">
                      {reviewRating} / 5
                    </span>
                  </div>

                  <input
                    type="text"
                    value={reviewTitle}
                    onChange={(e) => setReviewTitle(e.target.value)}
                    placeholder="Headline (optional, e.g. Rich aroma and pure quality)"
                    maxLength={120}
                    className="w-full h-10 px-3 rounded-xl border border-[#E8DFD4] bg-white text-xs font-medium focus:outline-none focus:border-[#5C1B13]"
                  />

                  <textarea
                    value={reviewComment}
                    onChange={(e) => setReviewComment(e.target.value)}
                    rows={3}
                    placeholder="Share your experience with this product..."
                    maxLength={2000}
                    className="w-full p-3 rounded-xl border border-[#E8DFD4] bg-white text-xs focus:outline-none focus:border-[#5C1B13]"
                  />

                  {reviewError && (
                    <p className="text-xs font-semibold text-rose-700">{reviewError}</p>
                  )}
                  {reviewSuccess && (
                    <p className="text-xs font-semibold text-emerald-700">{reviewSuccess}</p>
                  )}

                  <PfButton type="submit" disabled={submittingReview} size="sm">
                    {submittingReview
                      ? "Submitting..."
                      : product.myReview
                        ? "Update Review"
                        : "Submit Review"}
                  </PfButton>
                </form>
              ) : (
                <div className="rounded-2xl bg-[#FAF8F5] border border-[#E8DFD4] p-4 text-xs text-[var(--pf-text-secondary)]">
                  Only verified buyers who have ordered and received this product can post a review.
                </div>
              )}

              {/* Reviews Feed */}
              {product.reviews.length === 0 ? (
                <p className="text-sm text-[var(--pf-text-muted)]">
                  No customer reviews yet.
                </p>
              ) : (
                <div className="divide-y divide-[var(--pf-border)]">
                  {product.reviews.map((rev) => (
                    <div key={rev.id} className="py-4 first:pt-0 last:pb-0 space-y-1.5">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-[var(--pf-text)]">
                            {rev.reviewerName}
                          </span>
                          {rev.isVerifiedPurchase && (
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
                              <CheckCircle2 size={10} /> Verified Buyer
                            </span>
                          )}
                        </div>
                        <span className="text-[11px] text-[var(--pf-text-muted)]">
                          {new Date(rev.createdAt).toLocaleDateString("en-IN", {
                            day: "numeric",
                            month: "short",
                            year: "numeric",
                          })}
                        </span>
                      </div>

                      <div className="flex items-center gap-1">
                        {[1, 2, 3, 4, 5].map((s) => (
                          <Star
                            key={s}
                            size={13}
                            className={
                              s <= rev.rating
                                ? "fill-amber-400 text-amber-500"
                                : "text-stone-300"
                            }
                          />
                        ))}
                        {rev.title && (
                          <span className="ml-1.5 text-xs font-bold text-[var(--pf-text)]">
                            {rev.title}
                          </span>
                        )}
                      </div>

                      {rev.comment && (
                        <p className="text-xs sm:text-sm text-[var(--pf-text-secondary)] leading-relaxed">
                          {rev.comment}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </PfCard>
      </section>

      {/* Fullscreen Image Lightbox */}
      {isLightboxOpen && activeImage?.url && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setIsLightboxOpen(false)}
        >
          <button
            type="button"
            onClick={() => setIsLightboxOpen(false)}
            aria-label="Close full view"
            className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer transition"
          >
            <X size={20} />
          </button>

          {images.length > 1 && (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handlePrevImage();
                }}
                aria-label="Previous image"
                className="absolute left-4 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer transition"
              >
                <ChevronLeft size={22} />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleNextImage();
                }}
                aria-label="Next image"
                className="absolute right-4 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer transition"
              >
                <ChevronRight size={22} />
              </button>
            </>
          )}

          <div
            className="relative max-w-4xl max-h-[85vh] w-full flex flex-col items-center gap-3"
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={activeImage.url}
              alt={product.title}
              className="max-h-[78vh] w-auto object-contain rounded-2xl bg-white p-3 shadow-2xl"
            />
            {images.length > 1 && (
              <span className="px-3 py-1 rounded-full bg-white/15 text-white text-xs font-semibold">
                {safeImageIdx + 1} / {images.length}
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
