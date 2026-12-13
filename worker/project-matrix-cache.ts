import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { MatrixInput, ProjectMatrix } from "../src/lib/project-matrix-contracts";
import { MATRIX_INSTRUCTIONS, validateProjectMatrix } from "../src/lib/project-matrix-task";

/** Private resumable work, never an accepted portfolio snapshot. Every read is
 * revalidated against exact current sources; model and guidance changes miss.
 */
export function matrixPartCache(model: string, root = join(process.env.EXECUTION_ROOT ?? "/work", "project-matrix-cache")) {
  const path = (input: MatrixInput) => join(root, createHash("sha256").update(JSON.stringify({ model, guidance: MATRIX_INSTRUCTIONS, input })).digest("hex") + ".json");
  return {
    async load(input: MatrixInput): Promise<ProjectMatrix | null> {
      try {
        const file = path(input);
        if ((await stat(file)).size > 2 * 1024 * 1024) return null;
        return validateProjectMatrix(JSON.parse(await readFile(file, "utf8")), input);
      } catch { return null; }
    },
    async save(input: MatrixInput, matrix: ProjectMatrix): Promise<void> {
      const validated = validateProjectMatrix(matrix, input);
      try {
        await mkdir(root, { recursive: true, mode: 0o700 });
        const file = path(input); const temporary = file + "." + randomUUID() + ".tmp";
        await writeFile(temporary, JSON.stringify(validated), { mode: 0o600 });
        await rename(temporary, file);
      } catch { /* Cache storage is optional; full portfolio validation is not. */ }
    },
  };
}
