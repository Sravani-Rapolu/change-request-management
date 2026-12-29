"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import type { AccountInfo } from "@azure/msal-browser";
import {
  getChangeManagementGroupNames,
  hasChangeManagementAccess,
  hasImChangeAccess,
  IM_CHANGE_GROUP_NAMES,
  MYACCESS_URL,
} from "@im-change-ui/utils/access";
import {
  createImChangeMsalInstance,
  getImChangeCallbackPath,
  getImChangeClientId,
  imChangeLoginRequest,
} from "@im-change-ui/utils/moduleAuthConfig";

type ModuleAuthState = "loading" | "authorized" | "denied";

export default function ImChangeAccessGate({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  return <ModuleAccessGate key={pathname} pathname={pathname}>{children}</ModuleAccessGate>;
}

function ModuleAccessGate({ children, pathname }: { children: React.ReactNode; pathname: string }) {
  const isChangeManagement = getImChangeCallbackPath(pathname) === "/change-auth/callback";
  const groupNames = isChangeManagement ? getChangeManagementGroupNames() : IM_CHANGE_GROUP_NAMES;
  const moduleName = isChangeManagement
    ? "Change Management"
    : "Incident Management";
  const [authState, setAuthState] = useState<ModuleAuthState>("loading");
  const authenticationStarted = useRef(false);

  useEffect(() => {
    if (authenticationStarted.current) return;
    authenticationStarted.current = true;

    const authenticateModule = async () => {
      try {
        const instance = await createImChangeMsalInstance(pathname);
        await instance.handleRedirectPromise();

        const account: AccountInfo | null =
          instance.getAllAccounts().find(
            (candidate) =>
              (candidate.idTokenClaims as { aud?: string } | undefined)?.aud ===
              getImChangeClientId(pathname),
          ) ?? null;

        if (!account) {
          await instance.loginRedirect({
            scopes: [...imChangeLoginRequest.scopes],
            redirectUri: `${window.location.origin}${getImChangeCallbackPath(pathname)}`,
          });
          return;
        }

        instance.setActiveAccount(account);
        const claims = account.idTokenClaims as Record<string, unknown> | undefined;
        const roles = Array.isArray(claims?.roles)
          ? claims.roles.filter((role): role is string => typeof role === "string")
          : [];
        const groups = Array.isArray(claims?.groups)
          ? claims.groups.filter((group): group is string => typeof group === "string")
          : [];

        console.info("[IM Change Auth] Module claims", { roles, groups });

        const hasAccess = isChangeManagement
          ? hasChangeManagementAccess(roles, groups)
          : hasImChangeAccess(roles, groups);
        setAuthState(hasAccess ? "authorized" : "denied");
      } catch (error) {
        console.error("[IM Change Auth] Module sign-in failed:", error);
        setAuthState("denied");
      }
    };

    void authenticateModule();
  }, [isChangeManagement, pathname]);

  if (authState === "loading") {
    return (
      <main className="flex min-h-screen items-center justify-center bg-sky-50">
        <p className="text-sm text-slate-600">Signing in to {moduleName}...</p>
      </main>
    );
  }

  if (authState === "denied") {
    return (
      <main className="flex min-h-screen items-center justify-center bg-sky-50 px-6 py-12">
        <section className="w-full max-w-xl rounded-lg border border-sky-200 bg-white p-8 text-center shadow-sm">
          <h1 className="text-xl font-semibold text-slate-900">
            {moduleName} access required
          </h1>
          <p className="mt-3 text-sm leading-6 text-slate-600">
            Your account does not have access to {moduleName}. Request access
            to one of the following groups in MyAccess:
          </p>
          <div className="mt-4 space-y-2 rounded-lg bg-sky-50 px-4 py-3">
            {groupNames.map((name) => (
              <p key={name} className="break-words text-sm font-medium text-slate-900">{name}</p>
            ))}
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

  return <>{children}</>;
}