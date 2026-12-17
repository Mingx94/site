/**
 * build(root) 完成時，每個列出文章的地方都用同一個順序，首頁和上一篇、下一篇
 * 都由這個順序決定，而且不論建置機器的預設語言為何都相同。
 * 本檔檢查 newestFirst、timeline、featured、neighbor 和 RSS 項目的公開輸出。
 *
 * build(root) // → /blog、標籤頁、RSS、llms.txt、sitemap 依日期新到舊
 *             // → 同日文章依 slug 的 Unicode 碼位排序
 *             // → 首頁是前 5 篇，第 1 篇置頂
 *             // → 上一篇是較舊的相鄰文章，下一篇是較新的
 *             // → 預設語言為 zh-TW 或 en-US 的機器建置結果相同
 *
 * 同一天的 alpha 和 日記，哪一篇在前？依語言排序時，zh-TW 機器把日記放前面，
 * en-US 機器把 alpha 放前面，本機預覽和 Cloudflare 的置頂文就不同。
 * 碼位順序也不是 JavaScript 的 < ：𠮷（U+20BB7）在 UTF-16 中排在
 * ｗ（U+FF57）之前，依碼位卻在後面。
 *
 * 順序只由兩樣東西決定：日期和 slug。草稿不占位置，updated 不影響順序。
 * 首頁取順序的開頭，上一篇、下一篇取相鄰的兩篇，標籤頁只留下有該標籤的文章。
 * README.md「寫文章」規定「日期只用來排序」，build.test.js 要求最新的文章置頂。
 * Decision by Michael Tsai (GitHub Mingx94), 2026-12-17:
 * 同日文章依 slug 的 Unicode 碼位排序。每組文章在首頁都顯示順序的前 5 篇，
 * 第 1 篇置頂。每篇的上一篇都連到順序中下一篇較舊的文章，下一篇連到較新的，
 * 頭尾少一個連結，只有一篇時不顯示。同一組文章在任何預設語言的機器上建置，
 * 結果都相同。
 *
 * 模型從輸入直接算出順序，再取前 5 篇、相鄰文章和各標籤的子序列。每組文章在
 * 同一個暫存目錄依序以 zh-TW、en-US 為預設語言建置，四條規則共用這兩次建置。
 * 前三條比對 zh-TW 建置，第四條比對兩次建置的所有讀數。案例涵蓋空站、單篇、
 * 跨月與跨年的日期、超過 5 篇、同日的中英文、數字、符號、全形字和罕用字，
 * 以及穿插的草稿和較晚的 updated。不同大小寫的同名 slug 在 Windows 上無法並存，
 * 不在範圍內。模擬預設語言只替換未指定語言的字串比較，不檢查版面或樣式。
 */
import { oracleProperty, differs, pass } from "@tanstack/oracles";
import { buildSite, inBuildSandbox } from "./build-sandbox.js";

const decision = "Decision by Michael Tsai (GitHub Mingx94), 2026-12-17: ";
const readme = "README.md 寫文章：「日期只用來排序」";
const limits =
  "有效文章，slug 不只差在大小寫。模擬預設語言只涵蓋未指定語言的字串比較。";
const post = (slug, date, more = {}) => ({ slug, date, tags: [], ...more });
const day = (slugs, date = "2026-03-01", more = {}) =>
  slugs.map((slug) => post(slug, date, more));

// 每組輸入是一個網站的全部文章。
const cases = [
  [],
  [post("solo", "2026-01-01", { tags: ["t"] })],
  [post("old", "2025-12-31"), post("new", "2026-01-01")],
  ["2024-02-29", "2026-09-30", "2026-10-01", "2026-01-10", "2026-01-09", "2025-12-31", "2026-02-01"]
    .map((date, i) => post("p" + i, date, { tags: i % 2 ? ["t"] : ["u"] })),
  [
    ...day(["alpha", "日記", "Beta", "a7", "10-tips", "9-tips", "_x", "-y", "Z"]),
    post("old", "2026-02-28", { tags: ["t"] }),
  ].map((p, i) => (i % 3 ? p : { ...p, tags: ["t"] })),
  [...day(["𠮷", "ｗｅｂ", "龍", "web"], "2026-03-01", { tags: ["t"] }), post("next", "2026-03-02")],
  [
    post("a", "2026-01-03"),
    post("d1", "2026-01-02", { draft: true }),
    post("b", "2026-01-02", { tags: ["t"] }),
    post("aa", "2026-01-02", { draft: true, tags: ["t"] }),
    post("c", "2026-01-01", { updated: "2026-12-31", tags: ["t"] }),
    post("late", "2026-12-31", { draft: true }),
  ],
  day(["六", "五", "四", "三", "二", "一"], "2026-05-05", { tags: ["t"] }),
  day(["日記", "alpha"]),
];

// 依碼位比較，與 UTF-16 的 < 不同。
const codePoints = (s) => [...s].map((c) => c.codePointAt(0));
function bySlug(a, b) {
  const x = codePoints(a);
  const y = codePoints(b);
  for (let i = 0; i < Math.min(x.length, y.length); i++)
    if (x[i] !== y[i]) return x[i] - y[i];
  return x.length - y.length;
}
// 日期新到舊，同日依 slug 碼位。草稿不在順序中。
function order(posts) {
  return posts
    .filter((p) => !p.draft)
    .sort((a, b) =>
      a.date === b.date ? bySlug(a.slug, b.slug) : a.date < b.date ? 1 : -1,
    );
}
const slugs = (posts) => order(posts).map((p) => p.slug);

function listings(posts) {
  const all = slugs(posts);
  const tagged = (t) => order(posts).filter((p) => p.tags.includes(t)).map((p) => p.slug);
  const tags = [...new Set(order(posts).flatMap((p) => p.tags))].sort();
  return {
    blog: all,
    rss: all,
    llms: all,
    sitemap: all,
    tags: Object.fromEntries(tags.map((t) => [t, tagged(t)])),
  };
}
function home(posts) {
  const all = slugs(posts);
  return { featured: all[0] ?? null, rest: all.slice(1, 5) };
}
function pager(posts) {
  const all = slugs(posts);
  return Object.fromEntries(
    all.map((s, i) => [
      s,
      all.length > 1 ? { prev: all[i + 1] ?? null, next: all[i - 1] ?? null } : null,
    ]),
  );
}

// 讀回每個列出文章的地方，網址解碼成 slug。
function observe(fs, posts) {
  const read = (name) => fs.readFileSync("dist/" + name, "utf8");
  const pick = (text, pattern) =>
    [...text.matchAll(pattern)].map((m) => decodeURIComponent(m[1]));
  const cards = /class="post" href="\/blog\/([^"]+)"/g;
  const index = read("index.html");
  const tagFiles = fs.existsSync("dist/tags") ? fs.readdirSync("dist/tags") : [];
  const published = pick(read("blog.html"), cards);
  return {
    listings: {
      blog: published,
      rss: pick(read("rss.xml"), /<link>https:\/\/vartifact\.cc\/blog\/([^<]+)<\/link>/g),
      llms: pick(read("llms.txt"), /\(https:\/\/vartifact\.cc\/blog\/([^)]+)\.md\)/g),
      sitemap: pick(read("sitemap.xml"), /<loc>https:\/\/vartifact\.cc\/blog\/([^<]+)<\/loc>/g),
      tags: Object.fromEntries(
        tagFiles
          .sort()
          .map((f) => [f.replace(/\.html$/, ""), pick(read("tags/" + f), cards)]),
      ),
    },
    home: {
      featured: pick(index, /post-cardlink" href="\/blog\/([^"]+)"/g)[0] ?? null,
      rest: pick(index, cards),
    },
    pager: Object.fromEntries(
      posts
        .filter((p) => !p.draft)
        .map(({ slug }) => {
          const html = read("blog/" + slug + ".html");
          if (!html.includes('class="neighbors"')) return [slug, null];
          const link = (rel) =>
            pick(html, new RegExp(`rel="${rel}" href="/blog/([^"]+)"`, "g"))[0] ?? null;
          return [slug, { prev: link("prev"), next: link("next") }];
        }),
    ),
  };
}

async function build(posts) {
  return inBuildSandbox(async (fs, root) => {
    fs.mkdirSync("posts", { recursive: true });
    for (const { slug, date, tags, draft, updated } of posts) {
      fs.mkdirSync("posts/" + slug, { recursive: true });
      const meta = { title: slug, date, tags, draft, updated };
      fs.writeFileSync(
        "posts/" + slug + "/index.md",
        "---\n" + JSON.stringify(meta) + "\n---\ntext",
      );
    }
    const result = {};
    for (const locale of ["zh-TW", "en-US"]) {
      await buildSite(root, locale);
      result[locale] = observe(fs, posts);
    }
    return result;
  });
}
// 四條規則讀同一組建置，每組文章只建置一次。
const builds = new Map();
const built = (posts) => {
  const key = JSON.stringify(posts);
  if (!builds.has(key)) builds.set(key, build(posts));
  return builds.get(key);
};

function reached(posts) {
  const published = order(posts);
  const dates = published.map((p) => p.date);
  return [
    ...(!published.length ? ["empty"] : []),
    ...(published.length === 1 ? ["single"] : []),
    ...(published.length > 5 ? ["cut"] : []),
    ...(new Set(dates).size < dates.length ? ["same-day"] : []),
    ...(posts.some((p) => p.draft) ? ["draft"] : []),
    ...(published.some((p) => p.updated) ? ["updated"] : []),
    ...(published.some((p) => [...p.slug].some((c) => c.codePointAt(0) > 0xffff))
      ? ["astral"]
      : []),
  ];
}

function property(id, statement, authority, model, actual, wrong) {
  oracleProperty({
    id,
    owns: [
      "build.js#newestFirst",
      "build.js#timeline",
      "build.js#featured",
      "build.js#neighbor",
      "build.js#items",
    ],
    law: { statement, authority, limits },
    histories: {
      enumerated: cases,
      states: ["empty", "single", "cut", "same-day", "draft", "updated", "astral"],
    },
    reached,
    model,
    async driver(posts, observe) {
      try {
        observe("dist", actual(await built(posts)));
      } catch (error) {
        observe("dist", { error: String(error) });
      }
    },
    check(_, trace, expected) {
      return (
        differs("dist", id, trace[0].value, expected, JSON.stringify(trace[0].value)) ??
        pass
      );
    },
    calibrations: [
      {
        name: id + "-wrong",
        law: id,
        history: { enumerated: 8 },
        corrupt: () => [{ checkpoint: "dist", value: wrong }],
      },
    ],
  });
}

property(
  "order",
  "每組公開文章在每個列表中都依日期新到舊，同日依 slug 碼位排序。",
  readme + "；" + decision + "同日文章依 slug 的 Unicode 碼位排序。",
  listings,
  (out) => out["zh-TW"].listings,
  { blog: ["日記", "alpha"], rss: ["alpha", "日記"], llms: ["alpha", "日記"], sitemap: ["alpha", "日記"], tags: {} },
);

property(
  "home",
  "每組公開文章在首頁都顯示順序的前 5 篇，第 1 篇置頂。",
  decision + "首頁顯示順序的前 5 篇，第 1 篇置頂。",
  home,
  (out) => out["zh-TW"].home,
  { featured: "日記", rest: ["alpha"] },
);

property(
  "pager",
  "每篇公開文章的上一篇都是順序中下一篇較舊的文章，下一篇是較新的。",
  decision + "上一篇連到較舊的相鄰文章，下一篇連到較新的，只有一篇時不顯示。",
  pager,
  (out) => out["zh-TW"].pager,
  { alpha: { prev: null, next: "日記" }, 日記: { prev: "alpha", next: null } },
);

property(
  "locale",
  "每組文章在預設語言為 zh-TW 或 en-US 的機器上建置，列表、首頁和導覽都相同。",
  decision + "同一組文章在任何預設語言的機器上建置，結果都相同。",
  () => true,
  (out) => JSON.stringify(out["zh-TW"]) === JSON.stringify(out["en-US"]),
  false,
);
