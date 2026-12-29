"use client";

import Header from "@shared/components/Header";
import Breadcrumbs from "@shared/components/Breadcrumbs";
import InventoryAccessGate from "@/modules/inventory/components/InventoryAccessGate";
import InventoryAppSwitcher from "@/modules/inventory/components/InventoryAppSwitcher";

export default function InventoryLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <InventoryAccessGate>
        <div className="flex flex-col h-screen bg-sky-50">
          <Header />
          <main className="flex-1 flex flex-col overflow-hidden min-h-0">
            {/* Breadcrumbs keep their own padding, so it is neutralised to share this row. */}
            <div className="flex items-center justify-between gap-4 px-6 pt-4 [&>nav]:px-0 [&>nav]:pt-0">
              <Breadcrumbs />
              <InventoryAppSwitcher />
            </div>
            <div className="flex-1 min-h-0 overflow-auto">{children}</div>
          </main>
        </div>
    </InventoryAccessGate>
  );
}
