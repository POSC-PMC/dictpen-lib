import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { readdir, readFile, lstat } from "node:fs/promises";
import { createWriteStream } from "node:fs";
import { join, basename } from "node:path";
import { pipeline } from "node:stream/promises";

export async function filesIn(root: string, prefix = ""): Promise<Record<string, string>> {
  const files: Record<string, string> = Object.create(null);
  for (const name of (await readdir(join(root, prefix))).sort()) {
    const relative = prefix + name;
    const file = join(root, relative);
    const stat = await lstat(file);
    if (stat.isDirectory()) Object.assign(files, await filesIn(root, relative + "/"));
    else if (stat.isFile()) files[relative] = file;
    else throw new Error(`Unsupported build input: ${relative}`);
  }
  return files;
}

const hasElfMagic = (bytes: Buffer) => bytes.length >= 4 && bytes.readUInt32LE(0) === 0x464c457f;

export async function validatePackage(root: string, arch: string): Promise<void> {
  const pkg = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
  const built = join(root, ".falcon_");
  const files = await filesIn(built);
  const manifest = JSON.parse(await readFile(join(built, "manifest.json"), "utf8"));
  if (manifest.appid !== pkg.appid || manifest.version !== pkg.version)
    throw new Error("Manifest appid/version mismatch.");
  if (!files["app.js.bin"]) throw new Error("Missing app.js.bin.");
  if (!manifest.cert || typeof manifest.cert !== "object" || Array.isArray(manifest.cert))
    throw new Error("Missing manifest.cert.");
  for (const [name, cert] of Object.entries(manifest.cert) as [
    string,
    { size: number; md5: string },
  ][]) {
    if (name === "manifest.json" || !files[name]) throw new Error(`Invalid cert entry: ${name}`);
    const data = await readFile(files[name]);
    if (!name.startsWith("libs/") && hasElfMagic(data)) throw new Error(`ELF outside libs: ${name}`);
    if (
      !cert ||
      cert.size !== data.length ||
      cert.md5 !== createHash("md5").update(data).digest("hex")
    )
      throw new Error(`Manifest cert mismatch: ${name}`);
  }
  for (const name of Object.keys(files)) {
    if (name === "manifest.json" || Object.hasOwn(manifest.cert, name)) continue;
    if (name !== manifest.icon || name !== basename(pkg.icon || ""))
      throw new Error(`File missing from cert: ${name}`);
    if (hasElfMagic(await readFile(files[name]!))) throw new Error(`ELF outside libs: ${name}`);
  }
  let libraries: Record<string, string> = {};
  try {
    libraries = await filesIn(join(root, "libs"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  const builtNames = Object.keys(files)
    .filter((name) => name.startsWith("libs/"))
    .map((name) => name.slice(5))
    .sort();
  if (JSON.stringify(Object.keys(libraries).sort()) !== JSON.stringify(builtNames))
    throw new Error("Source and compiled library lists differ.");
  for (const [name, file] of Object.entries(libraries)) {
    const data = await readFile(file);
    if (!data.equals(await readFile(files["libs/" + name]!)))
      throw new Error(`Library changed: ${name}`);
    const isElf = hasElfMagic(data);
    if (
      (isElf || /\.so(?:\.|$)/.test(basename(name))) &&
      (data.length < 20 ||
        !isElf ||
        data[5] !== 1 ||
        data[4] !== (arch === "arm" ? 1 : 2) ||
        data.readUInt16LE(18) !== (arch === "arm" ? 40 : 183))
    )
      throw new Error(`Wrong ELF architecture for ${arch}: ${name}`);
    // Registered ARM targets require EABI5 hard-float, without the soft-float flag.
    if (
      isElf &&
      arch === "arm" &&
      (data.length < 40 || (data.readUInt32LE(36) & 0xff000600) !== 0x05000400)
    )
      throw new Error(`Wrong ELF ABI for arm (expected EABI5 hard-float): ${name}`);
    if (
      isElf &&
      (data.length < (arch === "arm" ? 52 : 64) ||
        (/\.so(?:\.|$)/.test(basename(name)) && data.readUInt16LE(16) !== 3))
    )
      throw new Error(`Invalid ELF header or shared library type: ${name}`);
  }
}

export async function packageApp(root: string, output: string, arch: string): Promise<void> {
  await validatePackage(root, arch);
  const compressing = createRequire(import.meta.url)("compressing");
  const zip = new compressing.zip.Stream();
  const built = join(root, ".falcon_");
  for (const name of (await readdir(built)).sort()) zip.addEntry(join(built, name));
  await pipeline(zip, createWriteStream(output, { flags: "wx" }));
}
