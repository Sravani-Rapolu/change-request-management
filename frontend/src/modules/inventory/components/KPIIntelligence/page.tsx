"use client";

import KPIDashboard from "./KPIDashboard";

export default function KPIIntelligencePage() {
  return (
    <main className="min-h-screen w-full bg-slate-50">
      <div className="mx-auto w-full max-w-[1600px] px-3 py-3 sm:px-4 lg:px-5">
        <KPIDashboard />
      </div>
    </main>
  );
}