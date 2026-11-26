export const MAX_ADMIN_BODY_SIZE = 4 * 1024;

export async function readAdminJson(
  request: Request
): Promise<{ body: unknown; error: string | null; status: number }> {
  const contentLength = request.headers.get("content-length");

  if (contentLength !== null) {
    if (!/^\d+$/.test(contentLength)) {
      return { body: null, error: "Invalid Content-Length", status: 400 };
    }

    if (Number(contentLength) > MAX_ADMIN_BODY_SIZE) {
      return { body: null, error: "Request body too large", status: 413 };
    }
  }

  if (!request.body) {
    return { body: null, error: "Request body is required", status: 400 };
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalSize = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();

      if (done) break;

      totalSize += value.byteLength;

      if (totalSize > MAX_ADMIN_BODY_SIZE) {
        await reader.cancel();
        return { body: null, error: "Request body too large", status: 413 };
      }

      chunks.push(value);
    }
  } catch {
    return { body: null, error: "Failed to read request body", status: 400 };
  }

  try {
    const bytes = new Uint8Array(totalSize);
    let offset = 0;

    for (const chunk of chunks) {
      bytes.set(chunk, offset);
      offset += chunk.byteLength;
    }

    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    const body: unknown = JSON.parse(text);

    return { body, error: null, status: 200 };
  } catch {
    return { body: null, error: "Invalid JSON body", status: 400 };
  }
}
