/**
 * Protected gate component for Order Entry access
 * Displays access denied message if user lacks required role
 */

"use client";

import type { ReactNode } from "react";
import OrderEntryAccessGate from "@order-entry/components/OrderEntryAccessGate";

interface OrderEntryProtectedGateProps {
  children: ReactNode;
  fallback?: ReactNode;
}

export default function OrderEntryProtectedGate({
  children,
  fallback,
}: OrderEntryProtectedGateProps) {
  return <OrderEntryAccessGate fallback={fallback}>{children}</OrderEntryAccessGate>;
}
