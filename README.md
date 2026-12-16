# Vartifact

[vartifact.cc](https://vartifact.cc) 是 Michael Tsai 的個人部落格。Node.js 讀取 Git 內的 Markdown 和 HTML 模板，用 markdown-it 產生靜態網頁。Cloudflare Workers Static Assets 提供 `dist/` 中的檔案。

## 本機預覽

建議使用 Node.js 22.23.4。其他支援版本見 [package.json](package.json) 的 `engines.node`。

```sh
npm ci
npm run dev
```

開啟 `cf dev` 顯示的本機網址。修改文章或模板後，在另一個終端機執行 `npm run build`，然後重新整理網頁。新增文章或圖片時，重新啟動 `npm run dev` 以更新本機伺服器的檔案清單。

## 寫文章

新增 `posts/hello-world/index.md`。目錄名稱決定網址 `/blog/hello-world`。文章目錄名稱和標籤支援中英文、數字、底線和連字號。兩行 `---` 之間使用 YAML。

```md
---
title: 第一篇文章
date: 2026-12-16
tags: [日常, web]
draft: true
coverAlt: 封面說明
---

## 開始

在這裡寫內文。
```

- 必填欄位為 title 和 date。日期格式為 YYYY-MM-DD。更新日期使用 updated。
- 省略 `description` 時，建置會取第一段文字的前 120 個字元。標題和說明含冒號與空格時請加引號。
- 將封面放在文章目錄，命名為 `cover.webp` 或 `cover.jpg`，也可以使用 `cover: photo.png` 指定其他檔案。使用 `coverAlt` 說明封面。內文使用 `![說明](./photo.webp)`。
- 建置會保留引用的原圖，並依原圖寬度產生 480、720、960、1200、1600 px 的 WebP 縮圖。寬度超過 480 px 的靜態封面也會產生 AVIF 版本，由瀏覽器依支援程度與螢幕尺寸選擇。小圖不放大，動畫保留原檔。請先確認圖片適合公開。
- 段落標題自動產生錨點。同名標題依序加上 `-2`、`-3`。
- 移除 `draft` 或設為 `false`，建置時就會納入這篇文章。日期只用來排序。公開 GitHub repo 的草稿仍然公開。
- 建置產生首頁、文章、標籤、關於、404、RSS、sitemap、robots.txt、llms.txt，以及 /blog/hello-world.md 原始檔。Markdown 不執行 HTML。程式碼區塊由 Shiki 在建置時上色。請在開頭的三個反引號後標示語言（例如 ts、bash、json 或 astro），未標示或不支援的語言會顯示為純文字。

## 建置與檢查

- `npm test` 在暫存目錄測試文章建置流程。
- `npm run build` 產生靜態網站，輸出至 `dist/`。建置時用 esbuild 壓縮並內嵌 CSS 和 JavaScript，只有文章頁會加入文章專用的樣式與互動。
- `npm run check` 建置網站並執行 `cf deploy --dry-run`，不會上傳檔案。

## Cloudflare

在 Cloudflare 的 `site` 專案連接 GitHub 儲存庫，選擇正式分支，並設定自動部署。

| 設定 | 值 |
| --- | --- |
| 建置指令 | `npm run build` |
| 部署指令 | `npx cf deploy` |
| 設定檔 | [cloudflare.config.ts](cloudflare.config.ts) |

專案使用本機安裝的 `cf`，由 Wrangler 負責打包。[wrangler.config.ts](wrangler.config.ts) 指定靜態檔案目錄為 `dist/`。

手動部署時，先用 `npx cf auth login` 登入 Cloudflare，再執行 `npm run deploy`，即可建置網站並更新 [vartifact.cc](https://vartifact.cc)。

## 設計與授權

設計沿用 [Astro Sienna](https://github.com/anjay-goel/astro-sienna)，授權見 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
