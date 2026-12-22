import { spawnSync } from "node:child_process";

export function verifyFalconCheckout(cwd: string, expected: string): string {
  const git = (...args: string[]) => spawnSync("git", args, { cwd, encoding: "utf8" });
  const revision = git("rev-parse", "--show-prefix", "HEAD");
  if (revision.status !== 0 || revision.stdout.trim() !== expected)
    throw new Error("Falcon toolchain revision mismatch.");
  const changes = git("status", "--porcelain", "--untracked-files=normal");
  if (changes.status !== 0 || changes.stdout.trim())
    throw new Error("Expected clean Falcon toolchain checkout.");
  return revision.stdout.trim();
}
