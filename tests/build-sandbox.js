import * as fs from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import sharp from "sharp";

// libvips 快取會讓 Windows 鎖住剛寫入的圖片，暫存目錄就刪不掉。
sharp.cache(false);

// 在同一個程序內建置，Oracles 直接對 build.js 套用變異。
// 每次建置時才載入，載入失敗也會成為該次建置的錯誤，而不是測試檔無法執行。
// root 指向各案例的暫存目錄，避免建置覆蓋專案的 dist。
// 指定 locale 時，建置期間未指定語言的字串比較改用它，模擬預設語言不同的機器。
export async function buildSite(root, locale) {
  const { build } = await import("../build.js");
  if (!locale) return build(root);
  const { localeCompare } = String.prototype;
  const { Collator } = Intl;
  String.prototype.localeCompare = function (that, locales, options) {
    return localeCompare.call(this, that, locales ?? locale, options);
  };
  Intl.Collator = function (locales, options) {
    return new Collator(locales ?? locale, options);
  };
  try {
    return await build(root);
  } finally {
    String.prototype.localeCompare = localeCompare;
    Intl.Collator = Collator;
  }
}

export async function inBuildSandbox(callback) {
  const root = fs.mkdtempSync(join(tmpdir(), "midtone-oracle-"));
  const local = {};
  for (const key of [
    "readFileSync",
    "writeFileSync",
    "mkdirSync",
    "readdirSync",
    "existsSync",
    "rmSync",
  ]) {
    local[key] = (path, ...args) => fs[key](join(root, path), ...args);
  }
  try {
    return await callback(local, root);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}
