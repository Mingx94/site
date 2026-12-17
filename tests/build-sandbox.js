import * as fs from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);

// 從專案路徑執行原始腳本，讓 Oracles 能追蹤子程序並套用變異。
// cwd 指向各案例的暫存目錄，避免建置覆蓋專案的 dist。
export async function buildSite(root) {
  await run(process.execPath, [resolve("build.js")], { cwd: root });
}

export async function inBuildSandbox(callback) {
  const root = fs.mkdtempSync(join(tmpdir(), "midtone-oracle-"));
  const local = {};
  for (const key of [
    "readFileSync",
    "writeFileSync",
    "mkdirSync",
    "readdirSync",
    "existsSync",
    "rmSync",
  ]) {
    local[key] = (path, ...args) => fs[key](join(root, path), ...args);
  }
  try {
    for (const name of ["public", "templates"])
      fs.cpSync(name, join(root, name), { recursive: true });
    return await callback(local, root);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}
