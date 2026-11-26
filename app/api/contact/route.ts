
import { createHmac } from "node:crypto";
import { NextResponse } from "next/server";
import { Contact } from "@/models/Contact";
import { checkPublicRateLimit } from "@/lib/publicRateLimit";

export const runtime = "nodejs";

const MAX_BODY_BYTES = 16 * 1024;
const ALLOWED_ORIGINS = new Set([
  "https://ddjc.org.in",
  "https://www.ddjc.org.in",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
]);

const ALLOWED_KEYS = new Set([
  "fullName",
  "fatherHusbandName",
  "mobile",
  "email",
  "address",
  "incidentDescription",
  "helpType",
]);

function readString(
  body: Record<string, unknown>,
  key: string,
  maxLength: number,
  required = false
): string | undefined {
  const value = body[key];

  if (value === undefined || value === null || value === "") {
    if (required) throw new Error(`${key} is required`);
    return undefined;
  }

  if (typeof value !== "string") {
    throw new Error(`${key} must be text`);
  }

  const cleaned = value.trim();

  if (cleaned.length > maxLength) {
    throw new Error(`${key} is too long`);
  }

  if (required && !cleaned) {
    throw new Error(`${key} is required`);
  }

  return cleaned || undefined;
}

function getRateLimitKey(request: Request): string {
  const secret = process.env.PUBLIC_RATE_LIMIT_SECRET;

  if (!secret || secret.length < 32) {
    throw new Error("Rate limit secret is not configured");
  }

  // Use proxy headers only when configured by a trusted hosting proxy.
  const forwardedFor = request.headers.get("x-forwarded-for");
  const realIp = request.headers.get("x-real-ip");
  const ip = forwardedFor?.split(",")[0]?.trim() || realIp || "unknown";

  return createHmac("sha256", secret).update(ip).digest("hex");
}

function errorResponse(message: string, status: number) {
  return NextResponse.json(
    { error: message },
    { status, headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(request: Request) {
  try {
    const origin = request.headers.get("origin");

    if (!origin || !ALLOWED_ORIGINS.has(new URL(origin).origin)) {
      return errorResponse("Invalid request origin", 403);
    }

    const contentType = request.headers.get("content-type") || "";

    if (!contentType.toLowerCase().includes("application/json")) {
      return errorResponse("Content-Type must be application/json", 415);
    }

    const contentLength = Number(request.headers.get("content-length") || 0);

    if (contentLength > MAX_BODY_BYTES) {
      return errorResponse("Request body is too large", 413);
    }

    const rawBody = await request.text();

    if (Buffer.byteLength(rawBody, "utf8") > MAX_BODY_BYTES) {
      return errorResponse("Request body is too large", 413);
    }

    let body: unknown;

    try {
      body = JSON.parse(rawBody);
    } catch {
      return errorResponse("Invalid JSON body", 400);
    }

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return errorResponse("Invalid request body", 400);
    }

    const data = body as Record<string, unknown>;

    if (Object.keys(data).some((key) => !ALLOWED_KEYS.has(key))) {
      return errorResponse("Unexpected form field", 400);
    }

    const fullName = readString(data, "fullName", 100, true)!;
    const fatherHusbandName = readString(
      data,
      "fatherHusbandName",
      100,
      true
    )!;
    const mobile = readString(data, "mobile", 15, true)!;
    const email = readString(data, "email", 254);
    const address = readString(data, "address", 500);
    const incidentDescription = readString(
      data,
      "incidentDescription",
      5000
    );
    const helpType = readString(data, "helpType", 100);

    if (!/^[\p{L}\p{M} .'-]+$/u.test(fullName)) {
      return errorResponse("Please enter a valid full name", 400);
    }

    if (!/^[\p{L}\p{M} .'-]+$/u.test(fatherHusbandName)) {
      return errorResponse("Please enter a valid father/guardian name", 400);
    }

    if (!/^[6-9]\d{9}$/.test(mobile)) {
      return errorResponse("Please enter a valid 10-digit mobile number", 400);
    }

    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return errorResponse("Please enter a valid email address", 400);
    }

    const rateLimitKey = getRateLimitKey(request);
    const allowed = await checkPublicRateLimit(rateLimitKey);

    if (!allowed) {
      return errorResponse(
        "Too many submissions. Please try again after 15 minutes.",
        429
      );
    }

    const contact = await Contact.create({
      fullName,
      fatherHusbandName,
      mobile,
      email,
      address,
      incidentDescription,
      helpType,
    });

    return NextResponse.json(
      {
        success: true,
        message: "Contact form submitted successfully",
        contactId: contact._id.toString(),
      },
      {
        status: 201,
        headers: { "Cache-Control": "no-store" },
      }
    );
  } catch (error) {
    if (error instanceof Error) {
      if (
        error.message.endsWith("is required") ||
        error.message.endsWith("must be text") ||
        error.message.endsWith("is too long")
      ) {
        return errorResponse(error.message, 400);
      }
    }

    console.error("Contact submission error:", error);
    return errorResponse("Failed to save contact submission", 500);
  }
}
