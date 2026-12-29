"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import type { IPublicClientApplication } from "@azure/msal-browser";
import { createMsalInstance, ensureRedirectHandled, loginRequest } from "@disconnect/utils/msal-config";
import {
  useAuthStore,
  buildAuthAccount,
  type AuthStatus,
  type AuthAccount,
} from "@disconnect/store/authStore";

// ---------- Context ----------

interface AuthContextValue {
  status: AuthStatus;
  account: AuthAccount | null;
  msalInstance: IPublicClientApplication | null;
  login: () => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue>({
  status: "initializing",
  account: null,
  msalInstance: null,
  login: async () => {},
  logout: () => {},
});

export const useAuth = () => useContext(AuthContext);

// ---------- Provider ----------

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [msalInstance, setMsalInstance] = useState<IPublicClientApplication | null>(null);
  const initStarted = useRef(false);

  const status = useAuthStore((s) => s.status);
  const account = useAuthStore((s) => s.account);
  const setStatus = useAuthStore((s) => s.setStatus);
  const setAccount = useAuthStore((s) => s.setAccount);
  const setRedirectInProgress = useAuthStore((s) => s.setRedirectInProgress);
  const logoutStore = useAuthStore((s) => s.logout);

  // --- MSAL Initialization & Redirect Handling ---
  useEffect(() => {
    if (initStarted.current) return;
    initStarted.current = true;

    (async () => {
      try {
        const instance = await createMsalInstance();
        await ensureRedirectHandled();
        setMsalInstance(instance);

        // After redirect handling, check for existing accounts
        const accounts = instance.getAllAccounts();
        if (accounts.length > 0) {
          const active = instance.getActiveAccount() ?? accounts[0];
          instance.setActiveAccount(active);

          const authAccount = buildAuthAccount(active as unknown as Parameters<typeof buildAuthAccount>[0]);
          setAccount(authAccount);
          setStatus("authenticated");
        } else {
          setStatus("unauthenticated");
        }
      } catch (e) {
        console.error("[Auth] MSAL initialization failed:", e);
        setStatus("unauthenticated");
      }
    })();
  }, [setStatus, setAccount, setRedirectInProgress]);

  // --- Login ---
  const login = useCallback(async () => {
    if (!msalInstance) return;
    setStatus("authenticating");
    setRedirectInProgress(true);
    try {
      await msalInstance.loginRedirect({
        scopes: [...loginRequest.scopes],
      });
    } catch (e) {
      console.error("[Auth] Login redirect failed:", e);
      setStatus("unauthenticated");
      setRedirectInProgress(false);
    }
  }, [msalInstance, setStatus, setRedirectInProgress]);

  // --- Logout ---
  const logout = useCallback(() => {
    if (!msalInstance) return;
    // Clear app-level session data
    if (typeof window !== "undefined") {
      sessionStorage.removeItem("selectedRole");
      sessionStorage.removeItem("selectedOrderingSystem");
    }
    logoutStore();
    msalInstance.logoutRedirect({ postLogoutRedirectUri: window.location.origin });
  }, [msalInstance, logoutStore]);

  // --- Context value (stable reference) ---
  const contextValue: AuthContextValue = React.useMemo(
    () => ({ status, account, msalInstance, login, logout }),
    [status, account, msalInstance, login, logout]
  );

  return (
    <AuthContext.Provider value={contextValue}>
      {children}
    </AuthContext.Provider>
  );
}
