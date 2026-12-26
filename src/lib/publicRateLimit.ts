import "server-only";


import { connectToDatabase } from "@/utils/db";
import { PublicRateLimit } from "@/models/PublicRateLimit";

const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 5;

export async function checkPublicRateLimit(
  key: string
): Promise<boolean> {
  await connectToDatabase();

  const now = Date.now();
  const windowId = Math.floor(now / WINDOW_MS);
  const bucketKey = `${key}:${windowId}`;
  const expiresAt = new Date((windowId + 1) * WINDOW_MS + 60_000);

  const update = {
    $inc: { count: 1 },
    $setOnInsert: { expiresAt },
  };

  let result;

  try {
    result = await PublicRateLimit.findOneAndUpdate(
      { key: bucketKey },
      update,
      { upsert: true, returnDocument: "after" }
    );
  } catch (error: unknown) {
    if (
      typeof error !== "object" ||
      error === null ||
      !("code" in error) ||
      error.code !== 11000
    ) {
      throw error;
    }

    // Retry when another request created the bucket first.
    result = await PublicRateLimit.findOneAndUpdate(
      { key: bucketKey },
      { $inc: { count: 1 } },
      { returnDocument: "after" }
    );
  }

  return Boolean(result && result.count <= MAX_ATTEMPTS);
}

export async function clearPublicRateLimit(
  key: string
): Promise<void> {
  await connectToDatabase();

  const windowId = Math.floor(Date.now() / WINDOW_MS);
  const bucketKey = `${key}:${windowId}`;

  await PublicRateLimit.deleteOne({ key: bucketKey });
}
