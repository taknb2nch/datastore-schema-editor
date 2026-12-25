import { defineConfig } from "vite";

const version = process.env.VERSION || "dev";

if (!/^(dev|v[0-9]+\.[0-9]+\.[0-9]+)$/.test(version)) {
  throw new Error("VERSION must be dev or vX.Y.Z");
}

export default defineConfig({
  define: { "import.meta.env.APP_VERSION": JSON.stringify(version) },
});
