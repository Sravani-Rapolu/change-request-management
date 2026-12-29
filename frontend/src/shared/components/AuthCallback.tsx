"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useAuthStore } from "@disconnect/store/authStore";
import { Loader2 } from "lucide-react";

export default function AuthCallback({ redirectTo }: { redirectTo: string }) {
  const router = useRouter();
  const status = useAuthStore((state) => state.status);
  const navigated = useRef(false);

  useEffect(() => {
    if (navigated.current) return;

    if (status === "authenticated") {
      navigated.current = true;
      router.replace(redirectTo);
    } else if (status === "unauthenticated") {
      navigated.current = true;
      router.replace("/");
    }
  }, [status, router, redirectTo]);

  return (
    <div className="min-h-screen flex items-center justify-center bg-sky-50">
      <div className="text-center">
        <Loader2 className="w-8 h-8 text-blue-600 animate-spin mx-auto mb-3" />
        <p className="text-sm text-slate-600">Completing sign-in...</p>
      </div>
    </div>
  );
}