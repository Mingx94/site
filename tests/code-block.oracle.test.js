/**
 * node build.js 完成時，文章的程式碼區塊依語言上色，讀者仍能複製原文。
 * 本檔檢查 build.js 的 loadLanguage、languageKey、renderCode 和 highlight。
 *
 * node build.js // → c++、c\+\+、c&#43;&#43; 都顯示 C++ 並上色
 *               // → 未標語言、unknown-lang 和 es-tag-html 顯示純文字
 *               // → 空白行、縮排和行尾換行完整保留
 *               // → <script> 是文字
 *               // → 多種語言混用也能建置
 *
 * 只比對原始標記會把同一種 C++ 拆成三種語言。README.md「寫文章」
 * 規定「程式碼區塊由 Shiki 在建置時上色」及「Markdown 不執行 HTML」。
 * Decision by Michael Tsai (GitHub Mingx94), 2026-12-17:
 * 每個支援的語言與別名都要正確上色，含 Markdown 跳脫形式。
 * 每個未指定、不支援或缺少 displayName 的語言都顯示純文字。
 * 每個區塊保留原始文字、縮排和換行，供 public/article.js 複製。
 * 每個區塊的 HTML 都只能顯示為文字。每篇混用合法區塊的文章都能建置。
 *
 * 從已知語言產生各種拼法，無須從標記反推語言。批次建置後依序讀取
 * 工具列、深淺色標記、文字與 HTML，逐一比對輸入。區塊前的 HTML
 * 字樣不能讓 Markdown 略過接下來的程式碼。空白不要求色彩。
 * 範圍為下列代表語言和語法，換行使用 LF。不固定色票或分詞方式，
 * 也不操作瀏覽器剪貼簿，僅驗證複製按鈕所讀取的文字。
 */
import { oracleProperty, differs, pass, violation } from "@tanstack/oracles";
import { buildSite, inBuildSandbox } from "./build-sandbox.js";

// 從語言及原文往前產生 Markdown，預期值不依賴網站的解碼器。
const supported = [
  ["C++", "c++", "cpp"], ["C#", "c#", "csharp"], ["F#", "f#", "fsharp"],
  ["Wenyan", "文言", "wenyan"], ["TypeScript", "ts", "typescript"],
  ["JavaScript", "js", "javascript"], ["Bash", "bash"], ["JSON", "json"],
  ["Astro", "astro"], ["Python", "py", "python"],
];
const colored = supported.flatMap(([language, ...keys]) =>
  keys.flatMap((key) => {
    const entity = [...key].map((c) => "&#" + c.codePointAt(0) + ";").join("");
    const forms = new Set([
      key, key.toUpperCase() + " title", key.replace(/[+#]/g, "\\$&"),
      key.replaceAll("+", "&#43;"), entity, "  " + key + "&#32;title",
    ]);
    return [...forms].map((info) => ({ info, language, body: "const a = 1;\n" }));
  }),
);
const plain = [
  "", "unknown-lang", "constructor", "__proto__", "c&amp;#43;&amp;#43;",
  "angular-expression", "angular-inline-style", "angular-inline-template",
  "angular-let-declaration", "angular-template", "angular-template-blocks",
  "es-tag-css", "es-tag-glsl", "es-tag-html", "es-tag-sql", "es-tag-xml",
  "markdown-nix", "markdown-vue", "vue-directives", "vue-interpolations",
  "vue-sfc-style-variable-injection",
].map((info) => ({ info, body: "x\n" }));
const contents = ["ts", "c++", "unknown-lang", ""].flatMap((info) =>
  ["", "\n", "\n\n", "  \t \n", "  a\t b   \n", "👩‍💻 é 字\n\n",
    "if (x < y && ready) {\n  run();\n}\n", "<script>alert(1)</script>\n",
    '</code></pre><em>"&lt;"</em>\n', "&amp; &#43; &copy;\n",
  ].map((body) => ({ info, body })),
);
const afterHtml = { prefix: "<div>\n", info: "ts", body: "<em>text</em>\n" };
const indented = { indent: true, body: "indented & plain\n" };

function markdown({ info, body, indent, prefix = "" }) {
  return indent ? "    " + body : prefix + "```" + info + "\n" + body + "```\n";
}

// 只移除上色標記，實體只解一次，以免掩蓋雙重跳脫。
function text(html) {
  return html.replace(/<[^>]*>/g, "").replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">").replaceAll("&quot;", '"').replaceAll("&amp;", "&");
}
function blocks(html) {
  return [...html.matchAll(/<div class="code-toolbar">.*?<\/span>(.*?)<\/div>\s*<pre([^>]*)><code>(.*?)<\/code><\/pre>/gs)]
    .map(([, label, attrs, code]) => ({
      label: text(label),
      shiki: attrs.includes('class="shiki"'),
      colored: /<span style="--shiki-light:#[\da-f]+;--shiki-dark:#[\da-f]+">\S/i.test(code),
      text: text(code),
      safe: !code.replace(/<span style="[^"]*">|<\/span>/g, "").includes("<"),
    }));
}

function law(id, statement, batch, state, predict, read, wrong) {
  oracleProperty({
    id,
    owns: ["build.js#loadLanguage", "build.js#languageKey", "build.js#renderCode", "build.js#highlight"],
    law: {
      statement,
      authority: "Decision by Michael Tsai (GitHub Mingx94), 2026-12-17: " +
        statement + "（README.md 寫文章、build.test.js、public/article.js）",
      limits: "列舉語言與 LF 原文，驗證建置輸出，不固定色票或操作剪貼簿。",
    },
    histories: { enumerated: [batch], states: [...new Set(batch.map(state))] },
    reached: (plan) => new Set(plan.map(state)),
    label: (plan) => "blocks " + plan.length,
    model: (plan) => plan.map(predict),
    // 同一篇文章混排各個區塊，只啟動一次真正的建置程序。
    async driver(plan, observe) {
      try {
        await inBuildSandbox(async (fs, root) => {
          fs.mkdirSync("posts/demo", { recursive: true });
          fs.writeFileSync("posts/demo/index.md",
            "---\ntitle: Example\ndate: 2026-12-17\n---\n" + plan.map(markdown).join("\n"));
          await buildSite(root);
          const output = blocks(fs.readFileSync("dist/blog/demo.html", "utf8"));
          for (const [i, block] of output.entries()) observe(String(i), read(block));
        });
      } catch (error) {
        observe("build", { error: String(error) });
      }
    },
    // 數量和順序都屬於文章，遺失的區塊不能因為沒有觀測值而通過。
    check(plan, trace, expected) {
      const error = trace.find((row) => row.value?.error);
      if (error) return violation("build", error.value.error, id);
      for (const [i, value] of expected.entries()) {
        const actual = trace[i]?.value;
        const failure = differs(String(i), id, actual, value,
          JSON.stringify({ input: plan[i], actual, expected: value }));
        if (failure) return failure;
      }
      return differs("count", id, trace.length, expected.length) ?? pass;
    },
    calibrations: [{
      name: id + "-wrong", law: id, history: { enumerated: 0 },
      corrupt: ([first, ...rest]) => [{ ...first, value: wrong }, ...rest],
    }],
  });
}

const appearance = ({ label, shiki, colored }) => [label, shiki, colored];
const syntax = (p) => p.prefix || (p.indent ? "indent" : p.info || "unmarked");
law("highlight", "每個支援的語言與別名都正確上色，含 Markdown 跳脫形式。",
  colored, (p) => p.language, (p) => [p.language, true, true],
  appearance, ["純文字", false, false]);
law("plain", "每個未指定、不支援或缺少 displayName 的語言都顯示純文字。",
  [...plain, indented], syntax, () => ["純文字", false, false],
  appearance, ["C++", true, true]);
law("copy", "每個區塊保留原始文字、縮排和換行。",
  [...contents, indented], (p) => p.body || "empty", (p) => p.body, (b) => b.text, "lost");
law("escape", "每個區塊的 HTML 都只能顯示為文字。",
  [...contents, afterHtml], syntax, () => true, (b) => b.safe, false);
law("mixed", "每篇混用合法區塊的文章都能成功建置。",
  [...colored, ...plain, ...contents, indented], syntax, () => true, () => true, false);
