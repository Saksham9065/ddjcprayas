import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
const root = ".next/server/app";
const hashes = new Map();
let htmlFiles = 0;
function scan(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) { scan(file); continue; }
    if (!file.endsWith(".html")) continue;
    htmlFiles++;
    const html = fs.readFileSync(file, "utf8");
    for (const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
      if (/\bsrc\s*=/.test(match[1])) continue;
      const hash = "sha256-" + crypto.createHash("sha256").update(match[2]).digest("base64");
      if (!hashes.has(hash)) hashes.set(hash, new Set());
      hashes.get(hash).add(file);
    }
  }
}
if (!fs.existsSync(root)) throw new Error("Run npm run build first.");
scan(root);
const report = { generatedAt: new Date().toISOString(), htmlFiles, uniqueHashes: hashes.size, hashes: [...hashes].map(([hash, files]) => ({ hash, occurrences: files.size, files: [...files] })) };
fs.writeFileSync("csp-hashes.json", JSON.stringify(report, null, 2) + "\n");
console.log("HTML files:", htmlFiles, "Unique hashes:", hashes.size);
