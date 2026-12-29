import type { ReactNode } from "react";
import ModuleLayout from "@network-planning/pages/layout";

export default function NetworkPlanningLayout({ children }: { children: ReactNode }) {
  return <ModuleLayout>{children}</ModuleLayout>;
}
