async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
const back = document.getElementById("to-top-btn");
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const trackTitle = new IntersectionObserver(([entry]) => {
  back.toggleAttribute("data-show", entry.boundingClientRect.bottom < 0);
});
trackTitle.observe(document.getElementById("blog-hero"));
back.hidden = false;
back.onclick = () =>
  window.scrollTo({ top: 0, behavior: reduced.matches ? "instant" : "smooth" });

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

function enableCopy(button, readText, success, failure, duration) {
  const label = button.querySelector("span");
  const original = label.textContent;
  const accessibleName = button.getAttribute("aria-label");
  let reset;
  button.onclick = async () => {
    const ok = await copyText(readText());
    clearTimeout(reset);
    label.textContent = ok ? success : failure;
    button.dataset.copied = String(ok);
    if (accessibleName) button.setAttribute("aria-label", label.textContent);
    reset = setTimeout(() => {
      label.textContent = original;
      delete button.dataset.copied;
      if (accessibleName) button.setAttribute("aria-label", accessibleName);
    }, duration);
  };
}

const share = document.querySelector("[data-share-copy]");
enableCopy(
  share,
  () => share.dataset.shareCopy,
  "已複製",
  "無法複製，請複製網址列",
  2000,
);

for (const block of document.querySelectorAll("#article-content .code-block")) {
  const code = block.querySelector("pre code");
  const button = document.createElement("button");
  button.type = "button";
  button.className = "copy-code";
  button.innerHTML = `<svg aria-hidden="true" width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.3">
    <rect x="5" y="5" width="9" height="9" rx="1.5"/>
    <path d="M3 11H2V2h9v1"/>
  </svg><span aria-live="polite">複製</span>`;
  enableCopy(button, () => code.textContent, "✓ 已複製", "複製失敗", 1800);
  block.querySelector(".code-toolbar").append(button);
}
