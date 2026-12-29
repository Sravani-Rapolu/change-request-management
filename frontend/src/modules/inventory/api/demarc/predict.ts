import { NextRequest, NextResponse } from "next/server";
import { getApiBaseUrl, getServiceToken } from "@/modules/inventory/api/token";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    const incomingForm = await request.formData();
    const file = incomingForm.get("file");
    if (!(file instanceof Blob)) {
      return NextResponse.json({ error: "Missing file field" }, { status: 400 });
    }

    const token = await getServiceToken("demarc");
    const outgoingForm = new FormData();
    outgoingForm.set("file", file, (file as File).name ?? "upload");
    // Forward every other field (e.g. user_email) the same way the Angular app does.
    for (const [key, value] of incomingForm.entries()) {
      if (key !== "file") outgoingForm.append(key, value as string);
    }

    const response = await fetch(`${getApiBaseUrl("demarc")}/predict-file`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: outgoingForm,
    });

    const data = await response.json().catch(() => null);
    if (!response.ok) {
      return NextResponse.json({ error: data ?? "DEMARC prediction failed" }, { status: response.status });
    }
    return NextResponse.json(data);
  } catch (error) {
    return NextResponse.json({ error: (error as Error).message }, { status: 500 });
  }
}
