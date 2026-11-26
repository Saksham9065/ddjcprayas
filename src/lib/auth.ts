import "server-only";

import bcrypt from "bcryptjs";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";

const COOKIE_NAME = "ddjc_admin_session";
const SESSION_DURATION = 60 * 60 * 8;

export interface AdminSession {
  email: string;
  role: "admin";
}

function getSessionSecret(): Uint8Array {
  const secret = process.env.ADMIN_SESSION_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error("ADMIN_SESSION_SECRET is missing or too short");
  }
  return new TextEncoder().encode(secret);
}

export async function verifyAdminCredentials(
  email: string,
  password: string
): Promise<boolean> {
  const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const passwordHash = process.env.ADMIN_PASSWORD_HASH;

  if (!adminEmail || !passwordHash) {
    throw new Error("Admin credentials are not configured");
  }
  if (email.trim().toLowerCase() !== adminEmail) {
    return false;
  }
  return bcrypt.compare(password, passwordHash);
}

export async function createAdminSession(email: string): Promise<void> {
  const normalizedEmail = email.trim().toLowerCase();
  const token = await new SignJWT({ email: normalizedEmail, role: "admin" })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(normalizedEmail)
    .setIssuedAt()
    .setExpirationTime("8h")
    .sign(getSessionSecret());

  const cookieStore = await cookies();
  cookieStore.set(COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: SESSION_DURATION,
  });
}

export async function getAdminSession(): Promise<AdminSession | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  if (!token) return null;

  try {
    const { payload } = await jwtVerify(token, getSessionSecret(), {
      algorithms: ["HS256"],
    });
    const configuredEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();

    if (
      payload.role !== "admin" ||
      typeof payload.email !== "string" ||
      payload.sub !== payload.email ||
      !configuredEmail ||
      payload.email.toLowerCase() !== configuredEmail
    ) {
      return null;
    }

    return { email: payload.email, role: "admin" };
  } catch {
    return null;
  }
}

export async function clearAdminSession(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(COOKIE_NAME, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: 0,
  });
}
