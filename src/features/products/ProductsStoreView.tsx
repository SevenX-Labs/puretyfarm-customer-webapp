"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Search,
  Star,
  Crown,
  ShoppingBag,
  ArrowRight,
  Sparkles,
  Package,
  X,
  ExternalLink,
} from "lucide-react";
import { CustomerHeader } from "@/components/pf/layout/CustomerHeader";
import { PfBadge, PfButton, PfCard, PfEmptyState, PfSkeleton } from "@/components/pf";
import { useAuth } from "@/context/AuthContext";
import { useRealtimeSync } from "@/lib/useRealtimeSync";
import { getCacheData, getScopedKey, isCacheStale, setCacheData } from "@/lib/cache/swrCache";
import { trackInitiateCheckout, trackSearch, trackViewContent } from "@/lib/analytics/metaPixel";
import { productsApi } from "./api/productsApi";
import type { CustomerProductListItem } from "./types";

function rupees(paise: number): string {
  const val = paise / 100;
  return `₹${val.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
}

export function ProductsStoreView() {
  const { user } = useAuth();
  const [products, setProducts] = useState<CustomerProductListItem[]>([]);
  const [isVip, setIsVip] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(t);
  }, [search]);

  const loadProducts = useCallback(
    async (silent = false) => {
      const cacheKey = getScopedKey(user?.id, `products:${debouncedSearch || "all"}`);
      const cached = getCacheData<{ products: CustomerProductListItem[]; isVip: boolean }>(cacheKey);
      if (cached && !silent) {
        setProducts(cached.products);
        setIsVip(cached.isVip);
        setLoading(false);
        if (!isCacheStale(cacheKey, 45000)) return;
      }
      if (!silent && !cached) setLoading(true);
      setError(null);
      try {
        const res = await productsApi.listProducts(debouncedSearch);
        const nextProducts = res.products || [];
        const nextIsVip = Boolean(res.isVip || user?.membershipType === "VIP");
        setProducts(nextProducts);
        setIsVip(nextIsVip);
        setCacheData(cacheKey, { products: nextProducts, isVip: nextIsVip });
      } catch (err: any) {
        if (!silent && !cached) {
          setError(err?.message || "Unable to load farm products right now.");
        }
      } finally {
        setLoading(false);
      }
    },
    [debouncedSearch, user?.id, user?.membershipType]
  );

  useEffect(() => {
    void loadProducts(false);
  }, [loadProducts]);

  useEffect(() => {
    if (debouncedSearch.trim()) {
      trackSearch(debouncedSearch);
    }
  }, [debouncedSearch]);

  useRealtimeSync(() => loadProducts(true), {
    intervalMs: 45000,
    events: ["products.updated"],
  });

  return (
    <>
      <CustomerHeader
        title="Farm Products"
        subtitle="Pure A2 Vedic Bilona Ghee, Farm Fresh Paneer & artisanal dairy — delivered fresh from Raipur."
      />

      {/* VIP Member Banner */}
      {isVip && (
        <div className="mb-6 rounded-2xl border border-[#E5C878] bg-gradient-to-r from-[#FFF9E6] to-[#FDF2D0] px-4 py-3 flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2.5 text-xs sm:text-sm font-semibold text-[#7A5612]">
            <Crown size={18} className="text-[#B8872E] shrink-0" />
            <span>
              <strong>VIP Pricing Unlocked:</strong> Exclusive discounted VIP prices are automatically applied to all products for you.
            </span>
          </div>
          <span className="text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-[#B8872E] text-white">
            VIP Active
          </span>
        </div>
      )}

      {/* Search + Milk Plan Quick Link */}
      <div className="mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search
            size={16}
            className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--pf-text-muted)]"
          />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search A2 Ghee, Paneer, SKU..."
            className="w-full h-11 pl-10 pr-9 rounded-full bg-[var(--pf-surface)] border border-[var(--pf-border)] text-sm text-[var(--pf-text)] placeholder:text-[var(--pf-text-muted)] focus:outline-none focus:border-[var(--pf-brown)]"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-[var(--pf-text-muted)] hover:text-[var(--pf-text)]"
              aria-label="Clear search"
            >
              <X size={15} />
            </button>
          )}
        </div>

        <Link
          href="/plan"
          className="inline-flex items-center gap-2 text-xs font-bold text-[var(--pf-brown)] hover:underline"
        >
          <Sparkles size={14} />
          <span>Looking for Daily A2 Milk Subscription Plans?</span>
          <ArrowRight size={14} />
        </Link>
      </div>

      {/* Product Grid */}
      {loading ? (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5 sm:gap-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div
              key={i}
              className="rounded-2xl bg-[var(--pf-surface)] border border-[var(--pf-border)] p-2.5 space-y-2"
            >
              <PfSkeleton className="h-32 sm:h-36 w-full rounded-xl" />
              <PfSkeleton className="h-3.5 w-3/4" />
              <PfSkeleton className="h-3 w-full" />
              <div className="flex items-center justify-between pt-1.5">
                <PfSkeleton className="h-4 w-12" />
                <PfSkeleton className="h-7 w-24 rounded-full" />
              </div>
            </div>
          ))}
        </div>
      ) : error ? (
        <PfCard padding="lg">
          <div className="text-center py-6 space-y-3">
            <p className="text-sm font-semibold text-rose-700">{error}</p>
            <PfButton onClick={() => loadProducts(false)} variant="secondary" size="sm">
              Retry
            </PfButton>
          </div>
        </PfCard>
      ) : products.length === 0 ? (
        <PfCard padding="lg">
          <PfEmptyState
            icon={<ShoppingBag size={28} />}
            title={search ? "No matching products found" : "Fresh farm products coming soon"}
            description={
              search
                ? "Try searching with a different keyword or clear the search box."
                : "We are preparing our A2 Vedic Bilona Ghee and fresh dairy catalog."
            }
          />
        </PfCard>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5 sm:gap-4">
          {products.map((product) => {
            const discountPct =
              product.originalPricePaise > product.effectivePricePaise
                ? Math.round(
                    ((product.originalPricePaise - product.effectivePricePaise) /
                      product.originalPricePaise) *
                      100
                  )
                : 0;

            return (
              <article
                key={product.id}
                className="group flex flex-col rounded-2xl bg-white border border-[#EAE0D2] shadow-[0_2px_10px_rgba(62,32,22,0.04)] hover:border-[#C9B39B] hover:shadow-[0_10px_28px_rgba(92,27,19,0.09)] hover:-translate-y-0.5 transition-all duration-200 overflow-hidden"
              >
                {/* Compact Studio Image Frame — opens detail page in new tab */}
                <Link
                  href={`/products/${product.slug}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() =>
                    trackViewContent({
                      contentIds: [product.id],
                      contentName: product.title,
                      valueRupees: product.effectivePricePaise / 100,
                      contentType: "product",
                    })
                  }
                  className="relative block h-32 sm:h-36 bg-gradient-to-b from-[#FAF6EE] to-[#F4ECDC] overflow-hidden border-b border-[#EFE6D8]"
                >
                  {product.coverImageUrl ? (
                    <img
                      src={product.coverImageUrl}
                      alt={product.title}
                      className="w-full h-full object-contain p-2.5 group-hover:scale-[1.04] transition-transform duration-300"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-[#B5A18C]">
                      <Package size={28} strokeWidth={1.5} />
                    </div>
                  )}

                  {/* Subtle Top Badges */}
                  {discountPct > 0 && (
                    <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded-full bg-emerald-600/95 backdrop-blur-xs text-white text-[9.5px] font-bold tracking-wide shadow-2xs">
                      {discountPct}% OFF
                    </span>
                  )}

                  {isVip && (
                    <span className="absolute top-2 right-2 px-1.5 py-0.5 rounded-full bg-[#FFF7DF]/95 border border-[#DFB653] text-[#8A6112] text-[9.5px] font-bold inline-flex items-center gap-0.5 shadow-2xs">
                      <Crown size={9} />
                      VIP
                    </span>
                  )}

                  {/* Low / Out of stock indicator cleanly anchored at bottom-left */}
                  {!product.inStock ? (
                    <div className="absolute inset-0 bg-stone-900/35 backdrop-blur-[1px] flex items-center justify-center">
                      <span className="px-2 py-0.5 rounded-full bg-stone-900/90 text-white text-[9.5px] font-bold uppercase tracking-wider">
                        Out of Stock
                      </span>
                    </div>
                  ) : product.stockStatus === "LOW_STOCK" ? (
                    <span className="absolute bottom-1.5 left-2 px-1.5 py-0.5 rounded-md bg-amber-500/95 text-white text-[9px] font-bold tracking-wide">
                      Only {product.stockQuantity} left
                    </span>
                  ) : null}
                </Link>

                {/* Compact Content */}
                <div className="p-2.5 sm:p-3 flex-1 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between gap-1 text-[9.5px] text-[#8E7A67] mb-0.5">
                      <span className="font-mono uppercase tracking-wider truncate">
                        {product.skuId}
                      </span>
                      {product.reviewCount > 0 ? (
                        <span className="inline-flex items-center gap-0.5 font-bold text-[#1A1008] shrink-0">
                          <Star size={10} className="fill-amber-400 text-amber-500" />
                          {product.averageRating.toFixed(1)}
                        </span>
                      ) : (
                        <span className="px-1.5 py-0.5 rounded bg-[#FAF3EA] text-[#7A5638] font-semibold shrink-0 leading-none">
                          Fresh
                        </span>
                      )}
                    </div>

                    <Link
                      href={`/products/${product.slug}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() =>
                        trackViewContent({
                          contentIds: [product.id],
                          contentName: product.title,
                          valueRupees: product.effectivePricePaise / 100,
                          contentType: "product",
                        })
                      }
                      className="block"
                    >
                      <h3 className="text-[13.5px] font-bold text-[#1D120B] leading-snug group-hover:text-[var(--pf-brown)] transition-colors line-clamp-1">
                        {product.title}
                      </h3>
                    </Link>

                    <p className="mt-0.5 text-[11px] text-[#786556] line-clamp-1">
                      {product.description}
                    </p>
                  </div>

                  {/* Sleek Price + View Details (New Tab) + Buy Now */}
                  <div className="mt-2.5 pt-2 border-t border-[#F0E7DA] flex items-center justify-between gap-1.5">
                    <div className="flex items-baseline gap-1 min-w-0 flex-wrap">
                      <span className="text-[15px] font-extrabold text-[var(--pf-brown)] leading-none">
                        {rupees(product.effectivePricePaise)}
                      </span>
                      {product.originalPricePaise > product.effectivePricePaise && (
                        <span className="text-[10.5px] text-[#9E8B7A] line-through leading-none">
                          {rupees(product.originalPricePaise)}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <Link
                        href={`/products/${product.slug}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() =>
                          trackViewContent({
                            contentIds: [product.id],
                            contentName: product.title,
                            valueRupees: product.effectivePricePaise / 100,
                            contentType: "product",
                          })
                        }
                        title="Open full product details in a new tab"
                        className="h-7 px-2 rounded-full border border-[#DFD2C2] hover:border-[var(--pf-brown)] hover:bg-[#FAF6EE] text-[#5C1B13] text-[10.5px] font-semibold inline-flex items-center gap-1 transition-colors"
                      >
                        <span>View</span>
                        <ExternalLink size={10} />
                      </Link>

                      {product.inStock ? (
                        <Link
                          href={`/products/${product.slug}/checkout?qty=1`}
                          onClick={() =>
                            trackInitiateCheckout({
                              contentIds: [product.id],
                              contentName: product.title,
                              valueRupees: product.effectivePricePaise / 100,
                              numItems: 1,
                              contentType: "product",
                            })
                          }
                          className="h-7 px-2.5 rounded-full bg-[var(--pf-brown)] hover:bg-[#48150F] text-white text-[10.5px] font-bold inline-flex items-center gap-0.5 shadow-2xs transition-colors"
                        >
                          <span>Buy</span>
                          <ArrowRight size={11} />
                        </Link>
                      ) : (
                        <span className="h-7 px-2 rounded-full bg-stone-100 text-stone-400 text-[10px] font-bold inline-flex items-center">
                          Sold Out
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </>
  );
}
