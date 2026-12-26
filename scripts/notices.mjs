import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";

const read = path => readFileSync(path, "utf8").replace(/[ \t]+$/gm, "").trimEnd();
const { packages } = JSON.parse(read("package-lock.json"));
const notices = ["GitHub and the Invertocat are trademarks of GitHub, Inc.\nhttps://brand.github.com/foundations/logo"];

for (const [directory, pkg] of Object.entries(packages)) {
  if (!directory || pkg.dev) continue;

  const name = directory.replace(/^node_modules\//, "");
  // The compiler runtime is published from facebook/react without a separate LICENSE.
  const source = name === "react-compiler-runtime" ? "node_modules/react" : directory;

  if ((pkg.optional || pkg.devOptional) && !existsSync(source)) continue;
  if (!pkg.license) throw new Error("Missing license metadata for " + name);

  const files = readdirSync(source).sort().filter(file => /^(license|copying|notice)(\..*)?$/i.test(file));

  if (!files.length) throw new Error("Missing license for " + name);

  notices.push(name + " " + pkg.version + " (" + pkg.license + ")", ...files.map(file => read(source + "/" + file)));
}

const javascript = notices.join("\n\n");
const go = process.env.GO_NOTICES || execFileSync("go", ["env", "GOROOT"], { encoding: "utf8" }).trim();
notices.push("Go (BSD-3-Clause)", read(go + "/LICENSE"), read(go + "/PATENTS"));

const path = "../THIRD_PARTY_NOTICES.txt";
const content = notices.join("\n\n");

if (process.argv.includes("--update")) {
  writeFileSync(path, content + "\n");
} else {
  if (read(path) !== content) {
    throw new Error("Refresh notices with: cd frontend && node ../scripts/notices.mjs --update");
  }

  const banner = [read("../LICENSE"), javascript].join("\n\n").replaceAll("*/", "* /");

  for (const file of readdirSync("dist/assets")) {
    if (file.endsWith(".js")) {
      appendFileSync("dist/assets/" + file, "\n/*!\n" + banner + "\n*/\n");
    }
  }
}
