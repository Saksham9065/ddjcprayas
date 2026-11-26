import { NextResponse } from "next/server";
import { createHmac } from "node:crypto";
import {
  createAdminSession,
  verifyAdminCredentials,
} from "@/lib/auth";
import {
  checkPublicRateLimit,
  clearPublicRateLimit,
} from "@/lib/publicRateLimit";

export const runtime = "nodejs";

const noStoreHeaders = { "Cache-Control": "no-store" };

function getRateLimitKey(email: string, ip: string): string {
  const secret = process.env.ADMIN_RATE_LIMIT_SECRET;

  if (!secret || secret.length < 32) {
    throw new Error("Rate-limit secret is not configured");
  }

  return createHmac("sha256", secret)
    .update(`${email.toLowerCase()}|${ip}`)
    .digest("hex");
}

function getClientIp(request: Request): string {
  const forwardedFor = request.headers.get("x-forwarded-for");
  const realIp = request.headers.get("x-real-ip");

  return (
    forwardedFor?.split(",")[0]?.trim() ||
    realIp?.trim() ||
    "unknown"
  );
}

export async function POST(request: Request) {
  try {
    const origin = request.headers.get("origin");

    const allowedOrigins = new Set([
      "https://ddjc.org.in",
      "https://www.ddjc.org.in",
    ]);

    if (process.env.NODE_ENV !== "production") {
      allowedOrigins.add("http://localhost:3000");
      allowedOrigins.add("http://127.0.0.1:3000");
      allowedOrigins.add("http://10.241.149.77:3000");
    }

    let requestOrigin = "";

    try {
      requestOrigin = origin ? new URL(origin).origin : "";
    } catch {
      requestOrigin = "";
    }

    if (!requestOrigin || !allowedOrigins.has(requestOrigin)) {
      return NextResponse.json(
        { error: "Invalid request origin" },
        { status: 403, headers: noStoreHeaders }
      );
    }

    const contentLength = Number(
      request.headers.get("content-length") || 0
    );

    if (contentLength > 4096) {
      return NextResponse.json(
        { error: "Request body too large" },
        { status: 413, headers: noStoreHeaders }
      );
    }

    const rawBody = await request.text();

    if (new TextEncoder().encode(rawBody).byteLength > 4096) {
      return NextResponse.json(
        { error: "Request body too large" },
        { status: 413, headers: noStoreHeaders }
      );
    }

    let body: unknown;

    try {
      body = JSON.parse(rawBody);
    } catch {
      return NextResponse.json(
        { error: "Invalid request body" },
        { status: 400, headers: noStoreHeaders }
      );
    }

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return NextResponse.json(
        { error: "Invalid email or password" },
        { status: 400, headers: noStoreHeaders }
      );
    }

    const payload = body as Record<string, unknown>;

    const email =
      typeof payload.email === "string" ? payload.email.trim() : "";

    const password =
      typeof payload.password === "string" ? payload.password : "";

    if (
      !email ||
      !password ||
      email.length > 254 ||
      password.length > 256
    ) {
      return NextResponse.json(
        { error: "Invalid email or password" },
        { status: 400, headers: noStoreHeaders }
      );
    }

    const ip = getClientIp(request);
    const key = `admin:${getRateLimitKey(email, ip)}`;

    const allowed = await checkPublicRateLimit(key);

    if (!allowed) {
      return NextResponse.json(
        { error: "Too many login attempts. Try again later." },
        {
          status: 429,
          headers: {
            ...noStoreHeaders,
            "Retry-After": "900",
          },
        }
      );
    }

    const isValid = await verifyAdminCredentials(email, password);

    if (!isValid) {
      return NextResponse.json(
        { error: "Invalid email or password" },
        { status: 401, headers: noStoreHeaders }
      );
    }

    await createAdminSession(email);

    await clearPublicRateLimit(key);

    return NextResponse.json(
      { success: true },
      { status: 200, headers: noStoreHeaders }
    );
  } catch (error) {
    console.error("Admin login error:", error);

    return NextResponse.json(
      { error: "Unable to process login" },
      { status: 500, headers: noStoreHeaders }
    );
  }
}
