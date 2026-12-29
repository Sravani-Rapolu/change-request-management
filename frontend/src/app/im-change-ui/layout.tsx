"use client";

import Header from "@shared/components/Header";
import Breadcrumbs from "@shared/components/Breadcrumbs";
import ImChangeAccessGate from "@im-change-ui/components/ImChangeAccessGate";
import "@im-change-ui/styles.css";

export default function ImChangeUILayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <ImChangeAccessGate>
      <div className="flex flex-col h-screen bg-sky-50">
        <Header />
        <main className="flex-1 flex flex-col overflow-hidden min-h-0">
          <Breadcrumbs />
          <div className="flex-1 min-h-0 overflow-auto im-change-ui-scope">{children}</div>
        </main>
      </div>
    </ImChangeAccessGate>
  );
}