"use client";

import { ReactNode, useLayoutEffect } from "react";
import { useRouter } from "next/navigation";

export default function ProtectedGate({ children }: { children: ReactNode }) {
  const router = useRouter();

  // This component only mounts on the client (behind Providers' async MSAL gate),
  // so reading sessionStorage during render is safe — no hydration mismatch.
  const role = sessionStorage.getItem("selectedRole")?.trim().toLowerCase();
  const selectedOrderingSystem = sessionStorage.getItem("selectedOrderingSystem")?.trim().toUpperCase();
  const orderingSystem = {
    GREEN: "SDP",
    RED: "SWIFT",
    BLUE: "EON",
    ORANGE: "PIPELINE",
  }[selectedOrderingSystem ?? ""] ?? selectedOrderingSystem;
  const isAuthorized = role === "order-entry" && ["SDP", "SWIFT", "EON", "PIPELINE", "CPO"].includes(orderingSystem ?? "");

  useLayoutEffect(() => {
    if (!isAuthorized) {
      router.replace("/home?unauthorized=1");
    }
  }, [isAuthorized, router]);

  if (!isAuthorized) {
    return null;
  }

  return <>{children}</>;
}
