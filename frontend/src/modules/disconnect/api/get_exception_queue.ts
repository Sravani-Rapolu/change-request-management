import { NextResponse } from "next/server";
import fs from "fs";
import path from "path";

export async function GET() {
  try {
    const filePath = path.join(process.cwd(), "public", "mock", "exception_queue.json");
    
    if (!fs.existsSync(filePath)) {
      console.error(`Mock file not found: ${filePath}`);
      return NextResponse.json(
        { error: "Mock data file not found", exception_queue: [] },
        { status: 404 }
      );
    }
    
    const data = JSON.parse(fs.readFileSync(filePath, "utf-8"));
    const response = {
      exception_queue: Array.isArray(data) ? data : data.exception_queue || []
    };
    
    return NextResponse.json(response);
  } catch (error) {
    console.error("Error in get_exception_queue API:", error);
    return NextResponse.json(
      { 
        error: "Failed to load exception queue data", 
        exception_queue: [],
        details: error instanceof Error ? error.message : "Unknown error"
      },
      { status: 500 }
    );
  }
}
