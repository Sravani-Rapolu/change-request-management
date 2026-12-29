import { handleRequest } from "./_dbx-ccm-genie-runtime";

// Required for streaming in Next.js
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(req: Request) {
  return handleRequest(req);
}

export async function POST(req: Request) {
  return handleRequest(req);
}