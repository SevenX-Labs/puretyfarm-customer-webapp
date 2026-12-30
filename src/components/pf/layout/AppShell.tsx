"use client";

import { useEffect } from "react";
import { useRouter, usePathname } from "next/navigation";
import { useAuth } from "@/context/AuthContext";
import { CustomerSidebar } from "./CustomerSidebar";
import { MobileNavigation } from "./MobileNavigation";

function AppShellSkeleton() {
  return (
    <div
      className="space-y-6"
      aria-busy="true"
      aria-label="Loading page content"
    >
      <div className="space-y-2.5">
        <div className="h-7 w-48 rounded-lg pf-skeleton" />
        <div className="h-4 w-72 max-w-full rounded pf-skeleton" />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <div className="h-32 rounded-[16px] pf-skeleton" />
        <div className="h-32 rounded-[16px] pf-skeleton" />
        <div className="h-32 rounded-[16px] pf-skeleton hidden lg:block" />
      </div>
      <div className="h-56 rounded-[16px] pf-skeleton" />
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { status } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const path = pathname || "";
  const isPublicPaymentRoute =
    path.startsWith("/payment/result") || path.startsWith("/payment/cashfree");

  useEffect(() => {
    if (status === "unauthenticated") {
      const redirectPath = path || "/dashboard";
      if (
        !redirectPath.startsWith("/login") &&
        !redirectPath.startsWith("/auth") &&
        !isPublicPaymentRoute
      ) {
        router.replace(`/login?redirect=${encodeURIComponent(redirectPath)}`);
      }
      return;
    }

    // Once authenticated, NEVER hijack app navigation (/dashboard, /orders, /wallet, /plans, /account)
    // to onboarding on hot refresh or page reload.
  }, [status, path, isPublicPaymentRoute, router]);

  if (status === "unauthenticated") {
    if (isPublicPaymentRoute) {
      return (
        <div className="pf-app min-h-screen flex">
          <main className="flex-1 min-w-0 pb-[88px] md:pb-0">
            <div className="max-w-[1400px] mx-auto px-4 sm:px-6 md:px-10 lg:px-12 pt-6 md:pt-8 pb-10 pf-page-in">
              {children}
            </div>
          </main>
        </div>
      );
    }
    return null;
  }

  // On public payment routes, render without sidebar while auth is still resolving
  // so SSR and the first client render match and payment status stays immediately visible.
  if (status === "loading" && isPublicPaymentRoute) {
    return (
      <div className="pf-app min-h-screen flex">
        <main className="flex-1 min-w-0 pb-[88px] md:pb-0">
          <div className="max-w-[1400px] mx-auto px-4 sm:px-6 md:px-10 lg:px-12 pt-6 md:pt-8 pb-10 pf-page-in">
            {children}
          </div>
        </main>
      </div>
    );
  }

  // SSR and the first client render both emit the same app layout shell with a
  // lightweight skeleton inside <main>, avoiding React #418 hydration mismatches,
  // avoiding a full-page spinner, and keeping private route content hidden until
  // login is confirmed.
  return (
    <div className="pf-app min-h-screen flex">
      <CustomerSidebar />
      <main className="flex-1 min-w-0 pb-[88px] md:pb-0">
        <div className="max-w-[1400px] mx-auto px-4 sm:px-6 md:px-10 lg:px-12 pt-6 md:pt-8 pb-10 pf-page-in">
          {status === "authenticated" ? children : <AppShellSkeleton />}
        </div>
      </main>
      <MobileNavigation />
    </div>
  );
}
