import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

// CopilotKit 1.57+ automatically calls GET /api/copilotkit/threads?agentId=...
// on mount to load conversation history. Return an empty list since thread
// persistence is handled by the LangGraph backend directly.
export async function GET() {
  return NextResponse.json({ threads: [] });
}
