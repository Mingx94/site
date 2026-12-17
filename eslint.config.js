import oracles from "@tanstack/eslint-plugin-oracles";
import parser from "@typescript-eslint/parser";

export default [
  oracles.configs.recommended,
  oracles.configs.production,
  {
    files: ["tests/**/*oracle*.test.js"],
    languageOptions: { parser },
  },
  {
    files: ["build.js"],
    plugins: { oracle: oracles },
    rules: { "oracle/probe-form": "error" },
  },
];
