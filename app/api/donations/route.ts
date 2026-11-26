
import { createHmac } from "node:crypto";
import { NextResponse } from "next/server";
import { Donation } from "@/models/Donation";
import { checkPublicRateLimit } from "@/lib/publicRateLimit";

export const runtime = "nodejs";

const MAX_BODY_BYTES = 16 * 1024;
const MAX_DONATION_AMOUNT = 1_000_000;

const ALLOWED_ORIGINS = new Set([
  "https://ddjc.org.in",
  "https://www.ddjc.org.in",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
]);

function errorResponse(message: string, status: number) {
  return NextResponse.json(
    { error: message },
    { status, headers: { "Cache-Control": "no-store" } }
  );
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

    if (!contentType.toLowerCase().includes("multipart/form-data")) {
      return errorResponse("Content-Type must be multipart/form-data", 415);
    }

    const contentLength = Number(request.headers.get("content-length") || 0);

    if (contentLength > MAX_BODY_BYTES) {
      return errorResponse("Request body is too large", 413);
    }

    const rawBody = await request.clone().arrayBuffer();

    if (rawBody.byteLength > MAX_BODY_BYTES) {
      return errorResponse("Request body is too large", 413);
    }

    const formData = await request.formData();
    const allowedKeys = new Set(["donorName", "phone", "email", "amount"]);

    for (const key of formData.keys()) {
      if (!allowedKeys.has(key)) {
        return errorResponse("Unexpected form field", 400);
      }
    }

    const getText = (key: string, maxLength: number): string => {
      const value = formData.get(key);

      if (typeof value !== "string") {
        throw new Error(`${key} is required`);
      }

      const cleaned = value.trim();

      if (!cleaned) {
        throw new Error(`${key} is required`);
      }

      if (cleaned.length > maxLength) {
        throw new Error(`${key} is too long`);
      }

      return cleaned;
    };

    const donorName = getText("donorName", 100);
    const phone = getText("phone", 20);
    const email = getText("email", 254);
    const amountText = getText("amount", 12);

    if (!/^[\p{L}\p{M} .'-]+$/u.test(donorName)) {
      return errorResponse("Please enter a valid donor name", 400);
    }

    if (!/^[+]?[\d\s()-]{10,20}$/.test(phone)) {
      return errorResponse("Please enter a valid phone number", 400);
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return errorResponse("Please enter a valid email address", 400);
    }

    const amount = Number(amountText);

    if (
      !Number.isSafeInteger(amount) ||
      amount < 1 ||
      amount > MAX_DONATION_AMOUNT
    ) {
      return errorResponse(
        "Donation amount must be between ₹1 and ₹10,00,000",
        400
      );
    }

    const rateLimitKey = getRateLimitKey(request);
    const allowed = await checkPublicRateLimit(rateLimitKey);

    if (!allowed) {
      return errorResponse(
        "Too many submissions. Please try again after 15 minutes.",
        429
      );
    }

    const donation = await Donation.create({
      donorName,
      phone,
      email,
      amount,
      status: "Pending Verification",
    });

    return NextResponse.json(
      {
        success: true,
        message: "Donation details submitted. Payment verification is pending.",
        data: {
          amount,
          donationId: donation._id.toString(),
          status: "Pending Verification",
        },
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
        error.message.endsWith("is too long")
      ) {
        return errorResponse(error.message, 400);
      }
    }

    console.error("Donation submission error:", error);
    return errorResponse("Failed to process donation", 500);
  }
}
