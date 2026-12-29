"use client";

import { useLayoutEffect } from "react";
import { useAppStore } from "@disconnect/store";
import NetworkPlanningAccessGate from "@network-planning/components/NetworkPlanningAccessGate";
import Header from "@shared/components/Header";
import Breadcrumbs from "@shared/components/Breadcrumbs";
import Sidebar from "@network-planning/components/Sidebar";

export default function NetworkPlanningLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <NetworkPlanningAccessGate>
      <div className="flex flex-col h-screen bg-sky-50">
        <Header />
        <div className="flex flex-1 overflow-hidden">
          <Sidebar />
          <main className="flex-1 flex flex-col overflow-hidden min-h-0">
            <Breadcrumbs />
            <div className="flex-1 min-h-0 overflow-auto">{children}</div>
          </main>
        </div>
      </div>
    </NetworkPlanningAccessGate>
  );
}