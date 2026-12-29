"use client";
import { ReactNode, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuthProvider } from "@disconnect/utils/auth-context";
import CopilotKitGate from "@/shared/components/CopilotKitGate";

/**
 * Providers — top-level client providers tree.
 *
 * Order:
 * 1. AuthProvider (manages MSAL instance, SSO flow, stores account)
 * 2. QueryClientProvider (React Query)
 * 3. CopilotKitGate (mounts CopilotKit ONLY when authenticated)
 * 4. Global notification banner
 *
 * CopilotKit is NOT mounted until auth is fully established.
 * This prevents duplicate provider issues and ensures the Inspector
 * is bound to the single active CopilotKit core.
 */
export default function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 60_000,
            retry: (failureCount, error) => {
              if (error && typeof error === 'object' && 'response' in error) {
                const status = (error as { response?: { status?: number } }).response?.status;
                if (status && status >= 400 && status < 500 && status !== 408) {
                  return false;
                }
              }
              return failureCount < 2;
            },
          },
        },
      })
  );

  return (
    <AuthProvider>
      <QueryClientProvider client={queryClient}>
        <CopilotKitGate>
          {children}
        </CopilotKitGate>
      </QueryClientProvider>
    </AuthProvider>
  );
}