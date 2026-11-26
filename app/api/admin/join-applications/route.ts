
import { NextResponse } from "next/server";
import { isValidObjectId } from "mongoose";

import { JoinApplication as JoinApplicationModel } from "@/models/JoinApplication";
import { connectToDatabase } from "@/utils/db";
import { getAdminSession } from "@/lib/auth";
import { readAdminJson } from "@/lib/requestValidation";

const ALLOWED_STATUSES = [
  "Pending",
  "Reviewed",
  "Accepted",
  "Rejected",
] as const;

const ALLOWED_JOIN_TYPES = [
  "Volunteer",
  "Internship",
  "Career",
] as const;

const MAX_LIMIT = 100;

function response(
  data: unknown,
  status = 200
) {
  return NextResponse.json(data, {
    status,
    headers: {
      "Cache-Control": "private, no-store, max-age=0",
      Pragma: "no-cache",
    },
  });
}

function jsonError(message: string, status: number) {
  return NextResponse.json(
    { error: message },
    { status, headers: { "Cache-Control": "private, no-store, max-age=0", Pragma: "no-cache" } }
  );
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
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

function hasExactKeys(
  body: Record<string, unknown>,
  allowedKeys: string[]
): boolean {
  return Object.keys(body).every((key) =>
    allowedKeys.includes(key)
  );
}

export async function GET(request: Request) {
  try {
    const session = await getAdminSession();

    if (!session) {
      return response({ error: "Unauthorized" }, 401);
    }

    const { searchParams } = new URL(request.url);

    const search = (searchParams.get("search") || "").trim();
    const status = searchParams.get("status") || "";
    const joinType = searchParams.get("joinType") || "";

    const pageValue = searchParams.get("page") || "1";
    const limitValue = searchParams.get("limit") || "10";

    if (
      !/^[1-9]\d*$/.test(pageValue) ||
      !/^[1-9]\d*$/.test(limitValue)
    ) {
      return response({ error: "Invalid pagination values" }, 400);
    }

    const page = Number(pageValue);
    const requestedLimit = Number(limitValue);

    if (
      !Number.isSafeInteger(page) ||
      page > 1000000 ||
      !Number.isSafeInteger(requestedLimit) ||
      requestedLimit > MAX_LIMIT
    ) {
      return response({ error: "Pagination values out of range" }, 400);
    }

    if (
      search.length > 100 ||
      (status && !ALLOWED_STATUSES.includes(status as typeof ALLOWED_STATUSES[number])) ||
      (joinType && !ALLOWED_JOIN_TYPES.includes(joinType as typeof ALLOWED_JOIN_TYPES[number]))
    ) {
      return response({ error: "Invalid search filters" }, 400);
    }

    const limit = requestedLimit;
    const sortOrder = searchParams.get("sort") === "asc" ? 1 : -1;

    const query: Record<string, unknown> = {};

    if (search) {
      const safeSearch = escapeRegex(search);

      query.$or = [
        { fullName: { $regex: safeSearch, $options: "i" } },
        { mobile: { $regex: safeSearch, $options: "i" } },
        { email: { $regex: safeSearch, $options: "i" } },
        { education: { $regex: safeSearch, $options: "i" } },
        { address: { $regex: safeSearch, $options: "i" } },
      ];
    }

    if (status) {
      query.status = status;
    }

    if (joinType) {
      query.joinType = joinType;
    }

    await connectToDatabase();

    const total = await JoinApplicationModel.countDocuments(query);

    const applications = await JoinApplicationModel.find(query)
      .sort({ createdAt: sortOrder })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean();

    return response({
      data: applications.map((item) => ({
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
        occupation: item.occupation,
        joinType: item.joinType,
        workMode: item.workMode,
        statement: item.statement,
        experience: item.experience,
        position: item.position,
        university: item.university,
        field: item.field,
        status: item.status || "Pending",
        createdAt: item.createdAt?.toISOString?.() || "",
      })),
      total,
      page,
      totalPages: Math.ceil(total / limit) || 1,
    });
  } catch (error) {
    console.error("Admin join applications fetch error:", error);

    return response(
      { error: "Failed to fetch applications" },
      500
    );
  }
}

export async function PATCH(request: Request) {
  try {
    const session = await getAdminSession();

    if (!session) {
      return response({ error: "Unauthorized" }, 401);
    }

    if (!hasValidOrigin(request)) {
      return response({ error: "Invalid request origin" }, 403);
    }

    const result = await readAdminJson(request);

    if (result.error) {
      return jsonError(result.error, result.status);
    }

    const body = result.body;

    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body)
    ) {
      return response({ error: "Invalid request body" }, 400);
    }

    const data = body as Record<string, unknown>;

    if (
      !hasExactKeys(data, ["id", "status"]) ||
      typeof data.id !== "string" ||
      !isValidObjectId(data.id) ||
      typeof data.status !== "string" ||
      !ALLOWED_STATUSES.includes(data.status as typeof ALLOWED_STATUSES[number])
    ) {
      return response({ error: "Invalid application update" }, 400);
    }

    await connectToDatabase();

    const updatedApplication =
      await JoinApplicationModel.findByIdAndUpdate(
        data.id,
        { $set: { status: data.status } },
        {
          new: true,
          runValidators: true,
        }
      ).lean();

    if (!updatedApplication) {
      return response({ error: "Application not found" }, 404);
    }

    return response({
      id: updatedApplication._id?.toString(),
      fullName: updatedApplication.fullName,
      fatherHusbandName: updatedApplication.fatherHusbandName,
      age: updatedApplication.age,
      category: updatedApplication.category,
      gender: updatedApplication.gender,
      education: updatedApplication.education,
      mobile: updatedApplication.mobile,
      email: updatedApplication.email,
      address: updatedApplication.address,
      occupation: updatedApplication.occupation,
      joinType: updatedApplication.joinType,
      workMode: updatedApplication.workMode,
      statement: updatedApplication.statement,
      experience: updatedApplication.experience,
      position: updatedApplication.position,
      university: updatedApplication.university,
      field: updatedApplication.field,
      status: updatedApplication.status || "Pending",
      createdAt: updatedApplication.createdAt?.toISOString?.() || "",
    });
  } catch (error) {
    console.error("Admin join applications update error:", error);

    return response(
      { error: "Failed to update application" },
      500
    );
  }
}

export async function DELETE(request: Request) {
  try {
    const session = await getAdminSession();

    if (!session) {
      return response({ error: "Unauthorized" }, 401);
    }

    if (!hasValidOrigin(request)) {
      return response({ error: "Invalid request origin" }, 403);
    }

    const result = await readAdminJson(request);

    if (result.error) {
      return jsonError(result.error, result.status);
    }

    const body = result.body;

    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body)
    ) {
      return response({ error: "Invalid request body" }, 400);
    }

    const data = body as Record<string, unknown>;

    if (
      !hasExactKeys(data, ["id"]) ||
      typeof data.id !== "string" ||
      !isValidObjectId(data.id)
    ) {
      return response({ error: "Invalid application id" }, 400);
    }

    await connectToDatabase();

    const deleted = await JoinApplicationModel.findByIdAndDelete(data.id);

    if (!deleted) {
      return response({ error: "Application not found" }, 404);
    }

    return response({
      success: true,
      message: "Application deleted successfully",
    });
  } catch (error) {
    console.error("Admin application delete error:", error);

    return response(
      { error: "Failed to delete application" },
      500
    );
  }
}
