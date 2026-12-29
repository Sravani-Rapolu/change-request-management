"use client";

/**
 * Network Planning Access Gate Component
 * 
 * Handles module-specific authentication and group-based access control.
 * 
 * Flow:
 * 1. Check if user is logged in to Network Planning module
 * 2. If not, trigger MSAL loginRedirect()
 * 3. After login, extract groups from ID token
 * 4. Validate against Network Planning access groups
 * 5. Show content if authorized, fallback message if denied
 */

import { useEffect, useRef, useState } from "react";
import {
  hasNetworkPlanningAccess,
  MYACCESS_URL,
} from "@network-planning/utils/access";
import {
  createNetworkPlanningMsalInstance,
  loadNetworkPlanningAuthSettings,
  networkPlanningLoginRequest,
} from "@network-planning/utils/moduleAuthConfig";
import type { AccountInfo } from "@azure/msal-browser";

type ModuleAuthState = "loading" | "authorized" | "denied";

export default function NetworkPlanningAccessGate({
  children,
}: {
  children: React.ReactNode;
}) {
  const [authState, setAuthState] = useState<ModuleAuthState>("loading");
  const [groupNames, setGroupNames] = useState<string[]>([]);
  const authenticationStarted = useRef(false);

  useEffect(() => {
    if (authenticationStarted.current) return;
    authenticationStarted.current = true;

    const authenticateModule = async () => {
      try {
        const settings = await loadNetworkPlanningAuthSettings();
        setGroupNames(settings.groupNames);
        // Get Network Planning MSAL instance
        const instance = await createNetworkPlanningMsalInstance();
        
        // Handle redirect promise from login callback
        await instance.handleRedirectPromise();

        // MSAL shares account entities across client IDs on the same origin, so an
        // account is only ours if it carries an ID token issued to this app.
        const account: AccountInfo | null =
          instance
            .getAllAccounts()
            .find(
              (candidate) =>
                (candidate.idTokenClaims as { aud?: string } | undefined)
                  ?.aud === settings.clientId,
            ) ?? null;

        if (!account) {
          sessionStorage.removeItem("network-planning-auth-complete");
          await instance.loginRedirect({
            scopes: [...networkPlanningLoginRequest.scopes],
          });
          return;
        }

        // Set active account and extract claims
        instance.setActiveAccount(account);
        sessionStorage.setItem("network-planning-auth-complete", "1");
        const claims = account.idTokenClaims as
          | Record<string, unknown>
          | undefined;
        
        // Extract roles and groups from ID token
        const roles = Array.isArray(claims?.roles)
          ? (claims.roles as string[])
          : [];
        const groups = Array.isArray(claims?.groups)
          ? (claims.groups as string[])
          : [];

        console.info("[Network Planning Auth] Module claims", {
          roles,
          groups,
        });

        // Check if user has access based on groups
        setAuthState(
          hasNetworkPlanningAccess(
            roles,
            groups,
            settings,
            typeof claims?.aud === "string" ? claims.aud : undefined,
          ) ? "authorized" : "denied",
        );
      } catch (error) {
        console.error("[Network Planning Auth] Module sign-in failed:", error);
        setAuthState("denied");
      }
    };

    void authenticateModule();
  }, []);

  // Loading state: User is signing in
  if (authState === "loading") {
    return (
      <main className="flex min-h-screen items-center justify-center bg-sky-50">
        <div className="text-center">
          <p className="text-sm text-slate-600">Signing in to Network Planning...</p>
        </div>
      </main>
    );
  }

  // Denied state: User doesn't have required group access
  if (authState === "denied") {
    return (
      <main className="flex min-h-screen items-center justify-center bg-sky-50 px-6 py-12">
        <section className="w-full max-w-xl rounded-xl border border-sky-200 bg-white p-8 text-center shadow-sm">
          <h1 className="text-xl font-semibold text-slate-900">
            Network Planning access required
          </h1>
          <p className="mt-3 text-sm leading-6 text-slate-600">
            Your account does not have access to Network Planning. Request access
            to the following groups in MyAccess:
          </p>
          <div className="mt-4 space-y-2 rounded-lg bg-sky-50 px-4 py-3">
            <p className="text-sm font-semibold text-slate-900">
              {groupNames[0]}
            </p>
            <p className="text-xs text-slate-600">
              or {groupNames[1]}
            </p>
          </div>
          <a
            href={MYACCESS_URL}
            target="_blank"
            rel="noreferrer"
            className="mt-6 inline-flex rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-blue-700"
          >
            Request access in MyAccess
          </a>
        </section>
      </main>
    );
  }

  // Authorized state: Render children
  return <>{children}</>;
}
