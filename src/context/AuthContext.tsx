"use client";

import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from "react";
import { useRouter } from "next/navigation";
import { authApi } from "@/features/auth/api/authApi";
import { profileApi, CustomerProfile } from "@/features/profile/api/profileApi";
import { locationApi, CustomerAddress } from "@/features/location/api/locationApi";
import { manageDeliveryApi } from "@/features/delivery/api/manageDeliveryApi";
import { accountApi } from "@/features/account/api/accountApi";
import { tokenStorage } from "@/lib/auth/tokenStorage";
import { useRealtimeSync } from "@/lib/useRealtimeSync";
import {
  bootstrapAuthSession,
  endAuthSession,
  isDefiniteRefreshRejection,
  refreshSession,
  subscribeToAuthSession,
} from "@/lib/auth/refreshSession";
import { clearUserCache, clearAllCache, setCacheData, getCacheData, getScopedKey } from "@/lib/cache/swrCache";
import { ordersApi } from "@/features/orders/api/ordersApi";
import { walletApi } from "@/features/wallet/api/walletApi";
import { User, OnboardingStatus } from "@/types/models";

export interface AuthUser extends User {
  mobile?: string;
  emailVerified?: boolean;
  role?: string;
}

interface AuthContextType {
  user: AuthUser | null;
  status: "loading" | "authenticated" | "unauthenticated";
  loading: boolean;
  isProfileLoaded: boolean;
  authError: string | null;
  isLoggedIn: boolean;
  refreshUser: () => Promise<AuthUser | null>;
  retryAuth: () => Promise<void>;
  logout: () => Promise<void>;
  setUser: React.Dispatch<React.SetStateAction<AuthUser | null>>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

interface UserDataInput {
  id?: string;
  mobile?: string;
  phone?: string;
  name?: string | null;
  email?: string | null;
  emailVerified?: boolean;
  avatarUrl?: string;
  role?: string;
  gender?: string;
  dob?: string;
  membershipType?: "NORMAL" | "VIP";
  onboardingStep?: OnboardingStatus | string;
  createdAt?: string;
  updatedAt?: string;
}

interface NormalizeUserOptions {
  profileFetchFailed?: boolean;
  addressesFetchFailed?: boolean;
}

function clearClientAuthCaches() {
  ordersApi.clearCache();
  walletApi.clearCache();
  locationApi.clearAddressesCache();
  manageDeliveryApi.clearCache();
  clearAllCache();
}

function normalizeCustomerUser(
  data: UserDataInput,
  profile?: CustomerProfile | null,
  addresses?: CustomerAddress[],
  hasActivePlan?: boolean,
  prevUser?: AuthUser | null,
  options?: NormalizeUserOptions
): AuthUser {
  const resolvedId = profile?.userId || data.id || prevUser?.id || "";
  const sameUser = Boolean(prevUser && prevUser.id && prevUser.id === resolvedId);
  const mobile =
    profile?.mobile ||
    data.mobile ||
    data.phone ||
    (sameUser ? prevUser?.mobile || prevUser?.phone : undefined) ||
    "";

  let fullName = "";
  if (profile && (profile.firstName || profile.lastName)) {
    fullName = `${profile.firstName || ""} ${profile.lastName || ""}`.trim();
  } else if (data.name && data.name.trim()) {
    fullName = data.name.trim();
  } else if (sameUser && prevUser?.name && !prevUser.name.startsWith("Customer")) {
    fullName = prevUser.name.trim();
  }

  const isPlaceholder =
    !fullName ||
    fullName.startsWith("Customer (") ||
    fullName.toLowerCase() === "customer" ||
    fullName.toLowerCase() === "customer user";

  // Only derive "Customer (1566)" fallback if profile truly has no name
  const displayName = fullName || (mobile ? `Customer (${mobile.slice(-4)})` : "Customer");

  const backendStep =
    data.onboardingStep === "profile_pending" ||
    data.onboardingStep === "location_pending" ||
    data.onboardingStep === "complete"
      ? (data.onboardingStep as OnboardingStatus)
      : undefined;

  // Profile setup is required unless backend already verified profile completion,
  // or a transient network error (not 404) prevented confirming absence.
  const isProfileConfirmedMissing =
    (!profile && !options?.profileFetchFailed && !backendStep) ||
    backendStep === "profile_pending" ||
    ((profile || !options?.profileFetchFailed) && (isPlaceholder || fullName.length === 0));

  let onboardingStep: OnboardingStatus = "complete";
  if (isProfileConfirmedMissing) {
    onboardingStep = "profile_pending";
  } else if (options?.profileFetchFailed && !profile && !fullName) {
    onboardingStep =
      backendStep ||
      (sameUser ? prevUser?.onboardingStep : undefined) ||
      "complete";
  } else if (backendStep === "complete") {
    onboardingStep = "complete";
  } else {
    const isMarkedCompleted =
      typeof window !== "undefined" &&
      (window.localStorage.getItem("pf_onboarding_completed") === "true" ||
       window.sessionStorage.getItem("pf_onboarding_completed") === "true");

    if (!isMarkedCompleted && !hasActivePlan && !options?.addressesFetchFailed) {
      const hasAddress = Array.isArray(addresses) && addresses.length > 0;
      if (!hasAddress) {
        onboardingStep = "location_pending";
      }
    }
  }

  const avatar =
    profile?.profileImageUrl ||
    data.avatarUrl ||
    (sameUser ? prevUser?.avatarUrl : undefined) ||
    undefined;

  return {
    id: resolvedId,
    phone: mobile,
    mobile: mobile,
    name: displayName,
    email:
      profile?.email ||
      (data.email ? String(data.email) : undefined) ||
      (sameUser ? prevUser?.email : undefined),
    emailVerified: Boolean(
      profile?.emailVerified ??
        data.emailVerified ??
        (sameUser ? prevUser?.emailVerified : false)
    ),
    avatarUrl: avatar,
    role: data.role || (sameUser ? prevUser?.role : undefined) || "CUSTOMER",
    gender: profile?.gender?.toLowerCase() || data.gender || (sameUser ? prevUser?.gender : undefined),
    dob: profile?.dateOfBirth
      ? profile.dateOfBirth.split("T")[0]
      : data.dob || (sameUser ? prevUser?.dob : undefined),
    onboardingStep,
    membershipType:
      profile?.membershipType ||
      data.membershipType ||
      (sameUser ? prevUser?.membershipType : undefined),
    createdAt: profile?.createdAt || data.createdAt || (sameUser ? prevUser?.createdAt : undefined),
    updatedAt: profile?.updatedAt || data.updatedAt || (sameUser ? prevUser?.updatedAt : undefined),
  };
}

function areUsersEqual(a: AuthUser | null, b: AuthUser | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.id === b.id &&
    a.name === b.name &&
    a.email === b.email &&
    a.avatarUrl === b.avatarUrl &&
    a.mobile === b.mobile &&
    a.role === b.role &&
    a.onboardingStep === b.onboardingStep &&
    a.emailVerified === b.emailVerified &&
    a.membershipType === b.membershipType
  );
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [status, setStatus] = useState<"loading" | "authenticated" | "unauthenticated">("loading");
  const [isProfileLoaded, setIsProfileLoaded] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const userRef = useRef<AuthUser | null>(null);
  useEffect(() => {
    userRef.current = user;
  }, [user]);

  const router = useRouter();
  const inFlightProfilePromiseRef = useRef<Promise<AuthUser | null> | null>(null);
  const sessionEpochRef = useRef<number>(0);

  const fetchFullUserProfile = useCallback(async (): Promise<AuthUser | null> => {
    if (inFlightProfilePromiseRef.current) {
      return inFlightProfilePromiseRef.current;
    }

    const sessionEpoch = sessionEpochRef.current;
    const holder: { promise: Promise<AuthUser | null> | null } = { promise: null };

    const promise = (async () => {
      try {
        let profileFetchFailed = false;
        let addressesFetchFailed = false;

        // Fast core identity bootstrap: only 2 requests instead of blocking on all 5.
        const [authData, fetchedProfile] = await Promise.all([
          authApi.getMe().catch(() => null),
          profileApi.getProfile().catch((): CustomerProfile | null => {
            profileFetchFailed = true;
            return null;
          }),
        ]);

        if (sessionEpochRef.current !== sessionEpoch) {
          return null;
        }

        if (!authData || !authData.id) return null;

        const profileKey = getScopedKey(authData.id, "profile");
        const profileData =
          fetchedProfile ||
          (profileFetchFailed
            ? getCacheData<CustomerProfile>(profileKey) ?? null
            : null);

        if (fetchedProfile || !profileFetchFailed) {
          setIsProfileLoaded(true);
        }
        if (fetchedProfile) {
          setCacheData(profileKey, fetchedProfile);
        }

        // Only check addresses / active plan when onboarding is not already known complete.
        const isMarkedCompleted =
          typeof window !== "undefined" &&
          (window.localStorage.getItem("pf_onboarding_completed") === "true" ||
            window.sessionStorage.getItem("pf_onboarding_completed") === "true");
        const knownComplete =
          isMarkedCompleted || authData.onboardingStep === "complete";

        let addresses: CustomerAddress[] = [];
        let hasActivePlan = knownComplete;

        if (!knownComplete) {
          const [addrRes, manageDeliveryRes] = await Promise.all([
            locationApi.getAddresses().catch(() => {
              addressesFetchFailed = true;
              return [] as CustomerAddress[];
            }),
            manageDeliveryApi.getManageDelivery().catch(() => null),
          ]);
          if (sessionEpochRef.current !== sessionEpoch) {
            return null;
          }
          addresses = addrRes;
          hasActivePlan = Boolean(manageDeliveryRes?.activePlan);
        }

        const normalized = normalizeCustomerUser(
          authData as UserDataInput,
          profileData,
          addresses,
          hasActivePlan,
          userRef.current,
          { profileFetchFailed, addressesFetchFailed }
        );
        return normalized;
      } finally {
        if (inFlightProfilePromiseRef.current === holder.promise) {
          inFlightProfilePromiseRef.current = null;
        }
      }
    })();

    holder.promise = promise;
    inFlightProfilePromiseRef.current = promise;
    return promise;
  }, []);

  const refreshUser = useCallback(async (): Promise<AuthUser | null> => {
    try {
      if (!tokenStorage.getAccessToken() && tokenStorage.getRefreshToken()) {
        await refreshSession();
      }

      if (tokenStorage.getAccessToken()) {
        const sessionEpoch = sessionEpochRef.current;
        const authUser = await fetchFullUserProfile();
        if (sessionEpochRef.current !== sessionEpoch) {
          return null;
        }
        if (authUser) {
          setUser((prev) => (areUsersEqual(prev, authUser) ? prev : authUser));
          setAuthError(null);
          setStatus("authenticated");
          return authUser;
        }
      }

      if (tokenStorage.hasAccessToken()) {
        return userRef.current;
      }

      setUser(null);
      setIsProfileLoaded(false);
      setStatus("unauthenticated");
      return null;
    } catch (err) {
      console.warn("[AuthContext] Could not refresh the user profile:", err);
      return userRef.current;
    }
  }, [fetchFullUserProfile]);

  const checkSession = useCallback(async () => {
    try {
      if (tokenStorage.getRefreshToken()) {
        try {
          const sessionEpoch = sessionEpochRef.current;
          const result = await bootstrapAuthSession(async () => {
            const authUser = await fetchFullUserProfile();
            if (sessionEpochRef.current !== sessionEpoch || !authUser) {
              throw new Error("The authenticated customer profile was unavailable.");
            }
            return authUser;
          });
          if (sessionEpochRef.current !== sessionEpoch) return;
          if (result.status === "authenticated" && result.value) {
            const nextUser = result.value as AuthUser;
            setUser((prev) => (areUsersEqual(prev, nextUser) ? prev : nextUser));
            setStatus("authenticated");
            setAuthError(null);
            return;
          }
        } catch {
          // Token bootstrap failed or expired; fall through to next checks
        }
      }

      if (tokenStorage.getAccessToken()) {
        try {
          const sessionEpoch = sessionEpochRef.current;
          const authUser = await fetchFullUserProfile();
          if (sessionEpochRef.current !== sessionEpoch) return;
          if (authUser) {
            setUser((prev) => (areUsersEqual(prev, authUser) ? prev : authUser));
            setStatus("authenticated");
            setAuthError(null);
            return;
          }
        } catch {}
      }

      if (!tokenStorage.getRefreshToken() && !tokenStorage.getAccessToken()) {
        sessionEpochRef.current += 1;
        inFlightProfilePromiseRef.current = null;
        clearClientAuthCaches();
        if (typeof window !== "undefined") {
          fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
        }
        tokenStorage.clearTokens();
        setUser(null);
        setIsProfileLoaded(false);
        setStatus("unauthenticated");
        setAuthError(null);
      } else {
        setStatus("authenticated");
      }
    } catch (err: any) {
      if (isDefiniteRefreshRejection(err)) {
        sessionEpochRef.current += 1;
        inFlightProfilePromiseRef.current = null;
        clearClientAuthCaches();
        tokenStorage.clearTokens();
        setUser(null);
        setIsProfileLoaded(false);
        setStatus("unauthenticated");
      } else if (tokenStorage.hasAccessToken() || Boolean(tokenStorage.getRefreshToken())) {
        setStatus("authenticated");
      } else {
        setStatus("unauthenticated");
      }
    }
  }, [fetchFullUserProfile]);

  useEffect(() => {
    let mounted = true;
    queueMicrotask(() => {
      if (mounted) void checkSession();
    });
    return () => {
      mounted = false;
    };
  }, [checkSession]);

  useRealtimeSync(() => {
    if (status === "authenticated" && tokenStorage.getAccessToken()) {
      refreshUser();
    }
  }, { intervalMs: 120000, enabled: status === "authenticated", events: ["wallet.updated", "plan.updated"] });

  useEffect(
    () =>
      subscribeToAuthSession((event) => {
        if (event.type === "ended") {
          sessionEpochRef.current += 1;
          inFlightProfilePromiseRef.current = null;
          clearClientAuthCaches();
          setUser(null);
          setIsProfileLoaded(false);
          setStatus("unauthenticated");
          setAuthError(null);
          return;
        }

        const sessionEpoch = sessionEpochRef.current;
        void fetchFullUserProfile()
          .then((authUser) => {
            if (sessionEpochRef.current !== sessionEpoch) return;
            if (authUser) {
              setUser((prev) => (areUsersEqual(prev, authUser) ? prev : authUser));
            }
            setStatus(authUser ? "authenticated" : "unauthenticated");
            setAuthError(null);
          })
          .catch((err) => {
            console.warn("[AuthContext] Could not load the updated session:", err);
          });
      }),
    [fetchFullUserProfile]
  );

  const logout = useCallback(async () => {
    sessionEpochRef.current += 1;
    inFlightProfilePromiseRef.current = null;
    try {
      const currentId = userRef.current?.id;
      if (currentId) clearUserCache(currentId);
      clearClientAuthCaches();
      await authApi.logout();
      await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    } catch (err) {
      console.error("Logout request failed:", err);
    } finally {
      try {
        if (typeof window !== "undefined") {
          window.localStorage.removeItem("pf_onboarding_completed");
          window.sessionStorage.removeItem("pf_onboarding_completed");
        }
        endAuthSession();
      } catch (err) {
        console.error("Could not clear all local auth storage:", err);
      } finally {
        setUser(null);
        setIsProfileLoaded(false);
        setStatus("unauthenticated");
        setAuthError(null);
        router.push("/login");
        router.refresh();
      }
    }
  }, [router]);

  return (
    <AuthContext.Provider
      value={{
        user,
        status,
        loading: status === "loading",
        isProfileLoaded,
        authError,
        isLoggedIn: Boolean(user),
        refreshUser,
        retryAuth: checkSession,
        logout,
        setUser,
      }}
    >
      {children}
      {status === "loading" && authError && (
        <div
          role="alert"
          className="fixed bottom-4 left-1/2 z-[100] flex -translate-x-1/2 items-center gap-3 rounded-xl border border-[#e7d8c5] bg-[#fffdf8] px-4 py-3 text-sm text-[#24130f] shadow-lg"
        >
          <span>{authError}</span>
          <button
            type="button"
            onClick={() => {
              setAuthError(null);
              void checkSession();
            }}
            className="font-semibold text-[#7a2417] underline underline-offset-2"
          >
            Retry
          </button>
        </div>
      )}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
