import { defineConfig } from "astro/config";

export default defineConfig({
  site: "https://suryanox.github.io",
  base: "/craft",
  devToolbar: { enabled: false },
  markdown: {
    shikiConfig: {
      themes: { light: "github-light", dark: "github-dark" },
    },
  },
});
