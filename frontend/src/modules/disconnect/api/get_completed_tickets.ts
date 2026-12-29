import { NextResponse } from "next/server";
import fs from "fs";
import path from "path";

export async function GET() {
  try {
    const filePath = path.join(process.cwd(), "public", "mock", "completed_tickets.json");
    
    if (!fs.existsSync(filePath)) {
      console.error(`Mock file not found: ${filePath}`);
      return NextResponse.json(
        { error: "Mock data file not found", completed_tickets: [] },
        { status: 404 }
      );
    }
    
    const data = JSON.parse(fs.readFileSync(filePath, "utf-8"));
    const response = {
      completed_tickets: Array.isArray(data) ? data : data.completed_tickets || []
    };
    
    return NextResponse.json(response);
  } catch (error) {
    console.error("Error in get_completed_tickets API:", error);
    return NextResponse.json(
      { 
        error: "Failed to load completed tickets data", 
        completed_tickets: [],
        details: error instanceof Error ? error.message : "Unknown error"
      },
      { status: 500 }
    );
  }
}
