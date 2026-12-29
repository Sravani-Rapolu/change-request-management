"use client";

import AuthGate from "@/shared/components/AuthGate";
import AppShell from "@/shared/components/AppShell";
import Loader from "@/shared/components/Loader";

export default function HomeLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Loader />
      <AuthGate>
        <AppShell>{children}</AppShell>
      </AuthGate>
    </>
  );
}