import { readFileSync, readdirSync, writeFileSync } from "node:fs";

const read = path => readFileSync(path, "utf8");
const { packages } = JSON.parse(read("package-lock.json"));
const notices = ["GitHub and the Invertocat are trademarks of GitHub, Inc.\nhttps://brand.github.com/foundations/logo"];

for (const [directory, pkg] of Object.entries(packages)) {
  if (!directory || pkg.dev) continue;

  const name = directory.replace(/^node_modules\//, "");
  // The compiler runtime is published from facebook/react without a separate LICENSE.
  const source = name === "react-compiler-runtime" ? "node_modules/react" : directory;
  const files = readdirSync(source).filter(file => /^(license|copying|notice)(\..*)?$/i.test(file));

  if (!files.length) throw new Error("Missing license for " + name);

  notices.push(name + " " + pkg.version + " (" + pkg.license + ")", ...files.map(file => read(source + "/" + file)));
}

writeFileSync("dist/THIRD_PARTY_NOTICES.txt", notices.join("\n\n") + "\n");
