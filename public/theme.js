(() => {
  let saved;
  try {
    saved = localStorage.getItem("theme");
  } catch {}
  const system = matchMedia("(prefers-color-scheme: dark)");
  let preference = saved === "light" || saved === "dark" ? saved : null;
  const apply = () => {
    const theme = preference ?? (system.matches ? "dark" : "light");
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="color-scheme"]').content = theme;
    document.querySelector('meta[name="theme-color"]').content =
      theme === "dark" ? "#131110" : "#f6f1e5";
    const button = document.querySelector("[data-theme-toggle]");
    button?.setAttribute(
      "aria-label",
      theme === "dark" ? "切換為淺色主題" : "切換為深色主題",
    );
  };
  apply();
  system.addEventListener("change", () => {
    if (!preference) apply();
  });
  addEventListener("storage", (event) => {
    if (event.key !== "theme" && event.key !== null) return;
    preference =
      event.newValue === "light" || event.newValue === "dark"
        ? event.newValue
        : null;
    apply();
  });
  addEventListener(
    "DOMContentLoaded",
    () => {
      apply();
      document
        .querySelector("[data-theme-toggle]")
        ?.addEventListener("click", () => {
          preference =
            document.documentElement.dataset.theme === "dark"
              ? "light"
              : "dark";
          try {
            localStorage.setItem("theme", preference);
          } catch {}
          apply();
        });
      requestAnimationFrame(() =>
        document.documentElement.classList.add("theme-ready"),
      );
    },
    { once: true },
  );
})();
