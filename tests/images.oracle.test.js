/**
 * node build.js 完成後，selectCover 選定的封面、prepareImage 產生的圖片和文章頁必須一致。
 * 作者指定的封面優先，未指定時 WebP 優先於 JPEG，其次才是其他格式。
 *
 * node build.js // → 引用的原檔逐位元保留
 *               // → 480px 的圖片不放大
 *               // → 旋轉後寬 721px 的圖在 HTML 標示 721px
 *               // → 動畫仍可播放
 *               // → 481px 的單幀 GIF 封面有 480px WebP 和 480、481px AVIF
 *               // → cover.webp 優先於 cover.jpg，除非另有指定
 *
 * 只有 32px 寬的直式原圖旋轉後可能需要 720px 的縮圖。
 * README.md「寫文章」要求保留每張引用的原圖，任何縮圖都不能
 * 超過原圖顯示寬度，每張動畫都保留動態原檔。build.test.js 比對
 * 圖片尺寸與候選檔案，所有 HTML 尺寸都應符合圖片的實際顯示尺寸。
 * Decision by Michael Tsai (GitHub Mingx94), 2026-12-17:
 * 每組候選圖都應先採用指定封面，再依 WebP、JPG、其他格式選取。
 *
 * 每張靜態圖（含單幀 GIF）在小於顯示寬度的各級距都要有 WebP。
 * 超過 480px 的靜態封面也要有相同級距的 AVIF，另補到原寬或 1600px。
 * 多幀動畫不產生靜態縮圖。
 *
 * 用已知像素與方向產生圖檔，建置後比對位元、解碼尺寸和 HTML。
 * 同一條規則的輸入各自成篇，一次建置後依文章逐一核對。
 * 同一張圖也可以同時出現在封面與內文。候選圖的優先級由格式決定，
 * 同級不指定順序。輸入限本機有效圖片，不檢查壓縮品質或瀏覽器選圖。
 */
import { oracleProperty, differs, pass, violation } from "@tanstack/oracles";
import sharp from "sharp";
import { join } from "node:path";
import { buildSite, inBuildSandbox } from "./build-sandbox.js";

const decision = "Decision by Michael Tsai (GitHub Mingx94), 2026-12-17: ";
const widths = [480, 720, 960, 1200, 1600];
const still = (width, name = "圖.png", rotate = false) => ({
  width,
  height: 32,
  rotate,
  names: [name],
  cover: name,
  inline: name,
});
const motion = { ...still(800, "cover.gif"), animated: true };
const inline = { ...still(1000), cover: undefined };
const rotated = still(721, "cover.jpg", true);
const images = [
  still(240),
  still(481, "cover.gif"),
  ...widths.flatMap((w) => [w - 1, w, w + 1].map((n) => still(n))),
  inline,
  rotated,
  motion,
];
const choices = [
  { names: ["cover.jpg", "cover.webp"], cover: "cover.jpg" },
  { names: ["cover.webp", "other.png"], cover: "other.png" },
  { names: ["cover.jpg", "cover.webp"] },
  { names: ["cover.avif", "cover.jpg"] },
  { names: ["cover.png", "cover.webp"] },
  { names: ["cover.gif", "cover.jpeg"] },
  { names: ["cover.JPG", "COVER.WEBP"] },
  { names: ["cover.png"] },
  { names: ["cover.gif", "cover.png"] },
  { names: ["other.webp"] },
].map((c) => ({ width: 64, height: 32, ...c }));

// 只預測優先級，讓同級候選圖都能通過。
function preferred({ names, cover }) {
  if (cover) return [cover];
  const candidates = names.filter(
    (n) => n.split(".")[0].toLowerCase() === "cover",
  );
  const rank = (n) =>
    ({ webp: 0, jpg: 1, jpeg: 1 })[n.split(".").at(-1).toLowerCase()] ?? 2;
  const best = Math.min(...candidates.map(rank));
  return candidates.length
    ? candidates.filter((n) => rank(n) === best)
    : [null];
}

// 動畫的兩幀內容不同，避免編碼器合併相同畫面。
async function fixture({ width, height, rotate, animated }, path) {
  if (animated) {
    const size = width * height * 3;
    await sharp(Buffer.concat([Buffer.alloc(size), Buffer.alloc(size, 255)]), {
      raw: { width, height: 2 * height, channels: 3, pageHeight: height },
    })
      .gif({ delay: [100, 200] })
      .toFile(path);
  } else {
    const image = sharp({
      create: {
        width: rotate ? height : width,
        height: rotate ? width : height,
        channels: 3,
        background: "blue",
      },
    });
    await (rotate ? image.withMetadata({ orientation: 6 }) : image).toFile(
      path,
    );
  }
}

async function writePost(plan, slug, fs, root) {
  fs.mkdirSync(`posts/${slug}`, { recursive: true });
  for (const file of plan.names)
    await fixture(plan, join(root, `posts/${slug}`, file));
  const meta = { title: slug, date: "2026-01-01", cover: plan.cover };
  fs.writeFileSync(
    `posts/${slug}/index.md`,
    "---\n" +
      JSON.stringify(meta) +
      "\n---\n" +
      (plan.inline ? "![圖](./" + plan.inline + ")" : "text"),
  );
}

async function readPost(plan, slug, fs) {
  const html = fs.readFileSync(`dist/blog/${slug}.html`, "utf8");
  const img = [...html.matchAll(/<img [^>]*>/g)].map((m) => m[0]);
  const src = (tag) => decodeURIComponent(tag.match(/ src="([^"]+)"/)[1]);
  const cover = html.match(/<picture>[\s\S]*?<img [^>]*>/)?.[0];
  const original = plan.inline;
  const base = `dist/blog/${slug}/`;
  const sizes = fs.existsSync(base + "sizes")
    ? fs.readdirSync(base + "sizes")
    : [];
  const metaOf = async (path) => sharp(fs.readFileSync(path)).metadata();
  const variants = await Promise.all(
    sizes.map(async (file) => {
      const { format, compression, width } = await metaOf(
        base + "sizes/" + file,
      );
      // Sharp 用 HEIF 容器與 AV1 編碼表示 AVIF，副檔名無法證明格式。
      return {
        format: format === "heif" && compression === "av1" ? "avif" : format,
        width,
      };
    }),
  );
  const declared = [];
  for (const tag of img) {
    const { autoOrient } = await metaOf("dist" + src(tag));
    declared.push([
      Number(tag.match(/ width="(\d+)"/)?.[1]),
      Number(tag.match(/ height="(\d+)"/)?.[1]),
      autoOrient.width,
      autoOrient.height,
    ]);
  }
  const candidates = [];
  for (const [, set] of html.matchAll(/(?:image)?srcset="([^"]+)"/g)) {
    for (const part of set.split(",")) {
      const [url, w] = part.trim().split(/\s+/);
      const m = await metaOf("dist" + decodeURIComponent(url));
      candidates.push([w, m.autoOrient.width + "w"]);
    }
  }
  return {
    cover: cover ? src(cover) : null,
    preserved:
      original &&
      fs
        .readFileSync(`posts/${slug}/${original}`)
        .equals(fs.readFileSync(base + original)),
    variants,
    declared,
    candidates,
    frames: plan.animated
      ? await Promise.all(
          img.map(async (tag) => (await metaOf("dist" + src(tag))).pages),
        )
      : [],
  };
}

function reached(p) {
  return [
    p.animated ? "animated" : "still",
    p.cover ? "explicit" : "automatic",
    ...(p.names.length > 1 ? ["competing"] : []),
    ...(p.inline?.endsWith(".gif") && !p.animated ? ["single-frame"] : []),
    ...(p.rotate ? ["rotated"] : []),
    ...(widths.includes(p.width) ? ["threshold"] : []),
  ];
}

function law(
  id,
  statement,
  plans,
  model,
  project,
  wrong,
  authority = "README.md 寫文章、build.test.js 圖片尺寸",
) {
  // 每批只共用一次建置，不跨規則、校準或重播共用結果。
  const batch = plans.map((plan, i) => ({ plan, slug: "p" + i }));
  oracleProperty({
    id,
    owns: ["build.js#prepareImage", "build.js#selectCover"],
    law: {
      statement,
      authority,
      limits: "有效本機圖檔，檢查文章頁與檔案，不測瀏覽器解碼。",
    },
    histories: {
      enumerated: [batch],
      states: [...new Set(plans.flatMap(reached))],
    },
    label: (entries) => `batch of ${entries.length}`,
    reached: (entries) => new Set(entries.flatMap(({ plan }) => reached(plan))),
    model: (entries) => entries.map(({ plan, slug }) => model(plan, slug)),
    async driver(entries, observe) {
      let checkpoint = "setup";
      try {
        await inBuildSandbox(async (fs, root) => {
          for (const { plan, slug } of entries) {
            checkpoint = slug;
            await writePost(plan, slug, fs, root);
          }
          checkpoint = "build";
          await buildSite(root);
          for (const { plan, slug } of entries) {
            checkpoint = slug;
            observe(slug, project(await readPost(plan, slug, fs), plan));
          }
        });
      } catch (error) {
        observe(checkpoint, { error: String(error) });
      }
    },
    check(entries, trace, expected) {
      const error = trace.find(({ value }) => value?.error);
      if (error) return violation(error.checkpoint, error.value.error, id);
      for (const [i, { plan, slug }] of entries.entries()) {
        const actual = trace[i]?.value;
        if (id === "cover" && expected[i].includes(actual)) continue;
        const failure = differs(
          slug,
          id,
          actual,
          expected[i],
          JSON.stringify({ slug, plan, actual, expected: expected[i] }),
        );
        if (failure) return failure;
      }
      return differs("batch", id, trace.length, entries.length) ?? pass;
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

// 原寬直接使用原檔，因此 WebP 僅需較小級距。AVIF 封面則包含上限。
function requiredVariants(plan) {
  if (plan.animated || plan.width <= 480) return [];
  const smaller = widths.filter((w) => w < plan.width);
  const required = smaller.map((w) => "webp:" + w);
  if (preferred(plan)[0] !== null) {
    const coverWidths = new Set([...smaller, Math.min(plan.width, 1600)]);
    for (const w of coverWidths) required.push("avif:" + w);
  }
  return required.sort();
}

law(
  "thumbnails",
  "每張靜態圖片都有各較小級距的 WebP，超過 480px 的靜態封面另有對應 AVIF，多幀動畫不產生靜態縮圖。",
  [
    still(481, "single.gif"),
    ...images,
    ...[480, 720, 721, 1600, 1601].map((w) => still(w, "cover.gif")),
    { ...still(960, "cover.webp"), cover: undefined },
    { ...still(481, "inline.gif"), cover: undefined },
  ],
  requiredVariants,
  (out) => out.variants.map(({ format, width }) => format + ":" + width).sort(),
  [],
  decision + "README.md「寫文章」的縮圖級距涵蓋單幀 GIF，靜態封面另產生 AVIF。",
);

law(
  "original",
  "每張引用的圖片都保留原始位元。",
  images,
  () => true,
  (out) => out.preserved,
  false,
);
law(
  "bounds",
  "每張縮圖都不超過原圖的顯示寬度。",
  images,
  () => [],
  (out, p) => out.variants.filter(({ width }) => width > p.width),
  [{ format: "webp", width: 481 }],
);
law(
  "dimensions",
  "每個 HTML 尺寸都符合檔案的實際顯示尺寸。",
  images,
  (p) => ({
    images: Array(p.cover ? 2 : 1).fill([p.width, p.height, p.width, p.height]),
    errors: [],
  }),
  (out) => ({
    images: out.declared,
    errors: out.candidates.filter(([a, b]) => a !== b),
  }),
  { images: [[1, 2, 3, 4]], errors: [] },
);
law(
  "animation",
  "每張動畫都保留動態原圖。",
  [motion],
  () => ({ frames: [2, 2], variants: [] }),
  (out) => ({ frames: out.frames, variants: out.variants }),
  { frames: [1, 1], variants: [] },
);
law(
  "cover",
  "每篇文章依指定封面、WebP、JPEG、其他格式選擇封面。",
  choices,
  (p, slug) => preferred(p).map((n) => (n ? `/blog/${slug}/${n}` : null)),
  (out) => out.cover,
  "/blog/p0/cover.webp",
  decision + "指定封面優先，其次為 WebP、JPG 和其他格式。",
);
