/**
 * node build.js 完成時，文章中的標題能獨立定位，摘要保留完整字元。
 * 本檔檢查 renderHeading、headingId、reservedIds、plainText 和 postDescription 的公開輸出。
 *
 * node build.js // → 每個標題都有頁內唯一的 ID
 *               // → 每個段落連結指回該標題
 *               // → 連結、連結、連結依序使用 連結、連結-2、連結-3
 *               // → 指定 description 時原樣採用
 *               // → 第 120 個字是 👩‍💻 時，整個保留
 *               // → A & B 的錨點輸出 aria-label="段落連結：A &amp; B"
 *
 * README.md「寫文章」和 build.test.js 的 Main、連結案例要求同名標題
 * 依序編號。每個標題都要避開已用的 ID，包含模板預留的名稱。
 * Decision by Michael Tsai (GitHub Mingx94), 2026-12-17:
 * 每個錨點都要指到自己的標題，aria-label 要包含正確且經 HTML
 * 跳脫的標題純文字。每個手動摘要都優先於內文。
 * 未指定時，每篇文章取第一段純文字的前 120 個完整可見字元。
 *
 * 先用已知的字元片段組出段落，再串接成 Markdown，預期值不需要
 * 重新分割 Unicode。每批輸入各自成篇，從 HTML、JSON-LD 和 RSS
 * 讀回摘要。標題用已知同名組檢查編號，不推論所有語言的轉寫規則。
 * 輸入限有效文章，沒有文字的段落及瀏覽器實際捲動位置不在此驗證。
 */
import { oracleProperty, differs, pass, violation } from "@tanstack/oracles";
import { buildSite, inBuildSandbox } from "./build-sandbox.js";

const decision = "Decision by Michael Tsai (GitHub Mingx94), 2026-12-17: ";
function headingPost(titles) {
  return {
    titles,
    body: titles
      .map((title, i) => "#".repeat(1 + (i % 6)) + " " + title)
      .join("\n\n"),
  };
}
const headings = [
  ["Main", "main", "main-2", "Main", "article-content", "top"],
  ["連結", "連結", "連結", "連結-2", "連結"],
  ["Ｗｅｂ", "web", "**Web**", "[Web](https://example.com)"],
  ["🎉", "!!!", "???", "漢 字", "漢-字", "é", "é", "A & B", "A &amp; B"],
].map(headingPost);

// 先指定帶格式的標題讀起來是什麼，再獨立算出屬性中的文字。
const visibleTitles = new Map([
  ["**Web**", "Web"],
  ["[Web](https://example.com)", "Web"],
  ["A &amp; B", "A & B"],
  ["`<code>`", "<code>"],
]);
function anchorLabel(title) {
  const text = visibleTitles.get(title) ?? title;
  return (
    "段落連結：" +
    text
      .replaceAll("&", "&amp;")
      .replaceAll('"', "&quot;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
  );
}

// 依原文指定語意相同的標題組，與頁面使用的轉寫演算法分開。
const groups = [
  ["main", "main", "main-2", "main", "article-content", "top"],
  ["連結", "連結", "連結", "連結-2", "連結"],
  ["web", "web", "web", "web"],
  ["section", "section", "section", "漢-字", "漢-字", "é", "é", "a-b", "a-b"],
];
function numbered(bases) {
  const used = new Set(["main", "article-content", "top"]);
  return bases.map((base) => {
    const candidates = [
      base,
      ...Array.from({ length: used.size }, (_, i) => base + "-" + (i + 2)),
    ];
    const id = candidates.find((name) => !used.has(name));
    used.add(id);
    return id;
  });
}

const explicit = ["手動摘要 & <測試>", "", "👩‍💻".repeat(121)].map(
  (description) => ({ description, body: "第一段" }),
);
const units = ["中", "🦊", "e\u0301", "🇹🇼", "👍🏽", "👩‍💻", "❤️", "👨‍👩‍👧‍👦"];
const automatic = units.flatMap((unit) =>
  Array.from({ length: 9 }, (_, offset) => {
    const parts = [
      ...Array(119 - offset).fill("字"),
      unit,
      ..."最末尾的內容夠長才會截斷",
    ];
    return { body: parts.join("") + "\n\n下一段", parts };
  }),
);
automatic.push(
  {
    body: "## 標題\n\n**粗體** [連結](https://example.com) `code` &amp; 字\n換行\n\n下一段",
    parts: [..."粗體 連結 code & 字 換行"],
  },
  { body: "第一行  \n第二行", parts: [..."第一行 第二行"] },
  ...[119, 120, 121].map((n) => ({
    body: "👍🏽".repeat(n),
    parts: Array(n).fill("👍🏽"),
  })),
);

function anchors(html) {
  const body = html.match(/<div id="article-content">([\s\S]*?)<\/div>/)[1];
  const ids = [...html.matchAll(/\sid="([^"]*)"/g)].map((m) => m[1]);
  return [...body.matchAll(/<h[1-6]\b([^>]*)>([\s\S]*?)<\/h[1-6]>/g)].map(
    ([, attrs, content]) => {
      const id = attrs.match(/\bid="([^"]+)"/)?.[1];
      const targets = [
        ...content.matchAll(/<a class="heading-anchor" href="#([^"]+)"/g),
      ].map((m) => decodeURIComponent(m[1]));
      return {
        id,
        label: content.match(
          /<a class="heading-anchor"[^>]*\saria-label="([^"]*)"/,
        )?.[1],
        unique: Boolean(id) && ids.filter((x) => x === id).length === 1,
        linked: Boolean(id) && targets.length === 1 && targets[0] === id,
      };
    },
  );
}

function decode(text) {
  return text
    ?.replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&amp;", "&");
}
function descriptions(html, rss) {
  const meta = [
    ...html.matchAll(
      /<meta (?:name|property)="(?:og:|twitter:)?description" content="([^"]*)"/g,
    ),
  ].map((m) => decode(m[1]));
  const data = JSON.parse(
    html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1],
  );
  return [...meta, data.description, decode(rss)];
}
const copies = (text) => Array(5).fill(text);

function state(plan) {
  if (plan.titles) return plan.titles[0];
  if (plan.parts)
    return plan.parts.length < 120
      ? "short"
      : plan.parts.length === 120
        ? "exact"
        : "long";
  return plan.description === "" ? "empty override" : "override";
}

function law(id, statement, plans, model, read, wrong) {
  oracleProperty({
    id,
    owns: [
      "build.js#renderHeading",
      "build.js#headingId",
      "build.js#reservedIds",
      "build.js#plainText",
      "build.js#postDescription",
    ],
    law: {
      statement,
      authority: decision + statement + "（README.md 寫文章、build.test.js）",
      limits: "有效文章與列舉的 Markdown 語法，不檢查捲動位置。",
    },
    histories: { enumerated: [plans], states: [...new Set(plans.map(state))] },
    reached: (batch) => new Set(batch.map(state)),
    label: (batch) => "batch of " + batch.length,
    model: (batch) => batch.map(model),
    async driver(batch, observe) {
      try {
        await inBuildSandbox(async (fs, root) => {
          for (const [i, { description, body }] of batch.entries()) {
            const dir = "posts/p" + i;
            fs.mkdirSync(dir, { recursive: true });
            const meta = { title: "p" + i, date: "2026-01-01", description };
            fs.writeFileSync(
              dir + "/index.md",
              "---\n" + JSON.stringify(meta) + "\n---\n" + body,
            );
          }
          await buildSite(root);
          const rss = new Map(
            [
              ...fs
                .readFileSync("dist/rss.xml", "utf8")
                .matchAll(
                  /<item><title>(p\d+)<\/title><description>([\s\S]*?)<\/description>/g,
                ),
            ].map(([, slug, text]) => [slug, text]),
          );
          for (const i of batch.keys()) {
            const slug = "p" + i;
            observe(
              slug,
              read(
                fs.readFileSync("dist/blog/" + slug + ".html", "utf8"),
                rss.get(slug),
              ),
            );
          }
        });
      } catch (error) {
        observe("build", { error: String(error) });
      }
    },
    check(batch, trace, expected) {
      const error = trace.find((row) => row.value?.error);
      if (error) return violation("build", error.value.error, id);
      for (const [i, value] of expected.entries()) {
        const actual = trace[i]?.value;
        const failure = differs(
          "p" + i,
          id,
          actual,
          value,
          JSON.stringify({
            input: batch[i].body,
            actual,
            expected: value,
          }),
        );
        if (failure) return failure;
      }
      return differs("batch", id, trace.length, batch.length) ?? pass;
    },
    calibrations: [
      {
        name: id + "-wrong",
        law: id,
        history: { enumerated: 0 },
        corrupt: ([first, ...rest]) => [{ ...first, value: wrong }, ...rest],
      },
    ],
  });
}
law(
  "unique",
  "每個標題的 ID 在整頁唯一。",
  headings,
  (p) => p.titles.map(() => true),
  (html) => anchors(html).map((a) => a.unique),
  [false],
);
law(
  "target",
  "每個錨點都指向自己的標題。",
  headings,
  (p) => p.titles.map(() => true),
  (html) => anchors(html).map((a) => a.linked),
  [false],
);
law(
  "numbering",
  "同名標題依序使用未被占用的編號。",
  headings,
  (_, i) => numbered(groups[i]),
  (html) => anchors(html).map((a) => a.id),
  ["main"],
);
law(
  "anchor-label",
  "每個段落錨點的 aria-label 都包含正確且經 HTML 跳脫的標題純文字。",
  [headingPost(["A & B", '"標題"', "`<code>`", "👩‍💻"]), ...headings],
  (p) => p.titles.map(anchorLabel),
  (html) => anchors(html).map((a) => a.label),
  [
    "段落連結：A & B",
    "段落連結：&quot;標題&quot;",
    "段落連結：&lt;code&gt;",
    "段落連結：👩‍💻",
  ],
);
law(
  "manual",
  "每篇手動摘要優先於自動摘要。",
  explicit,
  (p) => copies(p.description),
  descriptions,
  copies("第一段"),
);
law(
  "excerpt",
  "每篇自動摘要取第一段純文字的前 120 個完整可見字元。",
  automatic,
  (p) => copies(p.parts.slice(0, 120).join("")),
  descriptions,
  copies("字".repeat(119)),
);
