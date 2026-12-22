"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { hash, libraryPath, checkElf } = require("./verify-libs.cjs");
const { checkProfile, stage, verifyCopies } = require("./stage.cjs");

// The application owns the keyboard implementation, build and resource licenses.
// A pin is required even for a local input: never silently publish a cache hit.
function keyboardInputs(context) {
  checkProfile(context);
  const { project, target, profile } = context;
  const spec = profile.keyboard;
  if (profile.penws?.cloudKeyboard !== true || !spec || !Array.isArray(spec.resources)) {
    throw new Error("Explicit keyboard opt-in, module and resource list required");
  }
  if (spec.module === "penws") throw new Error("Keyboard module conflicts with penws");
  const library = libraryPath(profile.arch, spec.module);
  const files = {},
    seen = new Set();
  function input(name, source, sha256) {
    const key = name.toLowerCase();
    if (seen.has(key)) throw new Error(`Duplicate keyboard path: ${name}`);
    seen.add(key);
    const file = path.resolve(project, source);
    if (!fs.lstatSync(file).isFile()) throw new Error(`Expected regular keyboard input: ${name}`);
    const data = fs.readFileSync(file);
    if (hash(data) !== sha256) throw new Error(`Keyboard input hash mismatch: ${name}`);
    files[name] = data;
  }
  input(library, spec.library, spec.sha256);
  checkElf(files[library], profile.arch, library);
  for (const resource of spec.resources) {
    const name = resource.path;
    if (
      typeof name !== "string" ||
      !name.startsWith("assets/rime/") ||
      !name
        .split("/")
        .every((part) => /^[a-zA-Z0-9_+-][a-zA-Z0-9_.+-]*$/.test(part) && !part.endsWith("."))
    ) {
      throw new Error("Invalid keyboard resource path");
    }
    input(name, resource.source, resource.sha256);
  }
  const report = {
    target,
    arch: profile.arch,
    quickjs: profile.quickjs,
    bigNum: profile.bigNum,
    files: Object.fromEntries(Object.entries(files).map(([name, data]) => [name, hash(data)])),
  };
  return { files, report };
}

async function prepareKeyboard(context) {
  const { files, report } = keyboardInputs(context);
  for (const [name, data] of Object.entries(files)) stage(context.root, name, data);
  stage(context.root, "build/keyboard.json", JSON.stringify(report));
  return report;
}

async function validateKeyboard(context) {
  const { report } = keyboardInputs(context);
  const actual = fs.readFileSync(path.join(context.root, "build/keyboard.json"), "utf8");
  if (actual !== JSON.stringify(report)) throw new Error("Keyboard profile or input set changed");
  verifyCopies(context.root, report.files);
  return report;
}

module.exports = { prepareKeyboard, validateKeyboard };
