/**
 * 每次執行 node build.js 後，公開文章、草稿與標籤索引必須一致。
 * 本檔檢查 build.js 的 write、normalizeTags、tags 和 tagPath 在建置完成時的輸出。
 *
 * node build.js // → 公開文章有 HTML 和 Markdown
 *               // → 草稿沒有公開檔案或索引連結
 *               // → Web 和 web 共用一個標籤頁，每篇只列一次
 *               // → 舊版文章改成草稿後，索引與乾淨建置相同
 *
 * A 和 a 的頁面在不區分大小寫的磁碟上可能互相覆蓋。
 * 每次只需知道目前公開的文章，以及每個標籤對應的文章集合。
 * README.md「寫文章」規定每篇公開文章都要輸出網頁和原始檔，
 * 每篇草稿都應從公開輸出移除（另見 build.test.js 的 hidden 和 latest）。
 * Decision by Michael Tsai (GitHub Mingx94), 2026-12-17:
 * 每個標籤忽略大小寫後應列出全部且僅有使用該標籤的公開文章，各一次。
 * 對每個最終文章集合，先前的發布狀態都不應影響重建後的文章索引。
 *
 * 從輸入直接推算集合，保留重複連結以便發現錯誤。重建則比較兩次
 * 獨立建置的索引。只取文章及標籤連結，不固定文字樣式或排序。
 * 範例涵蓋中英文、重複、無標籤及撤稿，使用有效日期與純文字內容。
 * 不檢查圖片、無效 YAML 或部署後的路由，這些需要不同的輸入與環境。
 */
import { oracleProperty, differs, pass } from "@tanstack/oracles";
import { vi } from "vitest";
import * as fs from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const decision = "Decision by Michael Tsai (GitHub Mingx94), 2026-12-17: ";
const limits = "有效純文字文章，檢查檔案和索引成員，不檢查版面與部署。";
const post = (slug, tags, draft = false) => ({ slug, tags, draft });
const pair = (a, b) => [post("one", a), post("文章", b)];

const hidden = post("hidden", ["secret"], true);

// 同一組輸入也可在已有舊輸出的目錄重建。
const cases = [
  [],
  [hidden],
  [post("solo", [])],
  [post("文章", ["日常", "日常"]), hidden],
  ...[
    ["A", "a"],
    ["Web", "web"],
    ["JS", "js"],
    ["中文", "中文2"],
    ["aa", "bb"],
    ["日常", "日常"],
  ].map(([a, b]) => pair([a], [b])),
  [post("one", ["Web", "WEB", "web", "日常"]), post("two", ["Web"]), hidden],
  Array.from({ length: 6 }, (_, i) => post("p" + i, ["t-1", "日常_2"])),
];
const publicSlugs = (posts) =>
  posts
    .filter((p) => !p.draft)
    .map((p) => p.slug)
    .sort();
const fold = (s) => s.toLowerCase();

// 每篇文章對同一標籤只貢獻一次。逆向索引從文章關係建立。
function membership(posts) {
  const groups = new Map();
  for (const { slug, tags, draft } of posts) {
    if (draft) continue;
    for (const tag of new Set(tags.map(fold))) {
      if (!groups.has(tag)) groups.set(tag, []);
      groups.get(tag).push(slug);
    }
  }
  return [...groups].map(([tag, slugs]) => [tag, slugs.sort()]).sort();
}

// 只將建置的檔案路徑指向暫存目錄，讓真正的建置只清理暫存輸出。
async function build(posts, fs) {
  fs.mkdirSync("posts", { recursive: true });
  for (const { slug, tags, draft } of posts) {
    const dir = "posts/" + slug;
    fs.mkdirSync(dir, { recursive: true });
    const meta = { title: slug, date: "2026-01-01", tags, draft };
    fs.writeFileSync(
      dir + "/index.md",
      "---\n" + JSON.stringify(meta) + "\n---\ntext",
    );
  }
  vi.resetModules();
  await import("../build.js");
  const read = (name) => fs.readFileSync("dist/" + name, "utf8");
  const files = (dir) =>
    fs.existsSync("dist/" + dir) ? fs.readdirSync("dist/" + dir).sort() : [];
  const links = (html, pattern) =>
    [...html.matchAll(pattern)].map((m) => decodeURIComponent(m[1])).sort();
  const articles = (html) => links(html, /href="\/blog\/([^"]+)"/g);
  const tags = links(read("tags.html"), /href="\/tags\/([^"]+)"/g);
  const archives = tags
    .map((t) => [fold(t), articles(read("tags/" + t + ".html"))])
    .sort();
  const blog = files("blog");
  const indexes = [
    "index.html",
    "blog.html",
    "rss.xml",
    "sitemap.xml",
    "llms.txt",
  ].map((file) => links(read(file), /\/blog\/([\w%-]+)/g));
  const topics = blog
    .filter((f) => f.endsWith(".html"))
    .map((file) => [
      file.slice(0, -5),
      links(read("blog/" + file), /rel="tag" href="\/tags\/([^"]+)"/g)
        .map(fold)
        .sort(),
    ])
    .sort();
  return { blog, indexes, archives, topics, tagFiles: files("tags") };
}

async function run(posts, previous) {
  const dir = fs.mkdtempSync(join(tmpdir(), "publication-"));
  const local = {};
  for (const key of [
    "readFileSync",
    "writeFileSync",
    "mkdirSync",
    "readdirSync",
    "rmSync",
    "existsSync",
  ])
    local[key] = (path, ...args) => fs[key](join(dir, path), ...args);
  local.cpSync = (from, to, options) =>
    fs.cpSync(join(dir, from), join(dir, to), options);
  try {
    for (const name of ["templates", "public"])
      fs.cpSync(name, join(dir, name), { recursive: true });
    vi.doMock("node:fs", () => local);
    if (previous) {
      await build(previous, local);
      local.rmSync("posts", { recursive: true });
    }
    return await build(posts, local);
  } finally {
    vi.doUnmock("node:fs");
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

// 每條規則各自比對一個公開觀察值。校準故意放入錯誤答案。
function property(id, statement, authority, inputs, model, actual, wrong) {
  oracleProperty({
    id,
    owns: [
      "build.js#write",
      "build.js#tags",
      "build.js#tagPath",
      "build.js#normalizeTags",
    ],
    law: { statement, authority, limits },
    histories: {
      enumerated: inputs,
      states: ["empty", "published", "draft", "mixed-case"],
    },
    reached(posts) {
      const tags = posts.flatMap((p) => p.tags);
      return [
        ...(!posts.length ? ["empty"] : []),
        ...(publicSlugs(posts).length ? ["published"] : []),
        ...(posts.some((p) => p.draft) ? ["draft"] : []),
        ...(new Set(tags).size > new Set(tags.map(fold)).size
          ? ["mixed-case"]
          : []),
      ];
    },
    model,
    async driver(posts, observe) {
      try {
        observe("dist", await actual(posts, await run(posts)));
      } catch (error) {
        observe("dist", { error: String(error) });
      }
    },
    check(_, trace, expected) {
      return (
        differs(
          "dist",
          id,
          trace[0].value,
          expected,
          JSON.stringify(trace[0].value),
        ) ?? pass
      );
    },
    calibrations: [
      {
        name: id + "-wrong",
        law: id,
        history: { enumerated: 3 },
        corrupt: () => [{ checkpoint: "dist", value: wrong }],
      },
    ],
  });
}

property(
  "published",
  "每篇公開文章都有 HTML 和 Markdown。",
  "README.md 寫文章",
  cases,
  (posts) =>
    publicSlugs(posts)
      .flatMap((s) => [s + ".html", s + ".md"])
      .sort(),
  (_, out) => out.blog,
  ["文章.md"],
);

property(
  "draft",
  "每篇草稿都沒有公開檔案或索引連結。",
  "README.md 寫文章、build.test.js hidden",
  cases,
  () => [],
  (posts, out) =>
    posts
      .filter((p) => p.draft)
      .map((p) => p.slug)
      .filter(
        (s) =>
          out.blog.some((f) => f === s + ".html" || f === s + ".md") ||
          out.indexes.some((list) => list.includes(s)) ||
          out.archives.some(([, list]) => list.includes(s)),
      ),
  ["hidden"],
);

property(
  "tags",
  "每個標籤忽略大小寫後精確列出每篇相關公開文章一次。",
  decision + "標籤忽略大小寫且每篇只列一次。",
  cases,
  (posts) => ({
    archives: membership(posts),
    topics: posts
      .filter((p) => !p.draft)
      .map((p) => [p.slug, [...new Set(p.tags.map(fold))].sort()])
      .sort(),
    files: membership(posts)
      .map(([t]) => t + ".html")
      .sort(),
  }),
  (_, out) => ({
    archives: out.archives,
    topics: out.topics,
    files: out.tagFiles.map(fold).sort(),
  }),
  { archives: [], topics: [["文章", ["日常"]]], files: ["日常.html"] },
);

property(
  "rebuild",
  "每個最終文章集合的索引都與先前發布狀態無關。",
  decision + "重建與乾淨建置的索引相同。",
  cases,
  () => true,
  async (posts, clean) => {
    const previous = [
      post("old", ["old"]),
      ...posts.map((p) => ({ ...p, draft: !p.draft })),
    ];
    const rebuilt = await run(posts, previous);
    return JSON.stringify(clean) === JSON.stringify(rebuilt);
  },
  false,
);
