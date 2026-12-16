# Vartifact

[vartifact.cc](https://vartifact.cc) 是 Michael Tsai 的個人部落格。Node.js 讀取 Git 內的 Markdown 和 HTML 模板，用 markdown-it 產生靜態網頁。Cloudflare Workers Static Assets 提供 dist/ 的檔案。

## 本機預覽

使用 Node.js 22.19 以上版本。

```sh
npm ci
npm run dev
```

開啟 Wrangler 顯示的本機網址。修改文章或模板後，在另一個終端機執行 `npm run build`，然後重新整理網頁。新增文章或圖片時，重新啟動 `npm run dev` 以更新 Wrangler 的檔案清單。建置不讀取 EmDash、D1 或 R2，也不需要 .env。

## 寫文章

新增 `posts/hello-world/index.md`。目錄名稱決定網址 `/blog/hello-world`。文章目錄名稱和標籤支援中英文、數字、底線和連字號。兩行 `---` 之間使用 YAML，也接受原有 JSON 格式。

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
- 建置會保留引用的原圖，並依原圖寬度產生 480、720、960、1600 px 的 WebP 縮圖。小圖不放大，動畫保留原檔。請先確認圖片適合公開。
- 段落標題自動產生錨點。同名標題依序加上 `-2`、`-3`。
- 刪除 draft 或設成 false 即會發布。日期只用來排序。公開 GitHub repo 的草稿仍然公開。
- 建置產生首頁、文章、標籤、關於、404、RSS、sitemap、robots.txt、llms.txt，以及 /blog/hello-world.md 原始檔。Markdown 不執行 HTML。程式碼以純文字顯示。

## Cloudflare

`npm test` 用暫存目錄檢查建置。使用 `npm run check` 建置並執行 Wrangler dry run。

正式切換前，先備份舊 CMS 的內容和媒體，確認未公開草稿。保留舊服務和資料直到驗收完成。這版只包含從正式站匯入的公開文章與 1600px WebP 封面。

在原有的 **blog-static** 專案連接 GitHub repo，確認正式分支和自動建置設定。建置指令使用 `npm run build`，部署指令使用 `npx wrangler deploy`。設定檔為根目錄的 wrangler.jsonc。請勿套用到舊的 blog CMS 專案。正式切換後停用舊 CMS 的發布觸發器。

已登入 Wrangler 時，`npm run deploy` 會直接更新 vartifact.cc。這版沒有後台、遠端預覽或依 Accept 切換內容的路由。請直接連結 .md 網址。

設計沿用 [Astro Sienna](https://github.com/anjay-goel/astro-sienna)，授權見 THIRD_PARTY_NOTICES.md。
