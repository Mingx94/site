import {
  readFileSync,
  writeFileSync,
  mkdirSync,
  readdirSync,
  cpSync,
  rmSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { transformSync } from "esbuild";
import sharp from "sharp";
import { parse } from "yaml";
import { createOnigurumaEngine } from "@shikijs/engine-oniguruma";
import { languageNames, languageAliasNames } from "@shikijs/langs";
import {
  createShikiPrimitiveAsync,
  codeToTokensWithThemes,
} from "@shikijs/primitive";
import light from "@shikijs/themes/github-light";
import dark from "@shikijs/themes/github-dark";
import MarkdownIt from "markdown-it";

const origin = "https://vartifact.cc";
const siteName = "Midtone";
const title = `${siteName} | 部落格`;
const description = "分享技術及生活";
const socials = Object.entries({
  GitHub: "https://github.com/Mingx94",
  LinkedIn: "https://www.linkedin.com/in/ming-hsuan-tsai94/",
  X: "https://x.com/mingx94",
}).map(
  ([name, url]) =>
    `<a href="${url}" target="_blank" rel="noreferrer">${name}</a>`,
);
const md = new MarkdownIt({ html: false });
const esc = md.utils.escapeHtml;
md.renderer.rules.table_open = () => '<div class="table-wrapper"><table>';
md.renderer.rules.table_close = () => "</table></div>";
// Load grammars only for languages used in published Markdown.
const themes = { light: light.name, dark: dark.name };
const highlighter = await createShikiPrimitiveAsync({
  engine: createOnigurumaEngine(import("@shikijs/engine-oniguruma/wasm-inlined")),
  themes: [light, dark],
});
const supported = new Set([...languageNames, ...languageAliasNames]);
// These aliases have no matching export in @shikijs/langs.
const aliases = new Map([
  ["c++", "cpp"], ["c#", "csharp"], ["f#", "fsharp"], ["文言", "wenyan"],
]);
const languages = new Map();
async function loadLanguage(key) {
  const name = aliases.get(key) ?? key;
  if (!supported.has(name) || languages.has(key)) return;
  const { default: grammars } = await import(/* @vite-ignore */ `@shikijs/langs/${name}`);
  const language = grammars.at(-1);
  if (!language.displayName) return;
  highlighter.loadLanguageSync(...grammars);
  languages.set(key, language);
}
const badges = new Map([
  ["typescript", "TS"], ["javascript", "JS"], ["shellscript", "$"],
  ["json", "{}"], ["astro", "A"],
]);
const colorReplacements = {
  "github-light": {
    "#d73a49": "#813bb4", "#6f42c1": "#225cca", "#032f62": "#04705d",
  },
  "github-dark": {
    "#f97583": "#cca2ff", "#b392f0": "#8ebfff", "#9ecbff": "#69e2be",
  },
};

const languageKey = (info) =>
  md.utils.unescapeAll(info).trim().split(/\s+/, 1)[0].toLowerCase();
// Render Shiki tokens directly to avoid a general-purpose HTML syntax tree.
function highlight(content, lang) {
  const lines = codeToTokensWithThemes(highlighter, content, {
    lang, themes, colorReplacements,
  });
  function span({ content, variants }) {
    if (!content.trim()) return content;
    const style = `--shiki-light:${variants.light.color};--shiki-dark:${variants.dark.color}`;
    return `<span style="${style}">${esc(content)}</span>`;
  }
  const html = lines.map((line) => line.map(span).join("")).join("\n");
  return `<pre class="shiki" tabindex="0"><code>${html}</code></pre>`;
}
function renderCode(tokens, i) {
  const { content, info } = tokens[i];
  const key = languageKey(info);
  const language = languages.get(key);
  const label = key === "bash" ? "Bash" : language?.displayName ?? "純文字";
  const badge = badges.get(language?.name) ?? "</>";
  const pre = language
    ? highlight(content, language.name)
    : `<pre><code>${esc(content)}</code></pre>`;
  return `<div class="code-block">
<div class="code-toolbar"><span class="code-badge" aria-hidden="true">${esc(badge)}</span>${esc(label)}</div>
${pre}</div>\n`;
}
md.renderer.rules.fence = renderCode;
md.renderer.rules.code_block = renderCode;

const read = (file) => readFileSync(file, "utf8");
// 模板和靜態檔跟著程式走，文章和輸出在呼叫端指定的目錄。
const here = dirname(fileURLToPath(import.meta.url));
const own = (file) => read(join(here, file));
// Inline the small, static assets once per page to avoid blocking network trips.
function minify(file, loader) {
  return transformSync(own("public/" + file), {
    loader,
    minify: true,
    target: "es2020",
  }).code;
}
const styles = minify("style.css", "css");
const articleStyles = minify("article.css", "css");
const themeScript = minify("theme.js", "js");
const articleScript = minify("article.js", "js");

function write(root, file, data) {
  const path = join(root, "dist", file);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, data);
}
function template(name, values) {
  return own(`templates/${name}.html`).replace(/\{\{(\w+)\}\}/g, (_, key) => {
    if (!Object.hasOwn(values, key)) throw Error(`Missing ${name}.${key}`);
    return values[key];
  });
}
const validDate = (d) =>
  typeof d === "string" &&
  /^\d{4}-\d\d-\d\d$/.test(d) &&
  Number.isFinite(Date.parse(d)) &&
  new Date(d).toISOString().startsWith(d);
const validName = (s) => typeof s === "string" && /^[\p{L}\p{N}_-]+$/u.test(s);
const imageFile = /^[\p{L}\p{N}_.-]+\.(?:png|jpg|jpeg|webp|avif|gif)$/iu;
function headingId(text, used) {
  const base =
    text
      .normalize("NFKC")
      .toLocaleLowerCase("zh-TW")
      .trim()
      .replace(/[^\p{L}\p{N}]+/gu, "-")
      .replace(/^-+|-+$/g, "") || "section";
  let id = base;
  for (let n = 2; used.has(id); n += 1) id = `${base}-${n}`;
  used.add(id);
  return id;
}

const reservedIds = [
  ...(own("templates/base.html") + own("templates/post.html")).matchAll(
    /\bid="([^"]+)"/g,
  ),
].map((m) => m[1]);
function plainText(inline) {
  return inline.children
    .filter((t) =>
      ["text", "code_inline", "softbreak", "hardbreak"].includes(t.type),
    )
    .map((t) => (t.type.endsWith("break") ? " " : t.content))
    .join("")
    .trim();
}
function renderHeading(tokens, i, options, env, self) {
  const title = plainText(tokens[i + 1]) || "段落";
  const id = headingId(title, env.ids);
  tokens[i].attrSet("id", id);
  return (
    self.renderToken(tokens, i, options) +
    `<a class="heading-anchor" href="#${encodeURIComponent(id)}" aria-label="段落連結：${esc(title)}">#</a>`
  );
}
md.renderer.rules.heading_open = renderHeading;

const sizes =
  "(max-width: 420px) calc(100vw - 32px), (max-width: 720px) calc(100vw - 44px), min(45rem, calc(100vw - 64px))";
async function prepareImage(dir, folder, path, file, isCover) {
  const input = join(dir, file);
  const meta = await sharp(input).metadata();
  const { width, height } = meta.autoOrient;
  const src = path + "/" + encodeURIComponent(file);
  const variants = [];
  const avif = [];
  mkdirSync(folder, { recursive: true });
  cpSync(input, join(folder, file));
  // Keep animated originals intact. Never enlarge smaller images.
  if (!(meta.pages > 1)) {
    const widths = [480, 720, 960, 1200, 1600].filter((w) => w < width);
    if (widths.length && width <= 1600) widths.push(width);
    for (const w of widths) {
      mkdirSync(join(folder, "sizes"), { recursive: true });
      const resized = sharp(input).autoOrient().resize(w);
      const name = `${file}.${w}`;
      const url = `${path}/sizes/${encodeURIComponent(name)}`;
      if (w === width) {
        variants.push(`${src} ${w}w`);
      } else {
        await resized
          .clone()
          .webp({ quality: 82 })
          .toFile(join(folder, "sizes", name + ".webp"));
        variants.push(`${url}.webp ${w}w`);
      }
      if (isCover) {
        await resized
          .avif({ quality: 55, effort: 4 })
          .toFile(join(folder, "sizes", name + ".avif"));
        avif.push(`${url}.avif ${w}w`);
      }
    }
  }
  const attrs = { src, width: String(width), height: String(height) };
  if (variants.length) {
    Object.assign(attrs, { srcset: variants.join(", "), sizes });
  }
  return { attrs, avif: avif.join(", ") };
}
function normalizeTags(tags) {
  return [...new Set(tags.map((tag) => tag.toLowerCase()))];
}

function selectCover(cover, images) {
  return (
    cover ??
    images.find((file) => /^cover\.webp$/i.test(file)) ??
    images.find((file) => /^cover\.jpe?g$/i.test(file)) ??
    images.find((file) => /^cover\.[a-z]+$/i.test(file))
  );
}

const graphemes = new Intl.Segmenter("zh-TW");

function postDescription(description, paragraph) {
  if (description !== undefined) return description;
  let count = 0;
  for (const { index } of graphemes.segment(paragraph)) {
    if (count === 120) return paragraph.slice(0, index);
    count += 1;
  }
  return paragraph;
}

async function loadPost(root, slug) {
  if (!validName(slug)) throw Error(`Invalid slug: ${slug}`);
  const dir = join(root, "posts", slug);
  const folder = join(root, "dist/blog", slug);
  const source = read(dir + "/index.md").replaceAll("\r\n", "\n");
  const match = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(source);
  if (!match) throw Error(`Missing YAML front matter in ${dir}`);
  const {
    title,
    date,
    updated,
    description,
    tags = [],
    cover,
    coverAlt = "",
    draft = false,
  } = parse(match[1]);
  if (typeof draft !== "boolean") throw Error(`Invalid draft in ${dir}`);
  if (draft) return null;
  if (
    typeof title !== "string" ||
    !title.trim() ||
    !validDate(date) ||
    (updated !== undefined && !validDate(updated)) ||
    !Array.isArray(tags) ||
    !tags.every(validName) ||
    (description !== undefined && typeof description !== "string") ||
    (cover !== undefined && typeof cover !== "string") ||
    typeof coverAlt !== "string"
  )
    throw Error(`Invalid metadata in ${dir}`);
  const path = "/blog/" + encodeURIComponent(slug);
  const images = readdirSync(dir, { withFileTypes: true })
    .filter((f) => f.isFile() && imageFile.test(f.name))
    .map((f) => f.name);
  const prepared = new Map();
  async function localImage(name, isCover = false) {
    const file = decodeURIComponent(name.replace(/^\.\//, ""));
    if (!images.includes(file)) throw Error(`Missing image: ${dir}/${file}`);
    if (!prepared.has(file))
      prepared.set(file, await prepareImage(dir, folder, path, file, isCover));
    return prepared.get(file);
  }
  const coverName = selectCover(cover, images);
  const preparedCover = coverName ? await localImage(coverName, true) : null;
  const tokens = md.parse(match[2], {});
  let excerpt = "";
  for (const [i, block] of tokens.entries()) {
    if (block.type === "fence") await loadLanguage(languageKey(block.info));
    if (
      !excerpt &&
      tokens[i - 1]?.type === "paragraph_open" &&
      block.type === "inline"
    )
      excerpt = plainText(block);
    for (const token of block.children ?? []) {
      if (token.type !== "image") continue;
      const { attrs } = await localImage(token.attrGet("src"));
      for (const [key, value] of Object.entries(attrs))
        token.attrSet(key, value);
      token.attrSet("loading", "lazy");
      token.attrSet("decoding", "async");
    }
  }
  const body = md.renderer.render(tokens, md.options, {
    ids: new Set(reservedIds),
  });
  return {
    slug,
    path,
    title,
    date,
    updated,
    description: postDescription(description, excerpt),
    tags: normalizeTags(tags),
    cover: preparedCover,
    coverAlt,
    body,
    source,
  };
}
// 日期新到舊，同日依 slug 碼位（UTF-8 位元組順序），不受建置機器語言影響。
const newestFirst = (a, b) =>
  (a.date < b.date) - (a.date > b.date) ||
  Buffer.compare(Buffer.from(a.slug), Buffer.from(b.slug));
function page(site, path, name, content, desc = description, post) {
  const canonical = origin + path;
  const image = origin + (post?.cover?.attrs.src || "/og.jpg");
  const active = 'aria-current="page" class="active"';
  const missing = path === "/404";
  let extra = missing ? '<meta name="robots" content="noindex">' : "";
  if (post) {
    const data = {
      "@context": "https://schema.org",
      "@type": "BlogPosting",
      headline: post.title,
      description: desc,
      datePublished: post.date,
      dateModified: post.updated || post.date,
      url: canonical,
      image,
      author: {
        "@type": "Person",
        name: "Michael Tsai",
        url: origin + "/about",
      },
    };
    extra = `<link rel="alternate" type="text/markdown" href="${path}.md">
 ${post.cover?.avif ? `<link rel="preload" as="image" type="image/avif" imagesrcset="${esc(post.cover.avif)}" imagesizes="${sizes}" fetchpriority="high">` : ""}
 <script type="application/ld+json">${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>`;
  }
  const html = template("base", {
    siteName: esc(siteName),
    title: esc(name),
    description: esc(desc),
    canonical,
    image,
    type: post ? "article" : "website",
    extra,
    styles: post ? styles + articleStyles : styles,
    scripts: post ? themeScript + articleScript : themeScript,
    content,
    navhome: path === "/" ? active : "",
    navblog: path.startsWith("/blog") ? active : "",
    navabout: path === "/about" ? active : "",
  });
  write(site.root, path === "/" ? "index.html" : decodeURIComponent(path) + ".html", html);
  if (!missing)
    site.urls.push(
      `<url><loc>${canonical}</loc>${post ? `<lastmod>${post.updated || post.date}</lastmod>` : ""}</url>`,
    );
}
const tagPath = (t) => "/tags/" + encodeURIComponent(t);
function coverPicture(p) {
  const source = p.cover.avif
    ? `<source type="image/avif" srcset="${esc(p.cover.avif)}" sizes="${sizes}">`
    : "";
  const attributes = Object.entries(p.cover.attrs)
    .map(([key, value]) => `${key}="${esc(value)}"`)
    .join(" ");
  return `<picture>${source}<img ${attributes} alt="${esc(p.coverAlt)}" fetchpriority="high"></picture>`;
}

function featured(p) {
  const topics = p.tags.map(
    (tag) => `<a rel="tag" href="${tagPath(tag)}">${tag}</a>`,
  );
  const coverHtml = p.cover
    ? `<a class="featured-media" href="${p.path}" tabindex="-1" aria-hidden="true"><img src="${esc(p.cover.attrs.src)}" width="${esc(p.cover.attrs.width)}" height="${esc(p.cover.attrs.height)}" alt="" loading="eager" decoding="async"></a>`
    : "";
  const hasCover = p.cover ? " featured--with-cover" : "";
  return `<article class="featured${hasCover}">
    ${coverHtml}
    <div class="featured-body">
      <time datetime="${p.date}">${p.date.replaceAll("-", ".")}</time>
      <h3><a class="post-cardlink" href="${p.path}">${esc(p.title)}</a></h3>
      <p>${esc(p.description)}</p>
      ${topics.length ? `<footer>${topics.join("")}</footer>` : ""}
    </div>
  </article>`;
}

function timeline(list, home = false) {
  if (!list.length) return '<p class="empty-state">目前沒有公開文章。</p>';
  const lead = home ? featured(list[0]) : "";
  const items = list.slice(home ? 1 : 0).map((p) => {
    const heading = home ? "h3" : "h2";
    return `<a class="post" href="${p.path}">
      <span><time datetime="${p.date}">${p.date.replaceAll("-", "/")}</time></span>
      <div><${heading}>${esc(p.title)}</${heading}><p>${esc(p.description)}</p></div>
    </a>`;
  });
  return items.length ? lead + `<div class="timeline">${items.join("")}</div>` : lead;
}
function neighbor(p, dir, label) {
  return p
    ? `<a rel="${dir}" href="${p.path}"><small>${label}</small>${esc(p.title)}</a>`
    : "";
}
function tags(posts) {
  return [...new Set(posts.flatMap((p) => p.tags))].sort();
}
function items(posts) {
  return posts.map(
    (p) =>
      `<item><title>${esc(p.title)}</title><description>${esc(p.description)}</description><link>${origin}${p.path}</link><guid>${origin}${p.path}/</guid><pubDate>${new Date(p.date).toUTCString()}</pubDate></item>`,
  );
}

// 建置 root 下的 posts 到 root/dist，回傳文章、標籤和頁面數量。
export async function build(root = ".") {
  rmSync(join(root, "dist"), { recursive: true, force: true });
  cpSync(join(here, "public"), join(root, "dist"), { recursive: true });
  const posts = [];
  for (const entry of readdirSync(join(root, "posts"), { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const post = await loadPost(root, entry.name);
    if (post) posts.push(post);
  }
  posts.sort(newestFirst);
  const urls = [];
  const site = { root, urls };
  page(
    site,
    "/",
    title,
    template("home", {
      socials: [...socials, '<a href="/rss.xml">RSS</a>'].join(""),
      timeline: timeline(posts.slice(0, 5), true),
    }),
  );
  page(
    site,
    "/about",
    `關於 | ${siteName}`,
    template("about", { socials: socials.join("、") }),
    `關於 Michael Tsai — 前端工程師，${siteName} 部落格的作者。`,
  );
  page(site, "/404", `404 — 找不到頁面 | ${siteName}`, template("404", {}));
  page(
    site,
    "/blog",
    `文章 | ${siteName}`,
    `<section class="writing"><h1 class="section-label">文章 · ${posts.length} 篇</h1>${timeline(posts)}</section>`,
  );
  const names = tags(posts);
  const links = names.map((t) => {
    const list = posts.filter((p) => p.tags.includes(t));
    page(
      site,
      tagPath(t),
      `#${t} | ${siteName}`,
      `<section class="tag-archive"><nav class="crumbs"><a href="/tags">標籤</a> / #${t}</nav><h1 class="section-label">#${t} · ${list.length} 篇文章</h1>${timeline(list)}</section>`,
    );
    return `<li><a href="${tagPath(t)}"><span class="name">${t}</span><span class="count">${list.length}</span></a></li>`;
  });
  page(
    site,
    "/tags",
    `標籤 | ${siteName}`,
    `<section class="tags-index"><h1 class="section-label">標籤 · ${names.length}</h1><ul class="tag-run">${links.join("")}</ul></section>`,
  );
  for (const [i, p] of posts.entries()) {
    const url = origin + p.path;
    write(root, "blog/" + p.slug + ".md", p.source);
    const words =
      p.body.replace(/<[^>]*>/g, " ").match(/\p{Script=Han}|[a-z0-9]+/giu) ?? [];
    const content = template("post", {
      body: p.body,
      title: esc(p.title),
      date: p.date,
      url,
      encoded: encodeURIComponent(url),
      tweet: esc(encodeURIComponent(p.title)),
      byline: new Date(p.date).toLocaleDateString("zh-TW", {
        dateStyle: "long",
        timeZone: "Asia/Taipei",
      }),
      minutes: Math.ceil(words.length / 350) || 1,
      cover: p.cover
        ? `<figure>${coverPicture(p)}</figure>`
        : "<hr>",
      tags: p.tags.length
        ? `<div class="topics">${p.tags.map((t) => `<a rel="tag" href="${tagPath(t)}">${t}</a>`).join('<span aria-hidden="true">·</span>')}</div>`
        : "",
      updated: p.updated && p.updated !== p.date
        ? ` · <time datetime="${p.updated}">更新於 ${p.updated}</time>`
        : "",
      pager:
        posts.length > 1
          ? `<nav class="neighbors" aria-label="相鄰文章">${neighbor(posts[i + 1], "prev", "上一篇")}${neighbor(posts[i - 1], "next", "下一篇")}</nav>`
          : "",
    });
    page(site, p.path, `${p.title} | ${siteName}`, content, p.description, p);
  }
  write(
    root,
    "sitemap.xml",
    `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join("\n")}</urlset>`,
  );
  write(
    root,
    "llms.txt",
    `# ${title}\n\n> ${description}\n\n## Blog posts\n\n` +
      posts
        .map((p) => `- [${p.title}](${origin}${p.path}.md): ${p.description}`)
        .join("\n"),
  );
  write(
    root,
    "rss.xml",
    `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>${title}</title><link>${origin}</link><description>${description}</description><language>zh-tw</language>${items(posts).join("\n")}</channel></rss>`,
  );
  return { posts: posts.length, tags: names.length, pages: urls.length };
}

if (resolve(process.argv[1] ?? "") === fileURLToPath(import.meta.url)) {
  const built = await build();
  console.log(
    `Built ${built.posts} posts, ${built.tags} tags, ${built.pages} pages.`,
  );
}
