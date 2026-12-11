import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { generateFinalBuildOptions } from "../../src/config/index.js";

test("loads a config from a path with URL-special characters", async () => {
  const originalCwd = process.cwd();
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), "susee cfg #-"));
  try {
    await fs.writeFile(path.join(tmpDir, "index.ts"), "export const a = 1;\n");
    await fs.writeFile(
      path.join(tmpDir, "susee.config.mjs"),
      'export default { entryPoints: [{ entry: "index.ts", exportPath: "." }], outDir: "custom" };\n',
    );
    process.chdir(tmpDir);
    const opts = await generateFinalBuildOptions();
    assert.equal(opts.outDir, "custom");
    assert.equal(opts.buildEntryPoints[0]!.entry, "index.ts");
  } finally {
    process.chdir(originalCwd);
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});
