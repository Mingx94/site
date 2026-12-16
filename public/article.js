async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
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
for (const link of document.querySelectorAll(".heading-anchor")) {
  link.addEventListener("click", async () => {
    if (await copyText(link.href)) {
      link.textContent = "✓";
      setTimeout(() => (link.textContent = "#"), 1500);
    }
  });
}
const overflow = new ResizeObserver((entries) => {
  for (const { target } of entries) {
    if (target.scrollWidth > target.clientWidth) target.tabIndex = 0;
    else target.removeAttribute("tabindex");
  }
});
for (const block of document.querySelectorAll(
  "#article-content pre, #article-content .table-wrapper",
))
  overflow.observe(block);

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
for (const block of document.querySelectorAll("#article-content .code-block")) {
  const code = block.querySelector("pre code");
  const button = document.createElement("button");
  button.type = "button";
  button.className = "copy-code";
  button.innerHTML = `<svg aria-hidden="true" width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3">
    <rect x="5" y="5" width="9" height="9" rx="1.5"/>
    <path d="M3 11H2V2h9v1"/>
  </svg><span aria-live="polite">複製</span>`;
  const label = button.querySelector("span");
  let timer;
  button.addEventListener("click", async () => {
    const copied = await copyText(code.textContent);
    clearTimeout(timer);
    button.dataset.copied = String(copied);
    label.textContent = copied ? "✓ 已複製" : "複製失敗";
    timer = setTimeout(() => {
      delete button.dataset.copied;
      label.textContent = "複製";
    }, 1800);
  });
  block.querySelector(".code-toolbar").append(button);
}
