"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useInventoryAccess } from "@/modules/inventory/hooks/useInventoryAccess";

export default function InventoryIndexPage() {
  const router = useRouter();
  const { defaultRoute, resolved } = useInventoryAccess();

  useEffect(() => {
    if (!resolved) return;

    router.replace(defaultRoute);
  }, [defaultRoute, resolved, router]);

  return (
    <main className="flex min-h-screen items-center justify-center bg-sky-50">
      <p className="text-sm text-slate-600">Loading Inventory...</p>
    </main>
  );
}
