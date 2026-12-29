"use client";

import AuthGate from "@shared/components/AuthGate";
import Header from "@shared/components/Header";
import Breadcrumbs from "@shared/components/Breadcrumbs";

export default function AgentCatalogLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <AuthGate>
      <div className="flex flex-col h-screen bg-sky-50">
        <Header />
        <main className="flex-1 flex flex-col overflow-hidden min-h-0">
          <Breadcrumbs />
          <div className="flex-1 min-h-0 overflow-auto">{children}</div>
        </main>
      </div>
    </AuthGate>
  );
}
