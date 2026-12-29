import { NextResponse } from "next/server";

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const ticketId = body?.ticket_id;
    const targetStatus = body?.target_status;
    const allowedStatuses = ["completed", "rejected", "hold"];

    if (!ticketId || !targetStatus) {
      return NextResponse.json(
        { success: false, error: "ticket_id and target_status are required" },
        { status: 400 }
      );
    }

    if (!allowedStatuses.includes(String(targetStatus))) {
      return NextResponse.json(
        { success: false, error: `target_status must be one of ${allowedStatuses.join(", ")}` },
        { status: 400 }
      );
    }

    return NextResponse.json({ success: true, target_status: targetStatus });
  } catch (error) {
    console.error("Error in update_ticket_status API:", error);
    return NextResponse.json(
      { success: false, error: error instanceof Error ? error.message : "Unknown error" },
      { status: 500 }
    );
  }
}
