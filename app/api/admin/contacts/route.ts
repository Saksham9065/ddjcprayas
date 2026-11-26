import { readAdminJson } from "@/lib/requestValidation";
import { NextResponse } from "next/server";
import { isValidObjectId } from "mongoose";
import { Contact as ContactModel } from "@/models/Contact";
import { getAdminSession } from "@/lib/auth";
import { connectToDatabase } from "@/utils/db";

export const runtime = "nodejs";

const noStoreHeaders = {
  "Cache-Control": "private, no-store, max-age=0",
};

const allowedStatuses = ["New", "Contacted", "Resolved"] as const;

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
      return jsonError("Invalid contact status", 400);
    }

    await connectToDatabase();

    const query: Record<string, unknown> = {};

    if (search) {
      const safeSearch = escapeRegex(search);
      query.$or = [
        { fullName: { $regex: safeSearch, $options: "i" } },
        { fatherHusbandName: { $regex: safeSearch, $options: "i" } },
        { mobile: { $regex: safeSearch, $options: "i" } },
        { email: { $regex: safeSearch, $options: "i" } },
        { address: { $regex: safeSearch, $options: "i" } },
        { incidentDescription: { $regex: safeSearch, $options: "i" } },
      ];
    }

    if (status) query.status = status;

    const total = await ContactModel.countDocuments(query);
    const contacts = await ContactModel.find(query)
      .sort({ createdAt: sortOrder })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean();

    return NextResponse.json(
      {
        data: contacts.map((item) => ({
          id: item._id?.toString() || "",
          fullName: item.fullName,
          fatherHusbandName: item.fatherHusbandName,
          age: item.age,
          category: item.category,
          gender: item.gender,
          education: item.education,
          mobile: item.mobile,
          email: item.email,
          address: item.address,
          incidentDescription: item.incidentDescription,
          helpType: item.helpType,
          status: item.status,
          isRead: item.isRead,
          createdAt: item.createdAt?.toISOString?.() || "",
        })),
        total,
        page,
        totalPages: Math.ceil(total / limit) || 1,
      },
      { headers: noStoreHeaders }
    );
  } catch (error) {
    console.error("Admin contacts fetch error:", error);
    return jsonError("Failed to fetch contacts", 500);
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
    const id = payload.id;
    const hasStatus = Object.prototype.hasOwnProperty.call(payload, "status");
    const hasIsRead = Object.prototype.hasOwnProperty.call(payload, "isRead");

    if (
      typeof id !== "string" ||
      !isValidObjectId(id) ||
      (!hasStatus && !hasIsRead) ||
      Object.keys(payload).some(
        (key) => !["id", "status", "isRead"].includes(key)
      )
    ) {
      return jsonError("Invalid contact update", 400);
    }

    const updates: { status?: (typeof allowedStatuses)[number]; isRead?: boolean } = {};

    if (hasStatus) {
      if (
        typeof payload.status !== "string" ||
        !allowedStatuses.includes(
          payload.status as (typeof allowedStatuses)[number]
        )
      ) {
        return jsonError("Invalid contact status", 400);
      }

      updates.status = payload.status as (typeof allowedStatuses)[number];
    }

    if (hasIsRead) {
      if (typeof payload.isRead !== "boolean") {
        return jsonError("Invalid isRead value", 400);
      }

      updates.isRead = payload.isRead;
    }

    await connectToDatabase();

    const updatedContact = await ContactModel.findByIdAndUpdate(
      id,
      { $set: updates },
      { new: true, runValidators: true }
    ).lean();

    if (!updatedContact) {
      return jsonError("Contact not found", 404);
    }

    return NextResponse.json(
      {
        id: updatedContact._id?.toString(),
        fullName: updatedContact.fullName,
        fatherHusbandName: updatedContact.fatherHusbandName,
        age: updatedContact.age,
        category: updatedContact.category,
        gender: updatedContact.gender,
        education: updatedContact.education,
        mobile: updatedContact.mobile,
        email: updatedContact.email,
        address: updatedContact.address,
        incidentDescription: updatedContact.incidentDescription,
        helpType: updatedContact.helpType,
        status: updatedContact.status,
        isRead: updatedContact.isRead,
        createdAt: updatedContact.createdAt?.toISOString?.() || "",
      },
      { headers: noStoreHeaders }
    );
  } catch (error) {
    console.error("Admin contact update error:", error);
    return jsonError("Failed to update contact", 500);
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
      return jsonError("Invalid contact id", 400);
    }

    await connectToDatabase();

    const deleted = await ContactModel.findByIdAndDelete(id);

    if (!deleted) {
      return jsonError("Contact not found", 404);
    }

    return NextResponse.json(
      { success: true, message: "Contact deleted successfully" },
      { headers: noStoreHeaders }
    );
  } catch (error) {
    console.error("Admin contact delete error:", error);
    return jsonError("Failed to delete contact", 500);
  }
}
