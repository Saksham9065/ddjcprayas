
import { createHmac } from "node:crypto";
import { NextResponse } from "next/server";
import { Complaint } from "@/models/Complaint";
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
  "phone",
  "district",
  "tehsil",
  "category",
  "incidentDate",
  "description",
]);

function errorResponse(message: string, status: number) {
  return NextResponse.json(
    { error: message },
    { status, headers: { "Cache-Control": "no-store" } }
  );
}

function readField(
  body: Record<string, unknown>,
  key: string,
  maxLength: number
): string {
  const value = body[key];

  if (typeof value !== "string") {
    throw new Error(`${key} must be text`);
  }

  const cleaned = value.trim();

  if (!cleaned) {
    throw new Error(`${key} is required`);
  }

  if (cleaned.length > maxLength) {
    throw new Error(`${key} is too long`);
  }

  return cleaned;
}

function getRateLimitKey(request: Request): string {
  const secret = process.env.PUBLIC_RATE_LIMIT_SECRET;

  if (!secret || secret.length < 32) {
    throw new Error("Rate limit secret is not configured");
  }

  const forwardedFor = request.headers.get("x-forwarded-for");
  const realIp = request.headers.get("x-real-ip");
  const ip = forwardedFor?.split(",")[0]?.trim() || realIp || "unknown";

  return createHmac("sha256", secret).update(ip).digest("hex");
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

    const fullName = readField(data, "fullName", 100);
    const phone = readField(data, "phone", 20);
    const district = readField(data, "district", 100);
    const tehsil = readField(data, "tehsil", 100);
    const category = readField(data, "category", 150);
    const incidentDate = readField(data, "incidentDate", 10);
    const description = readField(data, "description", 5000);

    if (!/^[\p{L}\p{M} .'-]+$/u.test(fullName)) {
      return errorResponse("Please enter a valid full name", 400);
    }

    if (!/^[+]?[\d\s()-]{10,20}$/.test(phone)) {
      return errorResponse("Please enter a valid phone number", 400);
    }

    if (!/^[\p{L}\p{M} .'-]+$/u.test(district)) {
      return errorResponse("Please enter a valid district", 400);
    }

    if (!/^[\p{L}\p{M} .'-]+$/u.test(tehsil)) {
      return errorResponse("Please enter a valid tehsil or village", 400);
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(incidentDate)) {
      return errorResponse("Please enter a valid incident date", 400);
    }

    const parsedDate = new Date(`${incidentDate}T00:00:00.000Z`);

    if (
      Number.isNaN(parsedDate.getTime()) ||
      parsedDate.toISOString().slice(0, 10) !== incidentDate ||
      parsedDate.getTime() > Date.now()
    ) {
      return errorResponse("Incident date is invalid or in the future", 400);
    }

    const rateLimitKey = getRateLimitKey(request);
    const allowed = await checkPublicRateLimit(rateLimitKey);

    if (!allowed) {
      return errorResponse(
        "Too many submissions. Please try again after 15 minutes.",
        429
      );
    }

    const complaint = await Complaint.create({
      fullName,
      phone,
      district,
      tehsil,
      category,
      incidentDate,
      description,
      status: "Pending Review",
    });

    return NextResponse.json(
      {
        success: true,
        message: "Complaint registered successfully",
        complaintId: complaint._id.toString(),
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

    console.error("Complaint submission error:", error);
    return errorResponse("Failed to save complaint", 500);
  }
}
