"use client";

import { useEffect, useRef, useState } from "react";
import type { AccountInfo } from "@azure/msal-browser";
import { usePathname, useRouter } from "next/navigation";
import { buildAuthAccount } from "@/modules/disconnect/store/authStore";
import {
  buildInventoryAccess,
  DEMARC_ROLE,
  INVENTORY_ROLE,
  type InventoryAccess,
} from "@/modules/inventory/hooks/useInventoryAccess";
import { useInventoryAuthStore } from "@/modules/inventory/store/inventoryAuthStore";
import {
  rememberInventoryPostLoginPath,
  createInventoryMsalInstance,
  INVENTORY_CLIENT_ID,
  INVENTORY_MYACCESS_URL,
  inventoryLoginRequest,
  getInventoryAccessGroupNames,
} from "@/modules/inventory/utils/moduleAuthConfig";

function getRequiredRolesForPath(pathname: string): Array<typeof DEMARC_ROLE | typeof INVENTORY_ROLE> {
  if (pathname.startsWith("/inventory/demarc")) {
    return [DEMARC_ROLE];
  }

  if (
    pathname.startsWith("/inventory/upload") ||
    pathname.startsWith("/inventory/catalog") ||
    pathname.startsWith("/inventory/inventory-training") ||
    pathname.startsWith("/inventory/ai-image-analyzer") ||
    pathname.startsWith("/inventory/kpi-intelligence")
  ) {
    return [INVENTORY_ROLE];
  }

  return [DEMARC_ROLE, INVENTORY_ROLE];
}

function getAccessRequiredTitle(pathname: string): string {
  if (pathname.startsWith("/inventory/demarc")) {
    return "Demarc access required";
  }

  return "Inventory access required";
}

function getAccessRequiredPageLabel(pathname: string): string {
  if (pathname.startsWith("/inventory/demarc")) {
    return "Demarc";
  }

  return "Inventory";
}

// Resolves inventory SSO, then shows the current page only when the
// required scoped role is present.
export default function InventoryAccessGate({
  children,
  accessPath,
  embedded = false,
  redirectTo,
  onNavigate,
}: {
  children: React.ReactNode;
  accessPath?: string;
  embedded?: boolean;
  redirectTo?: string;
  onNavigate?: () => void;
}) {
  const pathname = usePathname() || "/inventory";
  const router = useRouter();
  const protectedPath = accessPath ?? pathname;
  const authenticationStarted = useRef(false);
  const navigatedPath = useRef<string | null>(null);
  const setInventoryAccount = useInventoryAuthStore((state) => state.setAccount);
  const setInventoryStatus = useInventoryAuthStore((state) => state.setStatus);
  const [access, setAccess] = useState<InventoryAccess | null>(null);

  useEffect(() => {
    if (authenticationStarted.current) return;
    authenticationStarted.current = true;

    const authenticateModule = async () => {
      try {
        const instance = await createInventoryMsalInstance();
        const redirectResult = await instance.handleRedirectPromise({
          navigateToLoginRequestUrl: false,
        });

        const activeAccount = instance.getActiveAccount();
        const account: AccountInfo | null =
          redirectResult?.account ??
          (activeAccount &&
          (activeAccount.idTokenClaims as { aud?: string } | undefined)?.aud === INVENTORY_CLIENT_ID
            ? activeAccount
            : null) ??
          instance.getAllAccounts().find(
            (candidate) =>
              (candidate.idTokenClaims as { aud?: string } | undefined)?.aud === INVENTORY_CLIENT_ID,
          ) ?? null;

        if (!account) {
          setInventoryStatus("authenticating");
          rememberInventoryPostLoginPath(pathname);
          await instance.loginRedirect({
            scopes: [...inventoryLoginRequest.scopes],
          });
          return;
        }

        instance.setActiveAccount(account);
        const authAccount = buildAuthAccount(account as Parameters<typeof buildAuthAccount>[0]);
        setInventoryAccount(authAccount);
        setInventoryStatus("authenticated");
        setAccess(buildInventoryAccess({
          roles: authAccount.roles,
          groups: authAccount.groups,
          resolved: true,
        }));
      } catch (error) {
        console.error("[Inventory Auth] Module sign-in failed:", error);
        setInventoryAccount(null);
        setInventoryStatus("unauthenticated");
        setAccess(buildInventoryAccess({ roles: [], resolved: true }));
      }
    };

    void authenticateModule();
  }, [pathname, setInventoryAccount, setInventoryStatus]);

  const resolved = access?.resolved ?? false;
  const allowed = access?.isRouteAllowed(protectedPath) ?? false;
  useEffect(() => {
    if (resolved && allowed && redirectTo && navigatedPath.current !== redirectTo) {
      navigatedPath.current = redirectTo;
      onNavigate?.();
      router.push(redirectTo);
    }
  }, [resolved, allowed, redirectTo, router, onNavigate]);

  const missingRoles = access
    ? getRequiredRolesForPath(protectedPath).filter((role) =>
        role === DEMARC_ROLE ? !access.hasDemarc : !access.hasInventory,
      )
    : [];

  if (!resolved) {
    return (
      <main className={`flex items-center justify-center ${embedded ? "min-h-full" : "min-h-screen bg-sky-50"}`}>
        <p className="text-sm text-slate-600">Signing in to Inventory...</p>
      </main>
    );
  }

  if (!allowed) {
    return (
      <main className={`flex items-center justify-center px-6 py-12 ${embedded ? "min-h-full" : "min-h-screen bg-sky-50"}`}>
        <section className="w-full max-w-xl rounded-xl border border-sky-200 bg-white p-8 text-center shadow-sm">
          <h1 className="text-xl font-semibold text-slate-900">
            {getAccessRequiredTitle(protectedPath)}
          </h1>
          <p className="mt-3 text-sm leading-6 text-slate-600">
            {protectedPath.startsWith("/inventory/kpi-intelligence")
              ? "Your account needs the Inventory User role to view the KPI dashboard."
              : `Your account does not have access to this ${getAccessRequiredPageLabel(protectedPath)} page.`}
            {" "}
            In MyAccess, request membership in {missingRoles.length > 1 ? "one of the following access groups" : "the following access group"}:
          </p>
          <div className="mt-4 space-y-2 rounded-lg bg-sky-50 px-4 py-3">
            {missingRoles.map((role) => {
              const group = getInventoryAccessGroupNames(role);
              return (
                <div key={role}>
                  <p className="text-sm font-semibold text-slate-900">{group.name}</p>
                  <p className="mt-1 text-xs text-slate-600">{group.alias}</p>
                </div>
              );
            })}
          </div>
          <p className="mt-4 text-sm leading-6 text-slate-600">
            These access groups are for the current environment. If a group is not listed in MyAccess, contact the application owner.
          </p>
          <a
            href={INVENTORY_MYACCESS_URL}
            target="_blank"
            rel="noreferrer"
            className="mt-6 inline-flex rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-blue-700"
          >
            Request access in MyAccess
          </a>
          <p className="mt-4 break-all text-xs text-slate-500">
            {INVENTORY_MYACCESS_URL}
          </p>
        </section>
      </main>
    );
  }

  if (redirectTo) {
    return (
      <div className="flex min-h-full items-center justify-center px-6 py-12" role="status">
        <p className="text-sm text-slate-600">Opening Inventory page...</p>
      </div>
    );
  }

  return <>{children}</>;
}
