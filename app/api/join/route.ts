
import { createHmac } from "crypto";
import { NextResponse } from "next/server";
import { JoinApplication } from "@/models/JoinApplication";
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
  "age",
  "category",
  "gender",
  "education",
  "mobile",
  "email",
  "address",
  "occupation",
  "joinType",
  "workMode",
  "experience",
  "position",
  "university",
  "field",
  "statement",
]);

const noStore = { "Cache-Control": "no-store" };

function errorResponse(message: string, status: number) {
  return NextResponse.json({ error: message }, {
    status,
    headers: noStore,
  });
}

function readString(
  body: Record<string, unknown>,
  key: string,
  maxLength: number,
  required = false
): string | undefined {
  const value = body[key];

  if (value === undefined || value === null || value === "") {
    if (required) throw new Error(`Please enter ${key}`);
    return undefined;
  }

  if (typeof value !== "string") {
    throw new Error(`Invalid ${key}`);
  }

  const cleaned = value.trim();

  if (required && !cleaned) {
    throw new Error(`Please enter ${key}`);
  }

  if (cleaned.length > maxLength) {
    throw new Error(`${key} is too long`);
  }

  return cleaned || undefined;
}

function getRateLimitKey(request: Request): string {
  const secret = process.env.PUBLIC_RATE_LIMIT_SECRET;

  if (!secret || secret.length < 32) {
    throw new Error("PUBLIC_RATE_LIMIT_SECRET is missing or too short");
  }

  const forwardedFor = request.headers.get("x-forwarded-for");
  const realIp = request.headers.get("x-real-ip");
  const ip = forwardedFor?.split(",")[0]?.trim() || realIp?.trim();

  if (!ip) {
    throw new Error("Client IP is unavailable");
  }

  return createHmac("sha256", secret).update(ip).digest("hex");
}

export async function POST(request: Request) {
  try {
    const origin = request.headers.get("origin");

    if (!origin || !ALLOWED_ORIGINS.has(new URL(origin).origin)) {
      return errorResponse("Invalid request origin", 403);
    }

    if (!request.headers.get("content-type")?.toLowerCase().includes("application/json")) {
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
      return errorResponse("Unexpected field in request", 400);
    }

    const joinType = readString(data, "joinType", 20, true);

    if (!["Volunteer", "Internship", "Career"].includes(joinType!)) {
      return errorResponse("Invalid application type", 400);
    }

    const fullName = readString(data, "fullName", 100, true)!;
    const fatherHusbandName = readString(data, "fatherHusbandName", 100, true)!;
    const ageValue = data.age;

    if (
      (typeof ageValue !== "string" && typeof ageValue !== "number") ||
      String(ageValue).trim() === "" ||
      !/^\d+$/.test(String(ageValue).trim())
    ) {
      return errorResponse("Please enter a valid age", 400);
    }

    const age = Number(ageValue);

    if (!Number.isInteger(age) || age < 18 || age > 100) {
      return errorResponse("Age must be between 18 and 100", 400);
    }

    const category = readString(data, "category", 30, true)!;
    const gender = readString(data, "gender", 20, true)!;
    const education = readString(data, "education", 150, true)!;
    const mobile = readString(data, "mobile", 10, true)!;
    const email = readString(data, "email", 254);
    const address = readString(data, "address", 500, true);
    const statement = readString(data, "statement", 2000, true);

    if (!["SC", "ST", "OBC", "Minorities", "General"].includes(category)) {
      return errorResponse("Invalid category", 400);
    }

    if (!["Male", "Female", "Others"].includes(gender)) {
      return errorResponse("Invalid gender", 400);
    }

    if (!/^[6-9]\d{9}$/.test(mobile)) {
      return errorResponse("Please enter a valid 10-digit mobile number", 400);
    }

    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return errorResponse("Please enter a valid email address", 400);
    }

    const occupation = readString(data, "occupation", 50);
    const workMode = readString(data, "workMode", 50);
    const experience = readString(data, "experience", 30);
    const position = readString(data, "position", 60);
    const university = readString(data, "university", 150);
    const field = readString(data, "field", 150);

    if (joinType === "Volunteer") {
      if (
        !occupation ||
        !["Student", "Working Professional", "Social Worker", "Other"].includes(occupation)
      ) {
        return errorResponse("Please select a valid occupation", 400);
      }

      if (
        !workMode ||
        !["On-Ground / Fieldwork", "Online / Remote Work", "Both (Hybrid)"].includes(workMode)
      ) {
        return errorResponse("Please select a valid work mode", 400);
      }
    }

    if (joinType === "Career") {
      if (
        !occupation ||
        !["Student", "Working Professional", "Social Worker", "Other"].includes(occupation)
      ) {
        return errorResponse("Please select a valid occupation", 400);
      }

      if (
        !experience ||
        !["Fresher", "1-2 Years", "2-3 Years", "3-5 Years", "5+ Years"].includes(experience)
      ) {
        return errorResponse("Please select valid experience", 400);
      }

      if (
        !position ||
        !["Legal Advocate", "Field Coordinator", "Community Outreach Officer", "Research Analyst"].includes(position)
      ) {
        return errorResponse("Please select a valid position", 400);
      }
    }

    const rateLimitKey = getRateLimitKey(request);
    const allowed = await checkPublicRateLimit(rateLimitKey);

    if (!allowed) {
      return errorResponse(
        "Too many submissions. Please try again after 15 minutes.",
        429
      );
    }

    const application = await JoinApplication.create({
      fullName,
      fatherHusbandName,
      age,
      category,
      gender,
      education,
      mobile,
      email: email?.toLowerCase(),
      address,
      occupation,
      joinType,
      workMode,
      experience,
      position,
      university,
      field,
      statement,
      status: "Pending",
    });

    return NextResponse.json(
      {
        success: true,
        message: "Application received successfully",
        applicationId: application._id.toString(),
      },
      { status: 201, headers: noStore }
    );
  } catch (error) {
    if (error instanceof Error && !error.message.includes("PUBLIC_RATE_LIMIT_SECRET")) {
      if (
        error.message.startsWith("Please enter") ||
        error.message.startsWith("Invalid ") ||
        error.message.endsWith("is too long")
      ) {
        return errorResponse(error.message, 400);
      }
    }

    console.error("Join application error:", error);
    return errorResponse("Failed to save application", 500);
  }
}
