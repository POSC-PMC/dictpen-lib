import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
const [library, nativeAbi, quickjs, bigNum] = process.argv.slice(2);
if (
  !library ||
  !/^[A-Za-z0-9_.+-]{1,128}$/.test(nativeAbi || "") ||
  !/^\d{8}$/.test(quickjs || "") ||
  !["true", "false"].includes(bigNum)
)
  throw new Error("Supply library, NATIVE_ABI, QUICKJS_VERSION, QUICKJS_BIGNUM explicitly.");
if (library === "--check") process.exit(0);
const data = await readFile(library);
if (data.length < 40 || data.readUInt32LE(0) !== 0x464c457f || data[5] !== 1)
  throw new Error("Expected little-endian ELF.");
const machine = data.readUInt16LE(18);
const arch =
  machine === 40 && data[4] === 1 ? "arm" : machine === 183 && data[4] === 2 ? "aarch64" : null;
if (!arch || (arch === "arm" && (data.readUInt32LE(36) & 0xff000600) !== 0x05000400))
  throw new Error("Unsupported native ELF ABI.");
await writeFile(
  library + ".json",
  JSON.stringify(
    {
      arch,
      nativeAbi,
      quickjs,
      bigNum: bigNum === "true",
      sha256: createHash("sha256").update(data).digest("hex"),
    },
    null,
    2,
  ) + "\n",
);
