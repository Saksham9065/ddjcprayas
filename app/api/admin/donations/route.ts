import { readAdminJson } from "@/lib/requestValidation";
import { NextResponse } from "next/server";
import { isValidObjectId } from "mongoose";
import { Donation as DonationModel } from "@/models/Donation";
import { getAdminSession } from "@/lib/auth";
import { connectToDatabase } from "@/utils/db";

export const runtime = "nodejs";

const noStoreHeaders = {
  "Cache-Control": "private, no-store, max-age=0",
};

const allowedStatuses = [
  "Pending Verification",
  "Verified",
  "Rejected",
] as const;

function jsonError(message: string, status: number) {
  return NextResponse.json(
    { error: message },
    { status, headers: noStoreHeaders }
  );
}

async function requireAdmin() {
  const session = await getAdminSession();
  return session ? null : jsonError("Unauthorized", 401);
}

function hasValidOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return false;

  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export async function GET(request: Request) {
  try {
    const authError = await requireAdmin();
    if (authError) return authError;

    const { searchParams } = new URL(request.url);
    const search = searchParams.get("search") || "";
    const status = searchParams.get("status") || "";
    const page = Number(searchParams.get("page") || "1");
    const limit = Number(searchParams.get("limit") || "10");
    const sortOrder = searchParams.get("sort") === "asc" ? 1 : -1;

    if (
      !Number.isSafeInteger(page) ||
      page < 1 ||
      !Number.isSafeInteger(limit) ||
      limit < 1 ||
      limit > 50 ||
      search.length > 100
    ) {
      return jsonError("Invalid query parameters", 400);
    }

    if (
      status &&
      !allowedStatuses.includes(status as (typeof allowedStatuses)[number])
    ) {
      return jsonError("Invalid donation status", 400);
    }

    await connectToDatabase();

    const query: Record<string, unknown> = {};

    if (search) {
      const safeSearch = escapeRegex(search);
      query.$or = [
        { donorName: { $regex: safeSearch, $options: "i" } },
        { phone: { $regex: safeSearch, $options: "i" } },
        { email: { $regex: safeSearch, $options: "i" } },
      ];
    }

    if (status) query.status = status;

    const total = await DonationModel.countDocuments(query);
    const donations = await DonationModel.find(query)
      .sort({ createdAt: sortOrder })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean();

    return NextResponse.json(
      {
        data: donations.map((item) => ({
          id: item._id?.toString() || "",
          donorName: item.donorName,
          phone: item.phone,
          email: item.email,
          amount: item.amount,
          status: item.status,
          createdAt: item.createdAt?.toISOString?.() || "",
        })),
        total,
        page,
        totalPages: Math.ceil(total / limit) || 1,
      },
      { headers: noStoreHeaders }
    );
  } catch (error) {
    console.error("Admin donations fetch error:", error);
    return jsonError("Failed to fetch donations", 500);
  }
}

export async function PATCH(request: Request) {
  try {
    const authError = await requireAdmin();
    if (authError) return authError;

    if (!hasValidOrigin(request)) {
      return jsonError("Invalid request origin", 403);
    }

    const result = await readAdminJson(request);

    if (result.error) {
      return jsonError(result.error, result.status);
    }

    const body = result.body;

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return jsonError("Invalid request body", 400);
    }

    const payload = body as Record<string, unknown>;
    const { id, status } = payload;

    if (
      typeof id !== "string" ||
      !isValidObjectId(id) ||
      typeof status !== "string" ||
      !allowedStatuses.includes(status as (typeof allowedStatuses)[number]) ||
      Object.keys(payload).some(
        (key) => !["id", "status"].includes(key)
      )
    ) {
      return jsonError("Invalid donation update", 400);
    }

    await connectToDatabase();

    const updatedDonation = await DonationModel.findByIdAndUpdate(
      id,
      { $set: { status } },
      { new: true, runValidators: true }
    ).lean();

    if (!updatedDonation) {
      return jsonError("Donation not found", 404);
    }

    return NextResponse.json(
      {
        id: updatedDonation._id?.toString(),
        donorName: updatedDonation.donorName,
        phone: updatedDonation.phone,
        email: updatedDonation.email,
        amount: updatedDonation.amount,
        status: updatedDonation.status,
        createdAt: updatedDonation.createdAt?.toISOString?.() || "",
      },
      { headers: noStoreHeaders }
    );
  } catch (error) {
    console.error("Admin donation update error:", error);
    return jsonError("Failed to update donation", 500);
  }
}

export async function DELETE(request: Request) {
  try {
    const authError = await requireAdmin();
    if (authError) return authError;

    if (!hasValidOrigin(request)) {
      return jsonError("Invalid request origin", 403);
    }

    const result = await readAdminJson(request);

    if (result.error) {
      return jsonError(result.error, result.status);
    }

    const body = result.body;

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return jsonError("Invalid request body", 400);
    }

    const payload = body as Record<string, unknown>;
    const id = payload.id;

    if (
      typeof id !== "string" ||
      !isValidObjectId(id) ||
      Object.keys(payload).some((key) => key !== "id")
    ) {
      return jsonError("Invalid donation id", 400);
    }

    await connectToDatabase();

    const deleted = await DonationModel.findByIdAndDelete(id);

    if (!deleted) {
      return jsonError("Donation not found", 404);
    }

    return NextResponse.json(
      { success: true, message: "Donation deleted successfully" },
      { headers: noStoreHeaders }
    );
  } catch (error) {
    console.error("Admin donation delete error:", error);
    return jsonError("Failed to delete donation", 500);
  }
}
