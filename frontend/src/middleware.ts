import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

export function middleware(request: NextRequest) {
  const response = NextResponse.next()

  // Get allowed origins from environment variable or use defaults
  const allowedOrigins = (process.env.ACA_CORS_ORIGINS || process.env.CORS_ORIGINS)?.split(',') || [
    'https://app-mcp-eo-admin-nonprod-01.azurewebsites.net',
    'https://app-mcp-eo-api-nonprod-01.azurewebsites.net',
    'https://api-test1.test.intranet',
    'https://api-test2.test.intranet',
    'https://api-test3.test.intranet',
    'https://api-test4.test.intranet',
    'https://capp-mcp-eo-non-prod-eastus2-02.blacktree-7d03e2a6.eastus2.azurecontainerapps.io',
    'https://capp-mcp-eo-non-prod-eastus2-03.blacktree-7d03e2a6.eastus2.azurecontainerapps.io',
    'https://capp-mcp-eo-non-prod-eastus2-04.blacktree-7d03e2a6.eastus2.azurecontainerapps.io',
    'https://capp-mcp-eo-non-prod-eastus2-05.blacktree-7d03e2a6.eastus2.azurecontainerapps.io',
    'https://capp-mcp-eo-non-prod-eastus2-06.blacktree-7d03e2a6.eastus2.azurecontainerapps.io',
    'https://capp-mcp-eo-non-prod-eastus2-07.blacktree-7d03e2a6.eastus2.azurecontainerapps.io',
    'http://localhost:3001'
  ]

  const origin = request.headers.get('origin')
  
  // Set CORS headers if origin is allowed
  if (origin && allowedOrigins.includes(origin)) {
    response.headers.set('Access-Control-Allow-Origin', origin)
  }

  response.headers.set('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS, PATCH')
  response.headers.set('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With, Accept, X-Thread-Id, X-Message-Id')
  response.headers.set('Access-Control-Max-Age', '86400')
  response.headers.set('Access-Control-Allow-Credentials', 'true')

  // Handle preflight requests
  if (request.method === 'OPTIONS') {
    return new NextResponse(null, { 
      status: 200, 
      headers: response.headers 
    })
  }

  return response
}

// Configure which paths the middleware should run on
export const config = {
  matcher: [
    '/api/:path*',  // All API routes
    '/changemanagement/:path*',  // Change Request Assistant (MOP) backend proxy routes
    // Add other paths as needed
  ],
}
