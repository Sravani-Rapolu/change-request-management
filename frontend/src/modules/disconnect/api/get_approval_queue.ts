import { NextResponse } from "next/server";
import fs from "fs";
import path from "path";

export async function GET() {
  try {
    const filePath = path.join(process.cwd(), "public", "mock", "approval_queue.json");
    
    // Check if file exists
    if (!fs.existsSync(filePath)) {
      console.error(`Mock file not found: ${filePath}`);
      return NextResponse.json(
        { error: "Mock data file not found", approval_queue: [] },
        { status: 404 }
      );
    }
    
    const data = JSON.parse(fs.readFileSync(filePath, "utf-8"));
    
    // Ensure the response has the expected structure
    const response = {
      approval_queue: Array.isArray(data) ? data : data.approval_queue || []
    };
    
    return NextResponse.json(response);
  } catch (error) {
    console.error("Error in get_approval_queue API:", error);
    return NextResponse.json(
      { 
        error: "Failed to load approval queue data", 
        approval_queue: [],
        details: error instanceof Error ? error.message : "Unknown error"
      },
      { status: 500 }
    );
  }
}
