async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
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

const root = document.documentElement;
const scrollButton = document.querySelector("#to-top-btn");
const hero = document.querySelector("#blog-hero");
if (scrollButton && hero) {
  scrollButton.hidden = false;
  new IntersectionObserver((entries) => {
    scrollButton.dataset.show = String(
      !entries[0].isIntersecting && scrollY > 0,
    );
  }).observe(hero);
  scrollButton.addEventListener("click", () =>
    window.scrollTo({
      top: 0,
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    }),
  );
}
const progress = document.querySelector("#reading-progress");
if (progress) {
  let queued = false;
  const update = () => {
    const max = root.scrollHeight - root.clientHeight;
    progress.style.width =
      (max > 0 ? Math.max(0, Math.min(100, (root.scrollTop / max) * 100)) : 0) +
      "%";
    queued = false;
  };
  const schedule = () => {
    if (!queued) {
      queued = true;
      requestAnimationFrame(update);
    }
  };
  update();
  addEventListener("scroll", schedule, { passive: true });
  addEventListener("resize", schedule, { passive: true });
  new ResizeObserver(schedule).observe(document.body);
}
const headings = document.querySelectorAll(
  "#article-content :is(h1,h2,h3,h4,h5,h6)",
);
const reserved = new Set(
  Array.from(document.querySelectorAll("[id]")).map((el) => el.id),
);
for (const heading of headings) {
  const title = heading.textContent ?? "段落";
  if (!heading.id) heading.id = headingId(title, reserved);
  const link = document.createElement("a");
  link.className = "heading-anchor";
  link.href = "#" + encodeURIComponent(heading.id);
  link.setAttribute("aria-label", "複製段落連結：" + title);
  link.textContent = "#";
  link.addEventListener("click", async () => {
    const url = new URL(location.href);
    url.hash = heading.id;
    if (await copyText(url.href)) {
      link.textContent = "✓";
      setTimeout(() => {
        link.textContent = "#";
      }, 1500);
    }
  });
  heading.insertBefore(link, heading.firstChild);
}
if (location.hash) {
  try {
    document
      .getElementById(decodeURIComponent(location.hash.slice(1)))
      ?.scrollIntoView();
  } catch {}
}
for (const block of document.querySelectorAll(
  "#article-content pre, #article-content .table-wrapper",
)) {
  if (block.scrollWidth > block.clientWidth) block.tabIndex = 0;
}

document.querySelectorAll("[data-share-copy]").forEach((button) => {
  const label = button.querySelector(".share-copy-label");
  let timer;
  button.addEventListener("click", async () => {
    clearTimeout(timer);
    const copied = await copyText(button.dataset.url ?? location.href);
    button.dataset.copied = String(copied);
    const message = copied ? "已複製" : "無法複製，請複製網址列";
    button.setAttribute("aria-label", message);
    if (label) label.textContent = message;
    timer = setTimeout(() => {
      delete button.dataset.copied;
      button.setAttribute("aria-label", "複製連結");
      if (label) label.textContent = "連結";
    }, 2000);
  });
});
for (const pre of document.querySelectorAll("#article-content pre")) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "copy-code";
  button.textContent = "複製程式碼";
  button.addEventListener("click", async () => {
    button.textContent = (await copyText(pre.textContent))
      ? "已複製"
      : "複製失敗";
    setTimeout(() => (button.textContent = "複製程式碼"), 1800);
  });
  pre.before(button);
}
