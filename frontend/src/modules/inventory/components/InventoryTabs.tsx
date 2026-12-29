"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useInventoryAccess } from "@/modules/inventory/hooks/useInventoryAccess";

const TABS = [
  { href: "/inventory/upload", label: "Upload Image" },
  { href: "/inventory/catalog", label: "List of Images" },
];

// Matches the Angular app's home.component.html tab bar (chi-tabs -animated).
// Inventory-only: DEMARC is a separate application, selected via InventoryAppSwitcher.
export default function InventoryTabs() {
  const pathname = usePathname();
  const { hasInventory } = useInventoryAccess();

  if (!hasInventory) return null;

  return (
    <div className="border-b border-slate-200 px-6 pt-4">
      <ul className="flex gap-6" role="tablist" aria-label="Tabs">
        {TABS.map((tab) => {
          const isActive = pathname === tab.href;
          return (
            <li key={tab.href}>
              <Link
                href={tab.href}
                role="tab"
                aria-selected={isActive}
                className={`inline-block border-b-2 pb-2 text-sm font-semibold transition-colors ${
                  isActive
                    ? "border-orange-500 text-blue-600"
                    : "border-transparent text-slate-700 hover:text-blue-600"
                }`}
              >
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
