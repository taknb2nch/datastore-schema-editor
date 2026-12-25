import { execFileSync } from "node:child_process";
import { defineConfig } from "vite";

function version() {
  try {
    const revision = execFileSync("git", ["describe", "--tags", "--always", "--dirty"], {
      encoding: "utf8", stdio: ["ignore", "pipe", "ignore"],
    }).trim();

    return /^[0-9a-f]+(-dirty)?$/.test(revision) ? "dev-" + revision : revision;
  } catch {
    return "dev";
  }
}

export default defineConfig({
  define: { "import.meta.env.APP_VERSION": JSON.stringify(version()) },
});
