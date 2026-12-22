// SPDX-License-Identifier: MIT
import { createHash } from "node:crypto";
import { lstatSync, readFileSync } from "node:fs";
import { zip } from "compressing";

export const files = ["app.js.bin", "app_icon.png", "manifest.json"];
export const digest = (bytes: Buffer, algorithm = "sha256") =>
  createHash(algorithm).update(bytes).digest("hex");
export function readPrivate(path: string, limit = 128 * 1024 * 1024) {
  const stat = lstatSync(path);
  if (!stat.isFile() || stat.size < 1 || stat.size > limit)
    throw Error("Invalid or oversized local file");
  const bytes = readFileSync(path);
  if (bytes.length !== stat.size) throw Error("Local file size changed");
  return bytes;
}

// The installer may disagree with JSON.parse's last-key-wins interpretation.
// Check every object, including individual registry rows and certificate entries.
export function record(text: string) {
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    throw Error("Malformed stock JSON");
  }
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw Error("Expected stock object");
  const keys: Set<string>[] = [];
  for (const match of text.matchAll(/"(?:[^"\\]|\\.)*"|[{}]/g)) {
    const token = match[0];
    if (token === "{") keys.push(new Set());
    else if (token === "}") keys.pop();
    else {
      let end = match.index + token.length;
      while (/\s/.test(text.charAt(end))) end++;
      if (text[end] !== ":") continue;
      const key = JSON.parse(token).toLowerCase(),
        current = keys.at(-1)!;
      if (current.has(key) || key.includes("\0")) throw Error("Ambiguous stock JSON");
      current.add(key);
    }
  }
  return value;
}

/** Exactly three flat files. Never extract a member to a path supplied by the AMR. */
export async function pack(path: string, appId: string, appName: string) {
  const bytes = readPrivate(path);
  const data = new Map<string, Buffer>();
  await new Promise<void>((done, fail) => {
    const archive = new zip.UncompressStream({ source: bytes });
    archive.on("error", () => fail(Error("Unreadable stock AMR"))).on("finish", done);
    archive.on("entry", (entry, stream, next) => {
      const { name, type } = entry;
      const offset = (entry as { yauzl?: { relativeOffsetOfLocalHeader?: number } }).yauzl
        ?.relativeOffsetOfLocalHeader;
      const max = name === "manifest.json" ? 4 * 1024 * 1024 : 32 * 1024 * 1024;
      if (
        type !== "file" ||
        !files.includes(name) ||
        data.has(name) ||
        offset === undefined ||
        !Number.isSafeInteger(offset) ||
        offset < 0 ||
        offset + 30 > bytes.length ||
        bytes.readUInt32LE(offset) !== 0x04034b50 ||
        bytes.subarray(offset + 30, offset + 30 + bytes.readUInt16LE(offset + 26)).toString() !==
          name
      ) {
        stream.destroy();
        return fail(Error("Unsupported or ambiguous AMR entry"));
      }
      let size = 0;
      const parts: Buffer[] = [];
      stream
        .on("error", () => fail(Error("Unreadable AMR member")))
        .on("data", (chunk) => {
          if (!Buffer.isBuffer(chunk) || (size += chunk.length) > max)
            return stream.destroy(Error("Invalid AMR member size"));
          parts.push(chunk);
        })
        .on("end", () => {
          data.set(name, Buffer.concat(parts));
          next();
        });
    });
  });
  if (!files.every((name) => data.get(name)?.length)) throw Error("Incomplete flat AMR");
  const m = record(new TextDecoder("utf-8", { fatal: true }).decode(data.get("manifest.json")));
  if (
    m.appid !== appId ||
    m.appName !== appName ||
    typeof m.version !== "string" ||
    !/^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(m.version)
  )
    throw Error("Wrong AMR identity");
  for (const name of files.slice(0, 2)) {
    // Stock compilers may copy the declared icon after generating cert.
    if (name === "app_icon.png" && m.icon === name && !Object.hasOwn(m.cert, name)) continue;
    const cert = m.cert?.[name],
      part = data.get(name)!;
    if (cert?.size !== part.length || cert.md5 !== digest(part, "md5"))
      throw Error("AMR certificate mismatch");
  }
  return {
    bytes,
    sha256: digest(bytes),
    version: m.version as string,
    hashes: files.map((name) => digest(data.get(name)!)),
  };
}
