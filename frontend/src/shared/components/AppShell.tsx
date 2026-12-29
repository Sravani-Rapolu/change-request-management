"use client";

import { ReactNode } from "react";
import Header from "@/shared/components/Header";

export default function AppShell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen flex flex-col bg-sky-50">
      <Header />
      <main className="flex-1">{children}</main>
    </div>
  );
}
