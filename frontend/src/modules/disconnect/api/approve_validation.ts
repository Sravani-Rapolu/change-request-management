import { NextRequest, NextResponse } from "next/server";

export async function POST(request: NextRequest) {
  const body = await request.json();
  const { ticketId } = body;

  if (!ticketId) {
    return NextResponse.json({ error: "Missing ticketId" }, { status: 400 });
  }

  // Mock disconnect approval success
  return NextResponse.json({
    success: true,
    ticketId,
    message: `Disconnect order approved for ${ticketId}`,
    timestamp: new Date().toISOString(),
    status: "approved",
    disconnectScheduled: true,
  });
}
