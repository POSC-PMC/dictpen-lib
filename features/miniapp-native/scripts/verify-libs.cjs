"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");

const hash = (bytes, algorithm = "sha256") => createHash(algorithm).update(bytes).digest("hex");

function libraryPath(arch, name) {
  if (!["arm", "aarch64"].includes(arch)) throw new Error("Unsupported ELF architecture");
  if (typeof name !== "string" || !/^[a-zA-Z0-9_]+$/.test(name))
    throw new Error("Invalid module name");
  return `libs/${arch === "arm" ? "arm" : "arm64"}/libjsapi_${name}.so`;
}

function checkElf(bytes, arch, label, type = 3) {
  const arm = arch === "arm";
  if (
    (!arm && arch !== "aarch64") ||
    bytes.length < (arm ? 52 : 64) ||
    bytes.readUInt32LE(0) !== 0x464c457f ||
    bytes[4] !== (arm ? 1 : 2) ||
    bytes[5] !== 1 ||
    bytes.readUInt16LE(16) !== type ||
    bytes.readUInt16LE(18) !== (arm ? 40 : 183)
  ) {
    throw new Error(`Wrong ELF type or architecture (${arch}): ${label}`);
  }
  // ARM relocatable members often omit float flags until the final link.
  if (arm) {
    const flags = bytes.readUInt32LE(36) & 0xff000600;
    if (flags !== 0x05000400 && !(type === 1 && flags === 0x05000000)) {
      throw new Error(`Expected ARM EABI5 hard-float ELF: ${label}`);
    }
  }
}

function checkArchive(bytes, arch, label) {
  const fail = () => {
    throw new Error(`Invalid OpenSSL archive: ${label}`);
  };
  if (bytes.toString("latin1", 0, 8) !== "!<arch>\n") fail();
  let members = 0;
  for (let offset = 8; offset < bytes.length;) {
    const start = offset + 60;
    if (start > bytes.length || bytes.toString("latin1", start - 2, start) !== "`\n") fail();
    const size = bytes.toString("latin1", offset + 48, offset + 58).trim();
    const name = bytes.toString("latin1", offset, offset + 16).trim();
    const end = start + Number(size);
    if (!/^\d+$/.test(size) || end > bytes.length) fail();
    if (!["/", "//", "/SYM64/"].includes(name)) {
      const skip = name.startsWith("#1/") ? Number(name.slice(3)) : 0;
      if (!Number.isSafeInteger(skip) || skip < 0 || start + skip >= end) fail();
      checkElf(bytes.subarray(start + skip, end), arch, `${label}(${name})`, 1);
      members++;
    }
    if (end % 2 && bytes[end] !== 10) fail();
    offset = end + (end % 2);
  }
  if (!members) fail();
}

function verifyLibraries(root, builtDirectory, arch, extraModules = []) {
  if (!Array.isArray(extraModules)) throw new Error("Expected a module list");
  const hashes = {};
  for (const moduleName of new Set(["penws", ...extraModules])) {
    const name = libraryPath(arch, moduleName);
    const data = fs.readFileSync(path.join(root, name));
    checkElf(data, arch, name);
    if (builtDirectory && !data.equals(fs.readFileSync(path.join(builtDirectory, name)))) {
      throw new Error(`Packaged library mismatch: ${name}`);
    }
    hashes[name] = hash(data);
  }
  return hashes;
}

module.exports = { verifyLibraries, checkElf, checkArchive, hash, libraryPath };
