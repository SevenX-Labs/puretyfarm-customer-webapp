"use client";

declare global {
  interface Window {
    fbq?: (...args: unknown[]) => void;
    _fbq?: unknown;
  }
}

const memoryTrackedKeys = new Set<string>();

function callFbq(command: string, eventName: string, params?: Record<string, unknown>) {
  if (typeof window === "undefined" || typeof window.fbq !== "function") return;
  try {
    if (params) {
      window.fbq(command, eventName, params);
    } else {
      window.fbq(command, eventName);
    }
  } catch {
    // Analytics must never interrupt customer checkout or navigation.
  }
}

function runOnce(dedupeKey: string, callback: () => void) {
  if (typeof window === "undefined") return;
  const fullKey = `pf_meta_${dedupeKey}`;
  if (memoryTrackedKeys.has(fullKey)) return;

  try {
    if (window.sessionStorage.getItem(fullKey)) {
      memoryTrackedKeys.add(fullKey);
      return;
    }
    window.sessionStorage.setItem(fullKey, "1");
  } catch {
    // Ignore storage errors (private browsing / restricted storage).
  }

  memoryTrackedKeys.add(fullKey);
  callback();
}

export function trackPageView() {
  callFbq("track", "PageView");
}

export function trackSearch(searchString: string) {
  const clean = searchString.trim();
  if (!clean) return;
  callFbq("track", "Search", { search_string: clean });
}

export function trackViewContent(params: {
  contentIds: string[];
  contentName: string;
  valueRupees?: number;
  contentType?: "product" | "product_group";
}) {
  callFbq("track", "ViewContent", {
    content_ids: params.contentIds,
    content_name: params.contentName,
    content_type: params.contentType ?? "product",
    currency: "INR",
    ...(typeof params.valueRupees === "number" ? { value: params.valueRupees } : {}),
  });
}

export function trackInitiateCheckout(params: {
  contentIds?: string[];
  contentName?: string;
  valueRupees?: number;
  numItems?: number;
  contentType?: "product" | "product_group";
}) {
  callFbq("track", "InitiateCheckout", {
    currency: "INR",
    content_type: params.contentType ?? "product",
    ...(params.contentIds ? { content_ids: params.contentIds } : {}),
    ...(params.contentName ? { content_name: params.contentName } : {}),
    ...(typeof params.valueRupees === "number" ? { value: params.valueRupees } : {}),
    ...(typeof params.numItems === "number" ? { num_items: params.numItems } : {}),
  });
}

export function trackCompleteRegistrationOnce(userKey?: string) {
  runOnce(`reg_${userKey || "default"}`, () => {
    callFbq("track", "CompleteRegistration", { status: true });
  });
}

export function trackPurchaseOnce(
  dedupeKey: string,
  params: {
    valueRupees: number;
    contentIds?: string[];
    contentName?: string;
    numItems?: number;
    contentType?: "product" | "product_group";
  }
) {
  runOnce(`purchase_${dedupeKey}`, () => {
    callFbq("track", "Purchase", {
      currency: "INR",
      value: Number.isFinite(params.valueRupees) ? params.valueRupees : 0,
      content_type: params.contentType ?? "product",
      ...(params.contentIds ? { content_ids: params.contentIds } : {}),
      ...(params.contentName ? { content_name: params.contentName } : {}),
      ...(typeof params.numItems === "number" ? { num_items: params.numItems } : {}),
    });
  });
}

export function trackStartTrialOnce(
  dedupeKey: string,
  params: {
    valueRupees: number;
    contentIds?: string[];
    contentName?: string;
  }
) {
  runOnce(`trial_${dedupeKey}`, () => {
    callFbq("track", "StartTrial", {
      currency: "INR",
      value: Number.isFinite(params.valueRupees) ? params.valueRupees : 0,
      ...(params.contentIds ? { content_ids: params.contentIds } : {}),
      ...(params.contentName ? { content_name: params.contentName } : {}),
    });
  });
}

export function trackSubscribeOnce(
  dedupeKey: string,
  params: {
    valueRupees: number;
    contentIds?: string[];
    contentName?: string;
  }
) {
  runOnce(`subscribe_${dedupeKey}`, () => {
    callFbq("track", "Subscribe", {
      currency: "INR",
      value: Number.isFinite(params.valueRupees) ? params.valueRupees : 0,
      ...(params.contentIds ? { content_ids: params.contentIds } : {}),
      ...(params.contentName ? { content_name: params.contentName } : {}),
    });
  });
}

export function trackFindLocation(params: {
  searchString: string;
  serviceable?: boolean;
  areaName?: string;
}) {
  callFbq("track", "FindLocation", {
    search_string: params.searchString,
    ...(typeof params.serviceable === "boolean" ? { serviceable: params.serviceable } : {}),
    ...(params.areaName ? { area_name: params.areaName } : {}),
  });
}

export function trackContact(params: {
  channel: "whatsapp" | "phone";
  label?: string;
}) {
  callFbq("track", "Contact", {
    content_category: params.channel,
    ...(params.label ? { content_name: params.label.slice(0, 80) } : {}),
  });
}
