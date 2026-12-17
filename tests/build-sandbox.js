import { vi } from "vitest";
import * as fs from "node:fs";
import { join, dirname, basename, sep } from "node:path";
import { tmpdir } from "node:os";

export async function inBuildSandbox(callback) {
  const dir = fs.mkdtempSync(join(tmpdir(), "midtone-oracle-"));
  // Sharp 直接開啟路徑，需與 node:fs 使用相同的暫存根目錄。
  const inside = (path) =>
    path.startsWith(dir + sep) ? path : join(dir, path);
  const local = {};
  for (const key of [
    "readFileSync",
    "writeFileSync",
    "mkdirSync",
    "readdirSync",
    "rmSync",
    "existsSync",
  ])
    local[key] = (path, ...args) => fs[key](inside(path), ...args);
  local.cpSync = (from, to, options) =>
    fs.cpSync(inside(from), inside(to), options);
  try {
    for (const name of ["templates", "public"])
      fs.cpSync(name, join(dir, name), { recursive: true });
    vi.doMock("node:fs", () => local);
    vi.doMock("node:path", () => ({
      dirname,
      basename,
      join: (...parts) => inside(join(...parts)),
    }));
    return await callback(local, dir);
  } finally {
    vi.doUnmock("node:path");
    vi.doUnmock("node:fs");
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
