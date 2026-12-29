import { NextRequest, NextResponse } from "next/server";
import fs from "fs";
import path from "path";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const ticketId = searchParams.get("id");

  if (!ticketId) {
    return NextResponse.json({ error: "Missing ticket id" }, { status: 400 });
  }

  const filePath = path.join(process.cwd(), "public", "mock", "ticket_details.json");
  const allDetails = JSON.parse(fs.readFileSync(filePath, "utf-8"));
  const ticket = allDetails[ticketId];

  if (!ticket) {
    return NextResponse.json({ error: "Ticket not found" }, { status: 404 });
  }

  return NextResponse.json(ticket);
}
