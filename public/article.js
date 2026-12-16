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
