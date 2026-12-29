"use client";

import { ReactNode, useEffect } from "react";
import { patchCopilotFetch } from "@disconnect/utils/patchCopilotFetch";
import Providers from "@/shared/components/Providers";
import AuthGate from "@/shared/components/AuthGate";
import NavigationLoader from "@/shared/components/NavigationLoader";
import { StorageUtils } from "@disconnect/utils/storageUtils";
import { ToastContainer, toast } from "react-toastify";
import "react-toastify/dist/ReactToastify.css";
import type { AppNotification } from "@disconnect/utils/errorHandler";

// Patch fetch globally for CopilotKit requests (adds Bearer token)
if (typeof window !== 'undefined') {
  patchCopilotFetch();
}

/**
 * ClientWrapper — entry point for client-side rendering.
 *
 * Rendering order:
 * 1. Providers (AuthProvider → QueryClient → CopilotKitGate)
 * 2. NavigationLoader (progress bar for route transitions)
 * 3. AuthGate (blocks children until SSO is complete — flicker-free)
 * 4. children
 */
export default function ClientWrapper({ children }: { children: ReactNode }) {
  useEffect(() => {
    StorageUtils.checkStorageQuota();
  }, []);

  // Listen for app-notification custom events and show react-toastify toasts
  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent<AppNotification>).detail;
      if (!detail) return;
      switch (detail.type) {
        case 'error':
          toast.error(detail.message, { autoClose: 8000 });
          break;
        case 'warning':
          toast.warn(detail.message, { autoClose: 6000 });
          break;
        case 'success':
          toast.success(detail.message, { autoClose: 4000 });
          break;
        case 'info':
          toast.info(detail.message, { autoClose: 4000 });
          break;
      }
    };
    window.addEventListener('app-notification', handler);
    return () => window.removeEventListener('app-notification', handler);
  }, []);

  return (
    <Providers>
      <NavigationLoader />
      <AuthGate>
        {children}
      </AuthGate>
      <ToastContainer position="top-right" newestOnTop closeOnClick pauseOnHover />
    </Providers>
  );
}