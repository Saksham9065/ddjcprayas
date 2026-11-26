
import { NextResponse } from "next/server";
import { clearAdminSession } from "@/lib/auth";

export async function POST(request: Request) {
  try {
    const origin = request.headers.get("origin");

    if (!origin) {
      return NextResponse.json(
        { error: "Invalid request origin" },
        { status: 403 }
      );
    }

    try {
      if (new URL(origin).origin !== new URL(request.url).origin) {
        return NextResponse.json(
          { error: "Invalid request origin" },
          { status: 403 }
        );
      }
    } catch {
      return NextResponse.json(
        { error: "Invalid request origin" },
        { status: 403 }
      );
    }

    await clearAdminSession();

    return NextResponse.json(
      { success: true },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("Admin logout error:", error);

    return NextResponse.json(
      { error: "Unable to logout" },
      {
        status: 500,
        headers: { "Cache-Control": "no-store" },
      }
    );
  }
}
