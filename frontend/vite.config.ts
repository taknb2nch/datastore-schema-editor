import { readFileSync } from "node:fs";
import { defineConfig } from "vite";

const version = process.env.VERSION || "dev";

if (!/^(dev|v[0-9]+\.[0-9]+\.[0-9]+)$/.test(version)) {
  throw new Error("VERSION must be dev or vX.Y.Z");
}

const license = readFileSync("../LICENSE", "utf8");
const [notices] = readFileSync("../THIRD_PARTY_NOTICES.txt", "utf8").split(/^Go \(BSD-3-Clause\)/m);
const banner = [license, notices].join("\n").replaceAll("*/", "* /");

export default defineConfig({
  plugins: [{
    name: "license-notices",
    apply: "build",
    augmentChunkHash: () => banner,

    generateBundle(_, bundle) {
      for (const file of Object.values(bundle)) {
        if (file.type === "chunk") {
          file.code += "\n/*!\n" + banner + "*/\n";
        }
      }
    },
  }],
  define: { "import.meta.env.APP_VERSION": JSON.stringify(version) },
});
