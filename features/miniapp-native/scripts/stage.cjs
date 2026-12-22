"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { hash } = require("./verify-libs.cjs");

function checkProfile({ project, root, target, profile }) {
  if (
    !project ||
    !root ||
    !target ||
    !profile ||
    !["arm", "aarch64"].includes(profile.arch) ||
    profile.quickjs !== "20200705" ||
    profile.bigNum !== false
  ) {
    throw new Error(
      "Expected explicit project, staging root, target and ARM QuickJS 20200705 non-bignum ABI",
    );
  }
  if (path.resolve(root) === path.resolve(project))
    throw new Error("Use a separate staging directory");
  if (
    (profile.penws?.cloudKeyboard || profile.penws?.systemIme) &&
    (target !== "x7p" || profile.arch !== "aarch64")
  )
    throw new Error("Input support requires x7p AArch64");
}

// Only use internally generated or prevalidated relative names. Never overwrite a
// pre-existing stage file: a stale output must not be mistaken for a compiler result.
function directory(root, relative) {
  let dir = path.resolve(root);
  for (const part of ["", ...relative.split("/")]) {
    dir = path.join(dir, part);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    if (!fs.lstatSync(dir).isDirectory()) throw new Error(`Unsafe stage directory: ${dir}`);
  }
  return dir;
}

function stage(root, name, bytes) {
  directory(root, path.posix.dirname(name));
  fs.writeFileSync(path.join(root, name), bytes, { flag: "wx" });
}

function verifyCopies(root, files, packagedOnly = {}) {
  const built = path.join(root, ".falcon_");
  const { cert } = JSON.parse(fs.readFileSync(path.join(built, "manifest.json"), "utf8"));
  for (const [name, expected] of Object.entries({ ...files, ...packagedOnly })) {
    const bytes = fs.readFileSync(path.join(built, name));
    const matches = Buffer.isBuffer(expected)
      ? bytes.equals(expected)
      : hash(bytes) === expected && bytes.equals(fs.readFileSync(path.join(root, name)));
    if (!matches) {
      throw new Error(`Staged content mismatch: ${name}`);
    }
    if (cert?.[name]?.size !== bytes.length || cert[name].md5 !== hash(bytes, "md5")) {
      throw new Error(`Manifest certificate mismatch: ${name}`);
    }
  }
}

module.exports = { checkProfile, directory, stage, verifyCopies };
