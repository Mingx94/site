import { defineConfig } from "cf/config";

export default defineConfig({
  worker: {
    name: "site",
    compatibilityDate: "2026-12-08",
    assets: {
      notFoundHandling: "404-page",
    },
    domains: ["vartifact.cc"],
  },
});
