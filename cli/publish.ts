import { cp, mkdir, mkdtemp, readFile, writeFile, rename, rm } from "node:fs/promises";
import { dirname, join } from "node:path";

export async function publishArtifact(
  source: string,
  destination: string,
  report: object,
  checkOutput: (path: string) => Promise<void>,
): Promise<void> {
  const reportPath = destination + ".json";
  let previous: Buffer | undefined;
  try {
    previous = await readFile(reportPath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  await mkdir(dirname(destination), { recursive: true });
  const temporary = await mkdtemp(join(dirname(destination), ".dictpen-publish-"));
  try {
    for (const name of ["package.amr", "report.json", "previous.json"])
      await checkOutput(join(temporary, name));
    await cp(source, join(temporary, "package.amr"));
    await writeFile(join(temporary, "report.json"), JSON.stringify(report, null, 2) + "\n", {
      flag: "wx",
    });
    if (previous !== undefined)
      await writeFile(join(temporary, "previous.json"), previous, { flag: "wx" });
    await rename(join(temporary, "report.json"), reportPath);
    try {
      // The AMR is the last commit point; a failed replacement leaves its previous bytes intact.
      await rename(join(temporary, "package.amr"), destination);
    } catch (error) {
      if (previous !== undefined) await rename(join(temporary, "previous.json"), reportPath);
      else await rm(reportPath);
      throw error;
    }
  } finally {
    await rm(temporary, { recursive: true, force: true }).catch((error) =>
      console.warn(`Publish cleanup: ${error.message}`),
    );
  }
}
