/**
 * Role-based authorization middleware for Order Entry
 * Validates user permissions on the server side
 */

import { hasOrderEntryRole, ROLE_CONSTANTS } from "@shared/utils/roleAuthUtils";

/**
 * Auth claims extracted from request headers/token
 */
export interface AuthClaims {
  roles?: string[];
  groups?: string[];
  appRole?: string;
  oid?: string; // Object ID
  preferred_username?: string;
}

/**
 * Validates that a request has authorization for Order Entry
 * @param claims - Auth claims from the request
 * @returns True if authorized
 */
export function authorizeOrderEntry(claims?: AuthClaims | null): boolean {
  if (!claims) return false;

  return hasOrderEntryRole(
    claims.roles ?? [],
    claims.groups ?? [],
    claims.appRole ?? ""
  );
}

/**
 * Extracts auth claims from request headers
 * Expects claims to be in x-ms-client-principal-id or similar headers
 * @param request - The incoming request
 * @returns Extracted auth claims or null
 */
export function extractAuthClaims(request: Request): AuthClaims | null {
  try {
    // Try to get claims from x-ms-client-principal header (Azure App Service)
    const principalHeader = request.headers.get("x-ms-client-principal");
    if (principalHeader) {
      const decoded = Buffer.from(principalHeader, "base64").toString("utf-8");
      const parsed = JSON.parse(decoded);
      return {
        oid: parsed.oid,
        preferred_username: parsed.preferred_username,
        roles: parsed.roles,
        groups: parsed.groups,
      };
    }

    // Try to get claims from authorization header (JWT token)
    const authHeader = request.headers.get("authorization");
    if (authHeader?.startsWith("Bearer ")) {
      const token = authHeader.substring(7);
      // Decode JWT payload (second part)
      const parts = token.split(".");
      if (parts.length === 3) {
        const decoded = Buffer.from(parts[1], "base64").toString("utf-8");
        const payload = JSON.parse(decoded);
        return {
          oid: payload.oid,
          preferred_username: payload.preferred_username,
          roles: payload.roles,
          groups: payload.groups,
          appRole: payload.appRole || payload.app_role,
        };
      }
    }

    return null;
  } catch (error) {
    console.error("Failed to extract auth claims:", error);
    return null;
  }
}

/**
 * Creates an unauthorized error response
 * @param message - Optional error message
 * @returns JSON error response
 */
export function createUnauthorizedResponse(
  message: string = "Unauthorized: Insufficient permissions"
): Response {
  return new Response(
    JSON.stringify({
      error: "Unauthorized",
      message,
      requiredRole: ROLE_CONSTANTS.ORDER_ENTRY,
    }),
    {
      status: 403,
      headers: { "Content-Type": "application/json" },
    }
  );
}

/**
 * Checks if a request is for runtime info (metadata only)
 * Runtime info requests are allowed for all users to enable proper UI feedback
 * @param request - The incoming request
 * @returns True if this is a runtime info request
 */
export function isRuntimeInfoRequest(request: Request): boolean {
  const url = new URL(request.url);
  const pathname = url.pathname;
  
  // Runtime info fetch endpoints are read-only metadata requests
  // These should be accessible to all users so the UI can determine if they have access
  // Patterns: /order-entry/info, /runtime/info, etc.
  return (
    request.method === "GET" && 
    (pathname.endsWith("/info") || 
     pathname.includes("/runtime/info") ||
     pathname.endsWith("/order-entry"))
  );
}

/**
 * Validates authorization and returns error response if unauthorized
 * @param request - The incoming request
 * @returns Error response if unauthorized, null if authorized
 */
export function validateOrderEntryAuthorization(
  request: Request
): Response | null {
  // Allow runtime info requests for all users
  // This enables the UI to properly show access denied messages
  if (isRuntimeInfoRequest(request)) {
    return null;
  }

  const claims = extractAuthClaims(request);

  if (!authorizeOrderEntry(claims)) {
    return createUnauthorizedResponse(
      `Access denied. You need the '${ROLE_CONSTANTS.ORDER_ENTRY}' role to access this service.`
    );
  }

  return null;
}
