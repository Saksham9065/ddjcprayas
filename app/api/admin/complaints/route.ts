
import { NextResponse } from "next/server";
import { isValidObjectId } from "mongoose";
import { Complaint as ComplaintModel } from "@/models/Complaint";
import { getAdminSession } from "@/lib/auth";

import { readAdminJson } from "@/lib/requestValidation";
import { connectToDatabase } from "@/utils/db";

export const runtime = "nodejs";

const noStoreHeaders = {
  "Cache-Control": "private, no-store, max-age=0",
};

const allowedStatuses = [
  "Pending Review",
  "In Progress",
  "Resolved",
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
    const category = searchParams.get("category") || "";
    const page = Number(searchParams.get("page") || "1");
    const limit = Number(searchParams.get("limit") || "10");
    const sortOrder = searchParams.get("sort") === "asc" ? 1 : -1;

    if (
      !Number.isSafeInteger(page) ||
      page < 1 ||
      !Number.isSafeInteger(limit) ||
      limit < 1 ||
      limit > 50 ||
      search.length > 100 ||
      category.length > 100
    ) {
      return jsonError("Invalid query parameters", 400);
    }

    if (
      status &&
      !allowedStatuses.includes(status as (typeof allowedStatuses)[number])
    ) {
      return jsonError("Invalid complaint status", 400);
    }

    await connectToDatabase();

    const query: Record<string, unknown> = {};

    if (search) {
      const safeSearch = escapeRegex(search);
      query.$or = [
        { fullName: { $regex: safeSearch, $options: "i" } },
        { phone: { $regex: safeSearch, $options: "i" } },
        { district: { $regex: safeSearch, $options: "i" } },
        { tehsil: { $regex: safeSearch, $options: "i" } },
        { description: { $regex: safeSearch, $options: "i" } },
      ];
    }

    if (status) query.status = status;
    if (category) query.category = category;

    const total = await ComplaintModel.countDocuments(query);
    const complaints = await ComplaintModel.find(query)
      .sort({ createdAt: sortOrder })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean();

    return NextResponse.json(
      {
        data: complaints.map((item) => ({
          id: item._id?.toString() || "",
          fullName: item.fullName,
          phone: item.phone,
          district: item.district,
          tehsil: item.tehsil,
          category: item.category,
          incidentDate: item.incidentDate,
          description: item.description,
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
    console.error("Admin complaints fetch error:", error);
    return jsonError("Failed to fetch complaints", 500);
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
      Object.keys(payload).some((key) => !["id", "status"].includes(key))
    ) {
      return jsonError("Invalid complaint update", 400);
    }

    await connectToDatabase();

    const updatedComplaint = await ComplaintModel.findByIdAndUpdate(
      id,
      { $set: { status } },
      { new: true, runValidators: true }
    ).lean();

    if (!updatedComplaint) {
      return jsonError("Complaint not found", 404);
    }

    return NextResponse.json(
      {
        id: updatedComplaint._id?.toString(),
        fullName: updatedComplaint.fullName,
        phone: updatedComplaint.phone,
        district: updatedComplaint.district,
        tehsil: updatedComplaint.tehsil,
        category: updatedComplaint.category,
        incidentDate: updatedComplaint.incidentDate,
        description: updatedComplaint.description,
        status: updatedComplaint.status,
        createdAt: updatedComplaint.createdAt?.toISOString?.() || "",
      },
      { headers: noStoreHeaders }
    );
  } catch (error) {
    console.error("Admin complaints update error:", error);
    return jsonError("Failed to update complaint", 500);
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
      return jsonError("Invalid complaint id", 400);
    }

    await connectToDatabase();

    const deleted = await ComplaintModel.findByIdAndDelete(id);

    if (!deleted) {
      return jsonError("Complaint not found", 404);
    }

    return NextResponse.json(
      { success: true, message: "Complaint deleted successfully" },
      { headers: noStoreHeaders }
    );
  } catch (error) {
    console.error("Admin complaint delete error:", error);
    return jsonError("Failed to delete complaint", 500);
  }
}
