"use client";

import { useEffect, useLayoutEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { useAppStore } from "@disconnect/store";
import AuthGate from "@shared/components/AuthGate";
import ProtectedGate from "@shared/components/ProtectedGate";
import Sidebar from "@disconnect/components/Sidebar";
import Header from "@shared/components/Header";
import Breadcrumbs from "@shared/components/Breadcrumbs";
import dynamic from "next/dynamic";
const OeAssistantWorkspace = dynamic(() => import("@disconnect/components/OeAssistantWorkspace"), { ssr: false });

const OE_ASSISTANT_ROUTE = "/disconnect/validation";

export default function DisconnectLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const currentUser = useAppStore((s) => s.currentUser);
  const login = useAppStore((s) => s.login);
  const pathname = usePathname();
  const isOeAssistant = pathname === OE_ASSISTANT_ROUTE;

  // Lazily mount the OE Assistant workspace on first visit, then keep it
  // mounted for the rest of the session so switching tabs never unmounts the
  // chat (which would replay tool-call widgets and ag-ui events).
  const [oeMounted, setOeMounted] = useState(false);
  useEffect(() => {
    if (isOeAssistant) setOeMounted(true);
  }, [isOeAssistant]);

  // Hydrate the store from sessionStorage. useLayoutEffect fires before paint.
  useLayoutEffect(() => {
    if (!currentUser) {
      const storedRole = sessionStorage.getItem("selectedRole");
      const storedNetwork = sessionStorage.getItem("selectedNetwork");

      const role = storedRole || "order-entry";
      const network = storedNetwork || "GREEN";

      if (!storedRole) {
        sessionStorage.setItem("selectedRole", role);
      }

      if (!storedNetwork) {
        sessionStorage.setItem("selectedNetwork", network);
      }

      login(role as "order-entry");
    }
  }, [currentUser, login]);

  // Don't render children until currentUser is hydrated.
  // This prevents Sidebar/Header from rendering with null and then re-rendering (flicker).
  if (!currentUser) {
    return null;
  }

  return (
    <AuthGate>
      <ProtectedGate>
        <div className="flex flex-col h-screen bg-sky-50">
          <Header />
          <div className="flex flex-1 overflow-hidden">
            <Sidebar />
            <main className="flex-1 flex flex-col overflow-hidden min-h-0">
              <Breadcrumbs />
              <div className="flex-1 min-h-0 overflow-auto">
                {/* Non-OE routes render here; hidden while on the OE tab. */}
                <div className="h-full" style={{ display: isOeAssistant ? "none" : "block" }}>
                  {children}
                </div>
                {/* OE Assistant stays mounted once visited; hidden via CSS on other tabs. */}
                {oeMounted && (
                  <div className="h-full" style={{ display: isOeAssistant ? "block" : "none" }}>
                    <OeAssistantWorkspace />
                  </div>
                )}
              </div>
            </main>
          </div>
        </div>
      </ProtectedGate>
    </AuthGate>
  );
}
