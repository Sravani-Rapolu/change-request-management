import { NextResponse } from "next/server";
import fs from "fs";
import path from "path";

export const dynamic = "force-dynamic";

export async function GET() {
  const filePath = path.join(process.cwd(), "public", "mock", "agent_manifest.json");

  if (!fs.existsSync(filePath)) {
    return NextResponse.json(
      { error: "Mock agent manifest not found" },
      { status: 404 },
    );
  }

  try {
    const data = JSON.parse(fs.readFileSync(filePath, "utf-8"));
    return NextResponse.json(data);
  } catch {
    return NextResponse.json(
      { error: "Failed to load mock agent manifest" },
      { status: 500 },
    );
  }
}
