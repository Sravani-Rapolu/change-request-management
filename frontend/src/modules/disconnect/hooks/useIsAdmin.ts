import { useAuthStore } from "@disconnect/store/authStore";

/**
 * React hook to check the logged-in user's role (admin, user, or none).
 * Returns: { role: 'admin' | 'user' | '' }
 *
 * Sources from the global auth store which is populated during SSO flow.
 */
export function useCheckRole() {
  const account = useAuthStore((s) => s.account);
  return { role: account?.appRole ?? "" };
}

// Usage Example in a component:
// const { role } = useCheckRole();
// if (role === 'admin') { ... } else if (role === 'user') { ... }
