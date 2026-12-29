import type {
  Configuration,
  IPublicClientApplication,
  LogLevel as MsalLogLevel,
} from '@azure/msal-browser'
let msalInstancePromise: Promise<IPublicClientApplication> | null = null
let redirectHandled = false
let redirectHandlePromise: Promise<void> | null = null

// IMPORTANT (Next.js): avoid dynamic env lookups like `process.env[key]`.
// Next only inlines `process.env.NEXT_PUBLIC_*` when accessed directly.
const clientId = process.env.NEXT_PUBLIC_AZURE_SSO_CLIENT_ID ?? ''
const tenantId = process.env.NEXT_PUBLIC_AZURE_TENANT_ID ?? ''
const authorityFromEnv = process.env.NEXT_PUBLIC_AZURE_AUTHORITY ?? ''

// MSAL expects a string authority; if it's undefined it can crash internally.
const authority =
  authorityFromEnv ||
  (tenantId ? `https://login.microsoftonline.com/${tenantId}` : 'https://login.microsoftonline.com/common')

const redirectUriFromEnv = process.env.NEXT_PUBLIC_AZURE_REDIRECT_URI ?? ''

function getRedirectUri(): string {
  if (typeof window === "undefined") {
    return redirectUriFromEnv || "/auth/callback"
  }
  return redirectUriFromEnv || `${window.location.origin}/auth/callback`
}

if (!clientId) {
  console.warn('NEXT_PUBLIC_AZURE_SSO_CLIENT_ID is not set. MSAL authentication may fail.')
}

if (!authority) {
  console.warn('Neither NEXT_PUBLIC_AZURE_AUTHORITY nor NEXT_PUBLIC_AZURE_TENANT_ID is set. MSAL authentication may fail.')
}

export const getMsalConfig = (infoLogLevel: number): Configuration => ({
  auth: {
    clientId,
    authority,
    redirectUri: getRedirectUri(),
    postLogoutRedirectUri: typeof window !== 'undefined' ? window.location.origin : '/',
  },
  cache: {
    cacheLocation: 'sessionStorage',
  },
  system: {
    loggerOptions: {
      logLevel: infoLogLevel,
      piiLoggingEnabled: false,
      loggerCallback: (level: MsalLogLevel, message: string, containsPii: boolean) => {
        if (!containsPii) {
          console.log(`[msal:${level}] ${message}`)
        }
      },
    },
  },
})
export async function createMsalInstance(): Promise<IPublicClientApplication> {
  if (!msalInstancePromise) {
    msalInstancePromise = import('@azure/msal-browser').then(async ({ LogLevel, PublicClientApplication }) => {
      const instance = new PublicClientApplication(getMsalConfig(LogLevel.Info))
      await instance.initialize()
      return instance
    })
  }
  return msalInstancePromise
}

/**
 * Ensures handleRedirectPromise() is called exactly once and sets the active account.
 * Must be awaited before any token acquisition to prevent redirect loops.
 */
export async function ensureRedirectHandled(): Promise<void> {
  if (redirectHandled) return
  if (!redirectHandlePromise) {
    redirectHandlePromise = (async () => {
      const instance = await createMsalInstance()
      await instance.handleRedirectPromise()
      const accounts = instance.getAllAccounts()
      if (accounts.length > 0 && !instance.getActiveAccount()) {
        instance.setActiveAccount(accounts[0])
      }
      redirectHandled = true
    })()
  }
  return redirectHandlePromise
}

/** Returns true if a redirect interaction is safe (no interaction already in progress). */
export function isInteractionAllowed(): boolean {
  return redirectHandled
}
export const loginRequest = {
  scopes: ['openid', 'profile', 'User.Read'],
} as const