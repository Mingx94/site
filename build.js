import {
  readFileSync,
  writeFileSync,
  mkdirSync,
  readdirSync,
  cpSync,
  rmSync,
} from "node:fs";
import { dirname, join } from "node:path";
import MarkdownIt from "markdown-it";

const origin = "https://vartifact.cc";
const title = "Vartifact | 部落格";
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
const read = (file) => readFileSync(file, "utf8");
function write(file, data) {
  const path = join("dist", file);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, data);
}
function template(name, values) {
  return read(`templates/${name}.html`).replace(/\{\{(\w+)\}\}/g, (_, key) => {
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
function loadPost(slug) {
  if (!validName(slug)) throw Error(`Invalid slug: ${slug}`);
  const dir = `posts/${slug}`;
  const source = read(dir + "/index.md").replaceAll("\r\n", "\n");
  const match = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(source);
  if (!match) throw Error(`Missing JSON front matter in ${dir}`);
  const {
    title,
    date,
    updated,
    description = "",
    tags = [],
    cover,
    coverAlt = "",
    draft = false,
  } = JSON.parse(match[1]);
  if (typeof draft !== "boolean") throw Error(`Invalid draft in ${dir}`);
  if (draft) return null;
  if (
    typeof title !== "string" ||
    !title.trim() ||
    !validDate(date) ||
    (updated !== undefined && !validDate(updated)) ||
    !Array.isArray(tags) ||
    !tags.every(validName) ||
    typeof description !== "string" ||
    typeof coverAlt !== "string"
  )
    throw Error(`Invalid metadata in ${dir}`);
  const path = "/blog/" + encodeURIComponent(slug);
  const images = readdirSync(dir, { withFileTypes: true })
    .filter((f) => f.isFile() && imageFile.test(f.name))
    .map((f) => f.name);
  const localImage = (name) => {
    const file = decodeURIComponent(name.replace(/^\.\//, ""));
    if (!images.includes(file)) throw Error(`Missing image: ${dir}/${file}`);
    return path + "/" + encodeURIComponent(file);
  };
  const tokens = md.parse(match[2], {});
  for (const block of tokens)
    for (const token of block.children ?? []) {
      if (token.type === "image")
        token.attrSet("src", localImage(token.attrGet("src")));
    }
  const body = md.renderer.render(tokens, md.options, {});
  return {
    slug,
    dir,
    path,
    title,
    date,
    updated,
    description,
    tags: [...new Set(tags)],
    cover: cover ? localImage(cover) : null,
    coverAlt,
    images,
    body,
    source,
  };
}
const posts = readdirSync("posts", { withFileTypes: true })
  .filter((f) => f.isDirectory())
  .map((f) => loadPost(f.name))
  .filter(Boolean)
  .sort((a, b) => b.date.localeCompare(a.date) || a.slug.localeCompare(b.slug));
rmSync("dist", { recursive: true, force: true });
cpSync("public", "dist", { recursive: true });
const urls = [];
function page(path, name, content, desc = description, post) {
  const canonical = origin + path;
  const image = origin + (post?.cover || "/og.jpg");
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
 <link rel="stylesheet" href="/article.css">
 <script type="application/ld+json">${JSON.stringify(data).replaceAll("<", "\\u003c")}</script>`;
  }
  const html = template("base", {
    title: esc(name),
    description: esc(desc),
    canonical,
    image,
    type: post ? "article" : "website",
    extra,
    content,
    navhome: path === "/" ? active : "",
    navblog: path.startsWith("/blog") ? active : "",
    navabout: path === "/about" ? active : "",
  });
  write(path === "/" ? "index.html" : decodeURIComponent(path) + ".html", html);
  if (!missing)
    urls.push(
      `<url><loc>${canonical}</loc>${post ? `<lastmod>${post.updated || post.date}</lastmod>` : ""}</url>`,
    );
}
const tagPath = (t) => "/tags/" + encodeURIComponent(t);
const stamp = (p) =>
  new Date(p.date).toLocaleDateString("zh-TW", {
    year: "numeric",
    month: "long",
    timeZone: "Asia/Taipei",
  });
function timeline(list, home = false) {
  if (!list.length) return '<p class="empty-state">目前沒有公開文章。</p>';
  const items = list.map((p, i) => {
    const rail = `<div class="post-rail"><time class="post-date" datetime="${p.date}">${p.date.replaceAll("-", "/")}</time><span class="post-dot" aria-hidden="true"></span></div>`;
    if (home && i === 0)
      return `<div class="post featured" style="--i:0">${rail}
 <div class="post-body"><div class="post-stamp">最新文章 · ${stamp(p)}</div>
 <h3 class="post-title"><a class="post-cardlink" href="${p.path}">${esc(p.title)}</a></h3>
 <p class="post-excerpt">${esc(p.description)}</p>
 <div class="post-meta">${p.tags.map((t) => `<a class="tag" href="${tagPath(t)}">${t}</a>`).join('<span class="dot">·</span>')}</div></div></div>`;
    const h = home ? "h3" : "h2";
    return `<a class="post" href="${p.path}" style="--i:${i}">${rail}<div class="post-body"><${h} class="post-title">${esc(p.title)}</${h}><p class="post-preview">${esc(p.description)}</p></div></a>`;
  });
  if (home)
    items.push(
      `<div class="archive-link" style="--i:${list.length}"><a href="/blog">查看全部 ${posts.length} 篇文章 →</a></div>`,
    );
  return `<div class="timeline">${items.join("")}</div>`;
}
page(
  "/",
  title,
  template("home", {
    socials: [...socials, '<a href="/rss.xml">RSS</a>'].join(
      '<span class="sep">·</span>',
    ),
    timeline: timeline(posts.slice(0, 5), true),
  }),
);
page(
  "/about",
  "關於 | Vartifact",
  template("about", { socials: socials.join("、") }),
  "關於 Michael Tsai — 前端工程師，Vartifact 部落格的作者。",
);
page("/404", "404 — 找不到頁面 | Vartifact", template("404", {}));
page(
  "/blog",
  "文章 | Vartifact",
  `<section class="writing"><h1 class="section-label">文章 · ${posts.length} 篇</h1>${timeline(posts)}</section>`,
);
const tags = [...new Set(posts.flatMap((p) => p.tags))].sort();
const links = tags.map((t) => {
  const list = posts.filter((p) => p.tags.includes(t));
  page(
    tagPath(t),
    `#${t} | Vartifact`,
    `<section class="tag-archive"><nav class="crumbs"><a href="/tags">標籤</a> / #${t}</nav><h1 class="section-label">#${t} · ${list.length} 篇文章</h1>${timeline(list)}</section>`,
  );
  return `<li><a href="${tagPath(t)}"><span class="name">${t}</span><span class="count">${list.length}</span></a></li>`;
});
page(
  "/tags",
  "標籤 | Vartifact",
  `<section class="tags-index"><h1 class="section-label">標籤 · ${tags.length}</h1><ul class="tag-run">${links.join("")}</ul></section>`,
);
function neighbor(p, dir, label) {
  return p
    ? `<a class="pager-link ${dir}" href="${p.path}"><span class="pager-eyebrow">${label}</span><span class="pager-title">${esc(p.title)}</span></a>`
    : "";
}
for (const [i, p] of posts.entries()) {
  const url = origin + p.path;
  const folder = "dist/blog/" + p.slug;
  mkdirSync(folder, { recursive: true });
  for (const image of p.images) cpSync(join(p.dir, image), join(folder, image));
  write("blog/" + p.slug + ".md", p.source);
  const words =
    p.body.replace(/<[^>]*>/g, " ").match(/\p{Script=Han}|[a-z0-9]+/giu) ?? [];
  const content = template("post", {
    body: p.body,
    title: esc(p.title),
    date: p.date,
    stamp: stamp(p),
    url,
    encoded: encodeURIComponent(url),
    tweet: esc(encodeURIComponent(p.title)),
    byline: new Date(p.date).toLocaleDateString("zh-TW", {
      dateStyle: "long",
      timeZone: "Asia/Taipei",
    }),
    minutes: Math.ceil(words.length / 350) || 1,
    cover: p.cover
      ? `<div class="post-cover"><img src="${p.cover}" alt="${esc(p.coverAlt)}" fetchpriority="high"></div>`
      : '<hr class="rule">',
    tags: p.tags.length
      ? `<div class="post-tags">${p.tags.map((t) => `<a class="tag-link" href="${tagPath(t)}">${t}</a>`).join('<span class="sep">·</span>')}</div>`
      : "",
    updated: p.updated
      ? `<div class="post-updated">更新於 ${p.updated}</div>`
      : "",
    pager:
      posts.length > 1
        ? `<nav class="post-pager">${neighbor(posts[i + 1], "prev", "上一篇")}${neighbor(posts[i - 1], "next", "下一篇")}</nav>`
        : "",
  });
  page(p.path, p.title + " | Vartifact", content, p.description, p);
}
write(
  "sitemap.xml",
  `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join("\n")}</urlset>`,
);
write(
  "llms.txt",
  `# ${title}\n\n> ${description}\n\n## Blog posts\n\n` +
    posts
      .map((p) => `- [${p.title}](${origin}${p.path}.md): ${p.description}`)
      .join("\n"),
);
const items = posts.map(
  (p) =>
    `<item><title>${esc(p.title)}</title><description>${esc(p.description)}</description><link>${origin}${p.path}</link><guid>${origin}${p.path}/</guid><pubDate>${new Date(p.date).toUTCString()}</pubDate></item>`,
);
write(
  "rss.xml",
  `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>${title}</title><link>${origin}</link><description>${description}</description><language>zh-tw</language>${items.join("\n")}</channel></rss>`,
);
console.log(
  `Built ${posts.length} posts, ${tags.length} tags, ${urls.length} pages.`,
);
