"use client";

import { useEffect, useRef, useState, createContext, useContext, type ReactNode } from "react";

type LenisInstance = {
  scrollTo: (
    target: string | number | HTMLElement,
    options?: {
      offset?: number;
      duration?: number;
      immediate?: boolean;
      easing?: (t: number) => number;
    }
  ) => void;
  on: (event: string, cb: () => void) => void;
  raf: (time: number) => void;
  resize: () => void;
  stop: () => void;
  start: () => void;
  destroy: () => void;
};

interface LenisContextType {
  lenis: LenisInstance | null;
  scrollTo: (
    target: string | number | HTMLElement,
    options?: { offset?: number; duration?: number; immediate?: boolean }
  ) => void;
  stop: () => void;
  start: () => void;
}

function getNavbarOffset(): number {
  if (typeof window === "undefined") return -75;
  return window.innerWidth < 768 ? -64 : -75;
}

function nativeScrollTo(
  target: string | number | HTMLElement,
  options?: { offset?: number; immediate?: boolean }
) {
  if (typeof window === "undefined") return;
  const behavior: ScrollBehavior = options?.immediate ? "auto" : "smooth";
  const offset = options?.offset ?? getNavbarOffset();

  if (typeof target === "number") {
    window.scrollTo({ top: target, behavior });
    return;
  }

  const el = typeof target === "string" ? document.querySelector(target) : target;
  if (!el) return;
  const top = Math.max(0, el.getBoundingClientRect().top + window.scrollY + offset);
  window.scrollTo({ top, behavior });
}

export const LenisContext = createContext<LenisContextType>({
  lenis: null,
  scrollTo: (target, options) => nativeScrollTo(target, options),
  stop: () => {},
  start: () => {},
});

export function useLenis() {
  return useContext(LenisContext);
}

export function SmoothScrollProvider({ children }: { children: ReactNode }) {
  const lenisRef = useRef<LenisInstance | null>(null);
  const [lenisInstance, setLenisInstance] = useState<LenisInstance | null>(null);

  useEffect(() => {
    // Keep browser native scroll restoration so Back always restores scroll position.
    if (typeof window !== "undefined" && "scrollRestoration" in window.history) {
      window.history.scrollRestoration = "auto";
    }

    // Handle initial hash links (e.g. /#pricing) including dynamically loaded sections.
    let hashCancelled = false;
    let hashTimer: number | null = null;
    if (typeof window !== "undefined" && window.location.hash) {
      const hash = window.location.hash;
      const tryScrollToHash = (attemptsLeft: number) => {
        if (hashCancelled) return;
        const el = document.querySelector(hash);
        if (el) {
          const offset = getNavbarOffset();
          if (lenisRef.current) {
            lenisRef.current.scrollTo(el as HTMLElement, { offset, immediate: true });
          } else {
            const top = Math.max(0, el.getBoundingClientRect().top + window.scrollY + offset);
            window.scrollTo({ top, behavior: "auto" });
          }
          return;
        }
        if (attemptsLeft > 0) {
          hashTimer = window.setTimeout(() => tryScrollToHash(attemptsLeft - 1), 150);
        }
      };
      tryScrollToHash(25);
    }

    // Smooth scroll for internal anchor links (e.g. /#pricing, #how-it-works)
    const handleAnchorClick = (e: MouseEvent) => {
      const target = (e.target as HTMLElement).closest("a");
      if (!target) return;
      const href = target.getAttribute("href");
      if (!href) return;

      if (href === "/" && (window.location.pathname === "/" || window.location.pathname === "")) {
        e.preventDefault();
        if (lenisRef.current) {
          lenisRef.current.scrollTo(0, {
            offset: 0,
            duration: 1.0,
            easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
          });
        } else {
          window.scrollTo({ top: 0, behavior: "smooth" });
        }
        return;
      }

      const isInternalHash =
        href.startsWith("#") ||
        (href.startsWith("/#") &&
          (window.location.pathname === "/" || window.location.pathname === ""));

      if (isInternalHash) {
        const hash = href.includes("#") ? href.substring(href.indexOf("#")) : "";
        if (!hash || hash === "#") return;
        const targetElement = document.querySelector(hash);
        if (targetElement) {
          e.preventDefault();
          const offset = getNavbarOffset();
          window.history.replaceState(null, "", hash);
          if (lenisRef.current) {
            lenisRef.current.scrollTo(targetElement as HTMLElement, {
              offset,
              duration: 1.0,
              easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
            });
          } else {
            nativeScrollTo(targetElement as HTMLElement, { offset });
          }
        }
      }
    };

    document.addEventListener("click", handleAnchorClick);

    // Only lazily load Lenis on desktop when reduced motion is off.
    const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const isDesktop = window.innerWidth >= 1024;
    let disposed = false;
    let cleanupLenis: (() => void) | null = null;
    let idleHandle: number | null = null;

    if (!prefersReducedMotion && isDesktop) {
      const startLenis = async () => {
        if (disposed) return;
        try {
          const [{ default: Lenis }] = await Promise.all([
            import("lenis"),
            import("lenis/dist/lenis.css"),
          ]);
          if (disposed) return;

          document.documentElement.classList.add("lenis", "lenis-smooth");
          const lenis: LenisInstance = new Lenis({
            duration: 1.1,
            easing: (t: number) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
            orientation: "vertical",
            gestureOrientation: "vertical",
            smoothWheel: true,
            wheelMultiplier: 1.0,
            syncTouch: false,
            autoRaf: true,
            overscroll: true,
            autoResize: true,
          });

          lenisRef.current = lenis;
          setLenisInstance(lenis);

          const handleResize = () => lenis.resize();
          window.addEventListener("resize", handleResize);

          cleanupLenis = () => {
            window.removeEventListener("resize", handleResize);
            document.documentElement.classList.remove("lenis", "lenis-smooth");
            lenis.destroy();
            lenisRef.current = null;
            setLenisInstance(null);
          };
        } catch {
          // Native smooth scrolling remains active as fallback
        }
      };

      const ric = (window as unknown as { requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number }).requestIdleCallback;
      if (ric) {
        idleHandle = ric(() => void startLenis(), { timeout: 2500 });
      } else {
        idleHandle = window.setTimeout(() => void startLenis(), 1200);
      }
    }

    return () => {
      hashCancelled = true;
      if (hashTimer !== null) window.clearTimeout(hashTimer);
      disposed = true;
      document.removeEventListener("click", handleAnchorClick);
      if (idleHandle !== null) {
        const cic = (window as unknown as { cancelIdleCallback?: (id: number) => void }).cancelIdleCallback;
        if (cic) cic(idleHandle);
        window.clearTimeout(idleHandle);
      }
      cleanupLenis?.();
    };
  }, []);

  const scrollTo = (
    target: string | number | HTMLElement,
    options?: { offset?: number; duration?: number; immediate?: boolean }
  ) => {
    const offset = options?.offset ?? getNavbarOffset();
    if (lenisRef.current) {
      lenisRef.current.scrollTo(target as HTMLElement, {
        offset,
        duration: options?.duration ?? 1.0,
        immediate: options?.immediate ?? false,
        easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      });
      return;
    }
    nativeScrollTo(target, { offset, immediate: options?.immediate });
  };

  const stop = () => lenisRef.current?.stop();
  const start = () => lenisRef.current?.start();

  return (
    <LenisContext.Provider value={{ lenis: lenisInstance, scrollTo, stop, start }}>
      {children}
    </LenisContext.Provider>
  );
}
