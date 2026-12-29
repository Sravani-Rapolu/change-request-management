"use client";

import { usePathname, useRouter } from "next/navigation";
import { useInventoryAccess } from "@/modules/inventory/hooks/useInventoryAccess";

const APP_OPTIONS = [
  { value: "DEMARC", label: "DEMARC", route: "/inventory/demarc", requires: "demarc" },
  { value: "INVENTORY", label: "INVENTORY", route: "/inventory/upload", requires: "inventory" },
  {
    value: "INVENTORY_TRAINING",
    label: "INVENTORY TRAINING",
    route: "/inventory/inventory-training",
    requires: "inventory",
  },
] as const;

// App switcher from the Angular header. Keep all destinations visible for entitled
// users so unauthorized selections route to MyAccess instead of being silently hidden.
export default function InventoryAppSwitcher() {
  const pathname = usePathname() || "";
  const router = useRouter();
  const { hasDemarc, hasInventory } = useInventoryAccess();

  if (!hasDemarc && !hasInventory) return null;

  const selected = pathname.startsWith("/inventory/demarc")
    ? "DEMARC"
    : pathname.startsWith("/inventory/inventory-training") ||
        pathname.startsWith("/inventory/ai-image-analyzer") ||
        pathname.startsWith("/inventory/kpi-intelligence")
      ? "INVENTORY_TRAINING"
      : "INVENTORY";

  return (
    <div className="flex shrink-0 items-center gap-2">
      <label htmlFor="inventory-app-switcher" className="text-xs font-semibold text-slate-500">
        Application
      </label>
      <select
        id="inventory-app-switcher"
        value={selected}
        onChange={(e) => {
          const next = APP_OPTIONS.find((option) => option.value === e.target.value);

          if (!next) {
            router.push("/inventory/upload");
            return;
          }

          router.push(next.route);
        }}
        className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
      >
        {APP_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>{option.label}</option>
        ))}
      </select>
    </div>
  );
}
