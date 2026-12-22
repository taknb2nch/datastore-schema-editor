import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { parse } from "yaml";

const browser = await chromium.launch({ channel: "chromium" });
const server = spawn("./bin/schema-editor", { stdio: ["ignore", "pipe", "inherit"] });

try {
  const page = await browser.newPage();
  page.setDefaultTimeout(5000);
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.once("exit", code => reject(new Error("サーバー終了 " + code)));
    server.stdout.once("data", resolve);
  });

  await page.goto("http://127.0.0.1:8080");
  const card = page.getByText("カード A", { exact: true });
  await card.waitFor();
  assert.equal(server.exitCode, null);

  const requests = [];
  page.on("request", request => requests.push(request.url()));
  const input = page.locator("input[type=file]");
  const button = page.getByRole("button", { name: "保存（ダウンロード）" });

  const create = page.getByRole("button", { name: "新規作成" });
  const detail = page.getByRole("checkbox");

  async function open(buffer) {
    const before = await page.locator("section").getAttribute("data-reads");

    await input.setInputFiles({ name: "test.yaml", mimeType: "application/yaml", buffer });
    await page.waitForFunction(count => document.querySelector("section").dataset.reads !== count, before);
  }

  async function download() {
    const event = page.waitForEvent("download");
    await button.click();

    return readFile(await (await event).path());
  }

  const initial = await download();

  assert.deepEqual(parse(initial.toString()), {
    imports: [], kinds: {},
    settings: {
      model: { fileName: "model.gen.go" },
      store: { fileName: "store.gen.go", type: "concrete" },
      query: { fileName: "query.gen.go" },
    },
  });

  await open(Buffer.from("kinds: {other: {pName: Other}}"));
  await detail.waitFor();
  await open(initial);
  assert.deepEqual(await download(), initial);

  const fixture = Buffer.from("kinds: {example: {pName: Example}}\nextra: [null, '']\n");
  await open(fixture);
  await detail.waitFor();

  const saved = await download();

  assert.deepEqual(parse(saved.toString()), parse(fixture.toString()));
  await open(saved);
  assert.deepEqual(await download(), saved);
  await detail.check();
  page.once("dialog", dialog => dialog.dismiss());
  await create.click();
  assert.ok(await detail.isChecked());

  page.once("dialog", dialog => dialog.dismiss());
  await open(initial);
  assert.ok(await detail.isChecked());

  await open(Buffer.from("["));
  await page.getByRole("alert").waitFor();
  await open(Buffer.from([0xff]));
  await page.getByRole("alert").filter({ hasText: /utf-8/i }).waitFor();
  assert.ok(await detail.isChecked());

  const edited = await download();

  assert.deepEqual(parse(edited.toString()), {
    ...parse(fixture.toString()), editor: { cards: { example: { detailed: true } } },
  });

  await detail.uncheck();
  page.once("dialog", dialog => dialog.accept());
  await create.click();
  assert.deepEqual(await download(), initial);
  await open(edited);
  assert.ok(await detail.isChecked());
  assert.deepEqual(await download(), edited);

  await open(Buffer.from("kinds: {}\nextra: 0.123456789123456789"));
  await page.getByRole("alert").filter({ hasText: /保存できない/ }).waitFor();
  assert.deepEqual(await download(), edited);

  const positioned = Buffer.from("kinds: {example: {pName: Example}}\neditor: {cards: {example: {x: 0, y: -2}}, viewport: {x: 1, y: 0, zoom: 1.5}}");
  await open(positioned);
  await page.getByText(/配置済み 1 件.*倍率 1.5/).waitFor();
  assert.deepEqual(parse((await download()).toString()), parse(positioned.toString()));

  await page.evaluate(() => {
    URL.createObjectURL = () => { throw new Error("保存テスト"); };
  });

  let downloads = 0;
  page.on("download", () => downloads++);
  await button.click();
  await page.getByRole("alert").filter({ hasText: /保存失敗/ }).waitFor();
  assert.equal(downloads, 0);
  assert.deepEqual(requests, []);

  const { x, y, width } = await card.boundingBox();

  async function drag(left, top, dx, dy) {
    await page.mouse.move(left, top);
    await page.mouse.down();
    await page.mouse.move(left + dx, top + dy, { steps: 12 });
    await page.mouse.up();
  }

  await drag(x + 20, y + 20, 80, 0);
  assert.ok((await card.boundingBox()).x > x + 50);
  await drag(110, y, 0, 70);
  assert.ok((await card.boundingBox()).y > y + 40);
  await page.mouse.wheel(0, -200);
  await page.waitForFunction(w => document.querySelector(".react-flow__node").getBoundingClientRect().width > w, width);
  console.log("Chrome", browser.version(), "ファイル操作・ドラッグ・パン・ズーム OK");
} finally {
  server.kill();
  await browser.close();
}
