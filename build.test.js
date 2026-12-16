import { test } from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  cpSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  existsSync,
  rmSync,
} from "node:fs";
import { spawnSync } from "node:child_process";

test("build from local posts only", (t) => {
  const cwd = mkdtempSync("./.test-");
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  for (const file of ["build.js", "templates", "public"])
    cpSync(file, cwd + "/" + file, { recursive: true });
  const build = () =>
    spawnSync(process.execPath, ["build.js"], { cwd, encoding: "utf8" });
  const output = (file) => readFileSync(cwd + "/dist/" + file, "utf8");
  function post(slug, meta, body = "text") {
    const dir = cwd + "/posts/" + slug;
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      dir + "/index.md",
      [
        "---",
        JSON.stringify({ title: slug, date: "2026-01-01", ...meta }),
        "---",
        body,
      ].join("\n"),
    );
  }
  post("hidden", { draft: true });
  post("first", {});
  post(
    "latest",
    { date: "2026-02-01", tags: ["日常"], title: "A & B <test>" },
    "![example](./image.webp)",
  );
  assert.match(build().stderr, /Missing image/);
  writeFileSync(cwd + "/posts/latest/image.webp", "test");
  const result = build();
  assert.equal(result.status, 0, result.stderr);
  assert.match(
    output("index.html"),
    /post-cardlink" href="\/blog\/latest">A &amp; B &lt;test&gt;/,
  );
  assert.match(output("blog/latest.html"), /src="\/blog\/latest\/image.webp"/);
  assert.match(output("blog/latest.html"), /href="\/blog\/first"/);
  assert.match(output("tags/日常.html"), /\/blog\/latest/);
  assert.doesNotMatch(output("rss.xml"), /hidden/);
  assert.equal(existsSync(cwd + "/dist/blog/hidden.md"), false);
  post("latest", { draft: true });
  assert.equal(build().status, 0);
  assert.equal(existsSync(cwd + "/dist/blog/latest.html"), false);
});
