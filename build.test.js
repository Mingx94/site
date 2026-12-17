import sharp from "sharp";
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

// libvips 快取會讓 Windows 鎖住讀過的圖片，重建時就刪不掉 dist。
sharp.cache(false);

test("build from local posts only", async (t) => {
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
  await sharp({
    create: { width: 1000, height: 600, channels: 3, background: "red" },
  })
    .webp()
    .toFile(cwd + "/posts/latest/image.webp");
  post(
    "photo",
    { date: "2026-01-15", updated: "2026-01-16", cover: "cover.webp" },
    "![again](./cover.webp)",
  );
  cpSync(cwd + "/posts/latest/image.webp", cwd + "/posts/photo/cover.webp");
  post("yaml", {});
  writeFileSync(
    cwd + "/posts/yaml/index.md",
    [
      "---",
      "title: 範例",
      "date: 2025-04-30",
      "---",
      "第一段 **字** & 符號。",
      "",
      "```ts title",
      "const enabled = true;",
      "```",
      "",
      "```c++",
      "if (x < y && ready) {",
      "  run();",
      "}",
      "```",
      "",
      "```unknown-lang",
      "<script>alert(1)</script>",
      "```",
      "",
      "    indented & plain",
      "",
      "## Main",
      "",
      "## 連結",
      "",
      "## 連結",
    ].join("\n"),
  );
  await sharp({
    create: { width: 240, height: 160, channels: 3, background: "blue" },
  })
    .png()
    .toFile(cwd + "/posts/yaml/cover.png");
  const result = build();
  assert.equal(result.status, 0, result.stderr);
  assert.match(
    output("index.html"),
    /post-cardlink" href="\/blog\/latest">A &amp; B &lt;test&gt;/,
  );
  assert.match(output("blog/latest.html"), /src="\/blog\/latest\/image.webp"/);
  const latest = output("blog/latest.html");
  assert.match(latest, /width="1000" height="600"/);
  assert.match(latest, /loading="lazy"/);
  for (const width of [480, 720, 960]) {
    const file = "blog/latest/sizes/image.webp." + width + ".webp";
    assert.ok(latest.includes(file + " " + width + "w"));
    const meta = await sharp(cwd + "/dist/" + file).metadata();
    assert.equal(meta.width, width);
  }
  const home = output("index.html");
  const photo = output("blog/photo.html");
  for (const html of [home, photo]) {
    assert.doesNotMatch(html, /rel="stylesheet"|<script[^>]+src=/);
    assert.match(html, /<style>[^<]+<\/style>/);
    assert.match(html, /theme-ready/);
  }
  assert.doesNotMatch(home, /<picture>|data-share-copy/);
  assert.match(photo, /更新於 2026-01-16/);
  assert.match(photo, /<source type="image\/avif"/);
  const preload = photo.match(/imagesrcset="([^"]+)"/)[1];
  assert.ok(photo.includes(`<source type="image/avif" srcset="${preload}"`));
  for (const variant of preload.split(", ")) {
    const [url, width] = variant.split(" ");
    const meta = await sharp(cwd + "/dist" + url).metadata();
    assert.equal(meta.width + "w", width);
    assert.ok(meta.width <= 1000);
    assert.equal(meta.format, "heif");
  }
  assert.match(
    photo,
    /<img src="\/blog\/photo\/cover.webp"[^>]*srcset="[^"]+webp 480w/,
  );
  assert.doesNotMatch(latest, /imagesrcset=/);
  const yaml = output("blog/yaml.html");
  assert.match(yaml, /content="第一段 字 &amp; 符號。"/);
  assert.match(yaml, /cover.png" width="240" height="160"/);
  assert.doesNotMatch(yaml, /srcset=/);
  assert.match(yaml, />TypeScript<\/div>/);
  assert.match(yaml, /<span style="--shiki-light:#[a-f0-9]+;--shiki-dark:#[a-f0-9]+">const</i);
  assert.match(yaml, />C\+\+<\/div>/);
  const snippets = [...yaml.matchAll(/<pre class="shiki"[^>]*><code>(.*?)<\/code>/gs)];
  assert.equal(snippets.length, 2);
  assert.equal(
    snippets[1][1].replace(/<[^>]*>/g, ""),
    "if (x &lt; y &amp;&amp; ready) {\n  run();\n}\n",
  );
  assert.ok(yaml.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
  assert.ok(yaml.includes("<pre><code>indented &amp; plain"));
  assert.doesNotMatch(home, /--shiki-light/);
  assert.match(yaml, /id="main-2"/);
  assert.match(yaml, /id="連結-2"/);
  assert.ok(yaml.includes('href="#' + encodeURIComponent("連結-2") + '"'));
  assert.match(output("blog/latest.html"), /href="\/blog\/photo"/);
  assert.match(output("tags/日常.html"), /\/blog\/latest/);
  assert.doesNotMatch(output("rss.xml"), /hidden/);
  assert.equal(existsSync(cwd + "/dist/blog/hidden.md"), false);
  post("latest", { draft: true });
  assert.equal(build().status, 0);
  assert.equal(existsSync(cwd + "/dist/blog/latest.html"), false);
  const featured = output("index.html");
  assert.doesNotMatch(featured, /<picture>/);
  assert.match(featured, /post-cardlink" href="\/blog\/photo"/);
  assert.match(featured, /class="timeline"><a class="post" href="\/blog\/first"/);
});
