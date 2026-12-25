import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import { createInterface } from "node:readline";
import { chromium } from "playwright-core";
import { parse } from "yaml";

const browser = await chromium.launch({ channel: "chromium" });
const external = process.env.EDITOR_URL?.replace(/\/+$/, "");
const server = external ? null : spawn(fileURLToPath(new URL("../../bin/datastore-schema-editor", import.meta.url)), {
  env: { HTTP_ADDR: "127.0.0.1:0" },
  stdio: ["ignore", "pipe", "inherit"],
});

try {
  const page = await browser.newPage();
  page.setDefaultTimeout(5000);

  const url = external || await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.once("exit", code => reject(new Error("サーバー終了 " + code)));
    const lines = createInterface({ input: server.stdout });

    lines.on("line", line => {
      if (/^http:\/\/\S+$/.test(line)) resolve(line);
    });
  });

  await page.goto(url);

  for (const path of ["/LICENSE.txt", "/THIRD_PARTY_NOTICES.txt", "/licenses/react-flow.txt"]) {
    const response = await page.request.get(url + path);
    assert.equal(response.status(), 200);
    const content = await response.text();
    assert.match(content, /Copyright/i);

    if (path.includes("NOTICES")) {
      for (const name of ["Go (BSD-3-Clause)", "@xyflow/react ", "react ", "yaml "]) {
        assert.ok(content.includes("\n" + name), name);
      }
    }
  }

  assert.equal((await page.request.get(url + "/docs/sample/kinds.yaml")).status(), 404);
  await page.locator("section").waitFor();

  assert.deepEqual(await page.locator("section button:disabled").evaluateAll(items =>
    items.map(item => item.getAttribute("aria-label"))), ["Fit View", "Compact", "Detailed"]);

  const card = page.locator(".react-flow__node").first();
  await page.locator(".react-flow").waitFor();
  assert.equal(await page.locator(".react-flow__attribution").count(), 0);
  if (server) assert.equal(server.exitCode, null);

  for (const colorScheme of ["light", "dark"]) {
    await page.emulateMedia({ colorScheme });

    const link = page.locator("aside a");
    await link.focus();
    assert.equal(await link.evaluate(el => getComputedStyle(el).outlineStyle), "solid");
    assert.equal(await link.evaluate(el => getComputedStyle(el).color), "rgb(0, 0, 0)");
    assert.equal(await page.locator("aside").evaluate(el => getComputedStyle(el).backgroundColor), "rgb(255, 255, 255)");

    const foregrounds = await page.locator(".files button, aside footer").evaluateAll(
      elements => elements.map(element => getComputedStyle(element).color),
    );

    assert.deepEqual(foregrounds, [...Array(3).fill("rgb(33, 57, 81)"), "rgb(83, 104, 129)"], colorScheme);

    const backgrounds = await page.locator("main, .react-flow, .react-flow__background").evaluateAll(
      layers => layers.map(layer => getComputedStyle(layer).backgroundColor),
    );

    assert.deepEqual(backgrounds, ["rgb(244, 245, 247)", "rgba(0, 0, 0, 0)", "rgba(0, 0, 0, 0)"], colorScheme);
  }

  const requests = [];
  page.on("request", request => requests.push(request.url()));
  const input = page.locator("input[type=file]");
  const button = page.getByRole("button", { name: "Save" });

  const create = page.getByRole("button", { name: "New" });
  const detail = card.locator("button");

  async function camera() {
    return page.locator(".react-flow__viewport").evaluate(el => {
      const matrix = new DOMMatrix(el.style.transform);

      return { x: matrix.e, y: matrix.f, zoom: matrix.a };
    });
  }

  async function open(buffer) {
    const before = await page.locator("section").getAttribute("data-reads");

    await input.setInputFiles({ name: "test.yaml", mimeType: "application/yaml", buffer });
    await page.waitForFunction(count => document.querySelector("section").dataset.reads !== count, before);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  }

  async function download() {
    const event = page.waitForEvent("download");
    await button.click();

    return readFile(await (await event).path());
  }

  const tools = page.locator("section button");
  const names = ["New", "Open", "Save", "Add Kind", "Zoom out", "Zoom in", "100%", "Fit View", "Compact", "Detailed"];

  for (const name of names) {
    const control = page.getByRole("button", { name, exact: true });
    assert.equal(await control.getAttribute("title"), name === "100%" ? "Reset zoom to 100%" : name);
    assert.equal(await control.locator("svg").count(), 1);
  }

  assert.deepEqual(await tools.evaluateAll(items => items.map(item => item.getAttribute("aria-label"))), names);
  assert.ok(await tools.evaluateAll(items => items.every(item =>
    !item.textContent && item.offsetWidth === 32 && item.offsetHeight === 32)));
  assert.equal(await page.locator(".modes").innerText(), "All kinds");

  const logo = page.getByRole("link", { name: "GitHub repository" }).locator("svg");
  const iconBox = await logo.boundingBox();
  const versionBox = await page.locator("aside footer span").boundingBox();

  assert.ok(iconBox.x + iconBox.width < versionBox.x);
  assert.ok(Math.abs(iconBox.y + iconBox.height / 2 - versionBox.y - versionBox.height / 2) < 1);
  assert.equal(await page.locator("aside a").getAttribute("href"), "https://github.com/taknb2nch/datastore-schema-editor");
  assert.equal(await page.locator("aside footer span").innerText(), process.env.VERSION || "dev");
  await create.focus();
  await page.keyboard.press("Tab");
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute("aria-label")), "Open");
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Open" }).press("Enter");
  await (await chooser).setFiles([]);
  const initial = await download();

  assert.deepEqual(parse(initial.toString()), {
    imports: [], kinds: {},
    settings: {
      model: { fileName: "model.gen.go" },
      store: { fileName: "store.gen.go", interfaceFileName: "store_interface.gen.go", type: "concrete" },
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

  const example = { x: 20, y: 20 };

  assert.deepEqual(parse(saved.toString()), {
    ...parse(fixture.toString()), editor: { cards: { example } },
  });
  await open(saved);
  assert.deepEqual(await download(), saved);
  await detail.click();
  page.once("dialog", dialog => dialog.dismiss());
  await create.click();
  assert.equal(await detail.getAttribute("aria-expanded"), "true");

  page.once("dialog", dialog => dialog.dismiss());
  await open(initial);
  assert.equal(await detail.getAttribute("aria-expanded"), "true");

  await open(Buffer.from("["));
  await page.getByRole("alert").waitFor();
  await open(Buffer.from([0xff]));
  await page.getByRole("alert").filter({ hasText: /utf-8/i }).waitFor();
  assert.equal(await detail.getAttribute("aria-expanded"), "true");

  const edited = await download();

  assert.deepEqual(parse(edited.toString()), {
    ...parse(fixture.toString()), editor: { cards: { example: { ...example, detailed: true } } },
  });

  await detail.click();
  page.once("dialog", dialog => dialog.accept());
  await create.click();
  assert.deepEqual(await download(), initial);
  await open(edited);
  assert.equal(await detail.getAttribute("aria-expanded"), "true");
  assert.deepEqual(await download(), edited);

  await open(Buffer.from("kinds: {}\nextra: 0.123456789123456789"));
  await page.getByRole("alert").filter({ hasText: /Cannot save/ }).waitFor();
  assert.deepEqual(await download(), edited);

  const spread = {
    kinds: { a: { pName: "East" }, b: { pName: "West" } },
    editor: { cards: { a: { x: 1300, y: -250 }, b: { x: -120, y: 80, detailed: true } } },
  };

  await open(Buffer.from(JSON.stringify(spread)));
  await page.waitForFunction(() => document.querySelector("article").getBoundingClientRect().left > innerWidth);
  assert.deepEqual(await camera(), { x: 140, y: 270, zoom: 1 });
  assert.equal(await page.locator("output").innerText(), "100%");
  assert.equal(await page.locator("header strong").count(), 0);
  assert.deepEqual(parse((await download()).toString()), spread);

  const positioned = Buffer.from("kinds: {example: {pName: Example}}\neditor: {cards: {example: {x: 0, y: -2}}}");
  await open(positioned);
  await card.waitFor();
  const pane = await page.locator("main").boundingBox();
  const restored = await card.boundingBox();

  assert.equal((await camera()).zoom, 1);
  assert.ok(Math.abs(restored.x - pane.x - 20) < 0.5);
  assert.ok(Math.abs(restored.y - pane.y - 20) < 0.5);
  const expected = parse(positioned.toString());
  assert.deepEqual(parse((await download()).toString()), expected);

  const sidebar = page.locator("aside footer button");
  const main = page.locator("main");
  assert.equal(await sidebar.getAttribute("aria-expanded"), "true");
  await card.locator(".title strong").click();
  await sidebar.focus();
  await page.keyboard.press("Space");
  assert.equal(await sidebar.getAttribute("aria-label"), "Expand sidebar");
  assert.equal(await page.locator("nav").isVisible(), false);
  assert.equal(await logo.isVisible(), false);
  assert.ok((await main.boundingBox()).width > pane.width);
  assert.equal(await page.locator(".selected").count(), 1);
  assert.equal(await page.locator("header strong").count(), 0);
  const collapsed = await download();
  assert.deepEqual(parse(collapsed.toString()).editor, expected.editor);
  await sidebar.click();
  assert.equal(await page.locator("nav button").getAttribute("aria-pressed"), "true");
  const reopened = await card.boundingBox();

  for (const key of ["x", "y", "width", "height"]) {
    assert.ok(Math.abs(reopened[key] - restored[key]) < 0.5);
  }

  // A new browser context has no cookies or storage from the first page.
  const fresh = await browser.newPage();
  await fresh.goto(url);
  await fresh.locator("input[type=file]").setInputFiles({
    name: "transfer.yaml", mimeType: "application/yaml", buffer: collapsed,
  });
  await fresh.getByRole("button", { name: "Collapse sidebar" }).waitFor();
  await fresh.locator("article").waitFor();

  await fresh.waitForFunction(() => document.querySelector("article").getBoundingClientRect().top - document.querySelector("main").getBoundingClientRect().top === 20);
  const freshBox = await fresh.locator("article").boundingBox();

  for (const key of ["x", "y", "width", "height"]) {
    assert.ok(Math.abs(freshBox[key] - restored[key]) < 0.5);
  }

  const transfer = fresh.waitForEvent("download");
  await fresh.getByRole("button", { name: "Save" }).click();
  assert.deepEqual(await readFile(await (await transfer).path()), collapsed);
  await fresh.close();

  await sidebar.click();
  const transient = "  sidebarCollapsed: true\n  viewport: {x: 500, y: 500, zoom: 0.3}\n";
  await open(Buffer.from(collapsed.toString() + transient));
  assert.equal((await camera()).zoom, 1);
  assert.equal(await sidebar.getAttribute("aria-expanded"), "true");
  assert.equal(await page.locator(".selected").count(), 0);
  assert.deepEqual(await download(), collapsed);
  assert.equal(await page.locator("header strong").count(), 0);
  assert.deepEqual(parse((await download()).toString()), expected);
  await page.getByRole("button", { name: "Zoom out" }).click();
  const reduced = (await camera()).zoom;
  assert.ok(reduced > 0 && reduced < 1);
  assert.equal(await page.locator("output").innerText(), Number((reduced * 100).toPrecision(3)) + "%");

  await sidebar.click();
  await page.getByRole("button", { name: "Add Kind" }).click();
  await page.getByLabel("Physical Name", { exact: true }).fill("Added");
  await page.getByRole("button", { name: "OK", exact: true }).click();
  await page.getByRole("button", { name: "Detailed", exact: true }).click();
  await page.getByRole("button", { name: "Compact", exact: true }).click();
  const start = await card.boundingBox();

  await drag(start.x + 40, start.y + 22, 40, 50);
  const afterEdit = parse((await download()).toString());

  assert.deepEqual(Object.keys(afterEdit.editor), ["cards"]);
  assert.ok(afterEdit.editor.cards.example.x > 0);
  assert.equal(afterEdit.kinds.added.pName, "Added");
  await create.click();
  assert.equal(await sidebar.getAttribute("aria-expanded"), "true");
  assert.deepEqual(await download(), initial);
  await open(positioned);
  await page.locator("nav button").click();
  const centered = await card.boundingBox();

  assert.equal(centered.width, restored.width);
  await detail.click();
  const expanded = await card.boundingBox();

  assert.equal(expanded.x, centered.x);
  assert.equal(expanded.y, centered.y);
  assert.equal(expanded.width, 440);

  const individual = await download();
  expected.editor.cards.example.detailed = true;
  assert.deepEqual(parse(individual.toString()), expected);
  await open(individual);
  assert.deepEqual(await download(), individual);

  await open(Buffer.from("kinds: {fallback: {}, left: {pName: Same}, right: {pName: Same}}"));
  const entries = page.locator("nav button");

  assert.deepEqual(await entries.allTextContents(), ["fallback", "Same", "Same"]);
  assert.notEqual(await entries.nth(1).getAttribute("title"), await entries.last().getAttribute("title"));

  const before = await page.locator("article").last().boundingBox();

  await page.setViewportSize({ width: 720, height: 720 });
  await open(Buffer.from("["));
  await page.getByRole("alert").waitFor();
  assert.equal((await page.locator("article").last().boundingBox()).x - (await page.locator("main").boundingBox()).x,
    before.x - pane.x);
  await page.setViewportSize({ width: 1280, height: 720 });

  const kinds = {};

  for (let index = 0; index < 32; index++) {
    kinds["id" + index] = {
      pName: "Record" + index, lName: "記録" + index,
      properties: Array.from({ length: 24 }, (_, i) => ({
        pName: "Field" + i, lName: "項目" + i, type: "string", isKey: i === 0, tags: i === 0 ? { datastore: "-" } : {},
      })),
    };
  }

  await open(Buffer.from(JSON.stringify({ kinds })));
  const list = page.locator("nav button");

  assert.deepEqual(await list.allTextContents(), Object.values(kinds).map(kind => kind.pName));
  assert.equal(await page.locator("article").count(), 32);
  await page.getByRole("button", { name: "Detailed", exact: true }).click();
  await page.locator(".property").first().waitFor();

  const rows = card.locator(".property");

  assert.deepEqual(await rows.locator("span:first-of-type").allTextContents(),
    kinds.id0.properties.map(field => field.pName));
  assert.equal(await rows.first().textContent(), "KField0項目0string");

  const boxes = await page.locator("article").evaluateAll(items =>
    items.map(item => item.getBoundingClientRect().toJSON()));

  for (const [i, a] of boxes.entries()) {
    for (const b of boxes.slice(i + 1)) {
      assert.ok(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top);
    }
  }

  async function checkModes(detailed) {
    const output = await download();
    const cards = Object.fromEntries(Object.keys(kinds).map((id, index) =>
      [id, { detailed, x: 20 + index % 2 * 460, y: 20 + Math.floor(index / 2) * 624 }]));

    assert.deepEqual(parse(output.toString()), { kinds, editor: { cards } });
    await open(output);
    assert.equal(await page.locator(".property").count(), detailed ? 32 * 24 : 0);
    assert.deepEqual(await download(), output);
  }

  assert.equal(await page.locator(".modes [aria-pressed=true]").getAttribute("aria-label"), "Detailed");
  await checkModes(true);
  const footer = await sidebar.boundingBox();
  await list.last().click();
  await page.locator(".selected").filter({ hasText: "Record31" }).waitFor();
  assert.equal(await list.last().getAttribute("aria-pressed"), "true");
  assert.deepEqual(await sidebar.boundingBox(), footer);
  await page.waitForFunction(() => {
    const box = document.querySelector(".selected").getBoundingClientRect();

    return box.top >= document.querySelector("main").getBoundingClientRect().top && box.bottom <= innerHeight;
  });

  await page.getByRole("button", { name: "Compact", exact: true }).click();
  assert.equal(await page.locator(".property").count(), 0);
  assert.equal(await page.locator(".modes [aria-pressed=true]").getAttribute("aria-label"), "Compact");
  await checkModes(false);
  const dirty = page.locator("header strong");
  const fit = page.getByRole("button", { name: "Fit View" });

  const beforeFit = await download();
  assert.equal((await camera()).zoom, 1);
  assert.deepEqual(await download(), beforeFit);
  await fit.click();
  await page.waitForFunction(() => {
    const pane = document.querySelector("main").getBoundingClientRect();

    return [...document.querySelectorAll("article")].every(item => {
      const box = item.getBoundingClientRect();

      return box.left >= pane.left && box.top >= pane.top && box.right <= pane.right && box.bottom <= pane.bottom;
    });
  });

  assert.equal(await dirty.count(), 0);

  async function checkActualSize(before) {
    const { width, height } = await page.locator("main").boundingBox();

    await page.getByRole("button", { name: "100%", exact: true }).click();
    await page.locator("output").filter({ hasText: /^100%$/ }).waitFor();
    assert.equal(await dirty.count(), 0);

    const after = await camera();

    assert.equal(after.zoom, 1);
    assert.ok(Math.abs(width / 2 - after.x - (width / 2 - before.x) / before.zoom) < 0.01);
    assert.ok(Math.abs(height / 2 - after.y - (height / 2 - before.y) / before.zoom) < 0.01);
  }

  const fitted = await download();
  assert.deepEqual(fitted, beforeFit);

  assert.ok((await camera()).zoom < 0.1);
  await checkActualSize(await camera());
  await open(fitted);
  assert.equal((await camera()).zoom, 1);
  assert.deepEqual(await download(), fitted);

  await list.last().dblclick();
  const lastRow = page.locator("dialog tbody tr").last();
  await lastRow.getByLabel("lName").fill("Updated");
  await page.getByRole("button", { name: "OK", exact: true }).click();
  await list.last().click();

  const target = page.locator("article").last().locator(".title strong");
  await target.scrollIntoViewIfNeeded();
  const pos = await target.boundingBox();
  await drag(pos.x + 5, pos.y + 5, 40, 20);

  await dirty.waitFor();
  const large = await download();
  const many = parse(large.toString());
  assert.equal(many.kinds.id31.properties[23].lName, "Updated");
  const previous = parse(fitted.toString()).editor.cards;
  assert.ok(many.editor.cards.id31.x > previous.id31.x);

  for (const id of Object.keys(previous)) {
    if (id !== "id31") assert.deepEqual(many.editor.cards[id], previous[id]);
  }

  await open(large);
  assert.deepEqual(await download(), large);

  const pair = {
    kinds: { a: { pName: "Alpha", extra: [null, ""] }, b: {}, c: {} },
    editor: { cards: { c: { x: 100, y: 350, other: true } }, future: 42 },
  };

  await open(Buffer.from(JSON.stringify(pair)));
  await card.waitFor();
  async function origin() {
    await page.getByRole("button", { name: "100%", exact: true }).click();
    const view = await camera();

    return { left: pane.x + view.x, top: pane.y + view.y };
  }

  let { left, top } = await origin();

  await page.keyboard.down("Shift");
  await page.locator(".react-flow__pane.selection").waitFor();
  // Enclose the first row while leaving the saved card at y=350 outside.
  await drag(left + 5, top + 5, 760, 95);
  await page.keyboard.up("Shift");
  assert.equal(await page.locator("nav [aria-pressed=true]").count(), 2);
  assert.equal(await dirty.count(), 0);

  await page.mouse.move(left + 350, top + 40);
  await page.mouse.down();
  await page.mouse.move(left + 410, top + 120, { steps: 10 });
  assert.equal(await dirty.count(), 0);
  await page.mouse.up();
  await dirty.waitFor();

  const first = await card.boundingBox();
  const xMoved = Math.round(first.x - left);
  const yMoved = Math.round(first.y - top);

  assert.ok(xMoved > 60 && yMoved > 80);
  const grouped = await download();

  assert.deepEqual(parse(grouped.toString()), {
    kinds: pair.kinds,
    editor: {
      cards: { ...pair.editor.cards, a: { x: xMoved, y: yMoved }, b: { x: xMoved + 460, y: yMoved } },
      future: 42,
    },
  });

  await open(grouped);
  assert.deepEqual(await download(), grouped);
  ({ left, top } = await origin());
  await drag(left + 120, top + 370, 50, 30);
  await dirty.waitFor();
  const third = await page.locator("article").last().boundingBox();

  assert.ok(third.x > left + 130 && third.y > top + 365);
  await open(Buffer.from("["));
  await page.getByRole("alert").waitFor();
  assert.equal(await dirty.count(), 1);
  assert.deepEqual(parse((await download()).toString()).editor.cards.c, { x: Math.round(third.x - left), y: Math.round(third.y - top), other: true });

  const beforePan = await download();
  await drag(pane.x + 1000, pane.y + 300, -60, 40);
  assert.equal(await dirty.count(), 0);
  await page.getByRole("button", { name: "Zoom in" }).click();
  await page.locator("output").filter({ hasNotText: /^100%$/ }).waitFor();
  assert.equal(await dirty.count(), 0);

  const viewed = await download();
  assert.deepEqual(viewed, beforePan);
  const view = await camera();
  assert.ok(view.zoom > 1);
  await checkActualSize(view);
  await open(viewed);
  assert.deepEqual(await download(), viewed);
  await list.first().click();
  await card.focus();
  await page.keyboard.press("ArrowRight");
  await dirty.waitFor();
  assert.ok(parse((await download()).toString()).editor.cards.a.x > xMoved);
  assert.equal(await dirty.count(), 0);

  await open(Buffer.from(`kinds:
  order: {pName: Product, properties: [{pName: Title, type: string, tags: {datastore: ",noindex", json: ""}, extra: true}]}
  basket: {pName: Basket, properties: [{pName: Items, type: "[]*model.Product"}]}
settings: {model: {accessors: [{kind: Product}]}}
editor: {cards: {order: {detailed: true}, basket: {x: 520, y: 50}}}
`));
  await card.waitFor();
  const editor = page.locator("dialog.editor");
  const action = name => page.getByRole("button", { name, exact: true }).click();
  const physical = editor.getByLabel("Physical Name", { exact: true });
  const gridRows = editor.locator("tbody tr");
  const shot = async name => {
    if (process.env.SCREENSHOTS) await page.screenshot({ path: process.env.SCREENSHOTS + "/" + name + ".png" });
  };

  await card.locator(".title strong").dblclick();
  await action("OK");
  assert.equal(await dirty.count(), 0);
  ({ left, top } = await origin());
  await drag(left + 90, top + 40, 35, 45);
  await dirty.waitFor();
  const moved = await card.boundingBox();

  await card.locator(".title strong").dblclick();
  await physical.fill("Basket");
  await action("OK");
  await editor.getByRole("alert").filter({ hasText: /already/ }).waitFor();
  await physical.fill("CatalogItem");
  const notice = await editor.getByRole("status").innerText();
  assert.match(notice, /Basket.Items/);
  assert.match(notice, /settings.model.accessors/);
  await editor.locator(".basic textarea").fill("Catalog");
  await editor.locator(".basic input[type=checkbox]").check();
  await gridRows.first().getByLabel("required").check();
  await gridRows.first().getByLabel("deprecated").check();
  const key = gridRows.first().getByLabel("Key", { exact: true });

  page.once("dialog", d => d.dismiss());
  await key.click();
  assert.equal(await key.isChecked(), false);
  page.once("dialog", d => d.accept());
  await key.check();
  await action("Tags");
  const tags = page.getByRole("dialog", { name: "Tags" });
  const remove = tags.getByRole("button", { name: "Remove Tag" });
  const values = tags.getByLabel("value");

  assert.equal(await remove.first().getAttribute("title"), "Remove Tag");
  assert.equal(await remove.first().innerText(), "");
  assert.equal(await remove.first().locator("svg").count(), 1);

  const box = await remove.first().boundingBox();
  const icon = await remove.first().locator("svg").boundingBox();
  const field = await values.first().boundingBox();

  assert.deepEqual([box.width, box.height, icon.width, icon.height], [32, 32, 18, 18]);
  assert.equal(icon.x + icon.width / 2, box.x + box.width / 2);
  assert.equal(icon.y + icon.height / 2, box.y + box.height / 2);
  assert.equal(box.x - field.x - field.width, 8);
  assert.equal(box.y + box.height / 2, field.y + field.height / 2);

  await values.last().fill("discard");
  await remove.first().press("Enter");
  assert.equal(await remove.count(), 1);
  await tags.getByRole("button", { name: "Cancel" }).click();
  await action("Tags");
  assert.equal(await remove.count(), 2);
  assert.equal(await values.last().inputValue(), "");
  await values.last().fill("edited");
  await action("Add Tag");
  await remove.last().click();
  assert.equal(await remove.count(), 2);
  await action("Add Tag");
  await tags.getByLabel("key").last().fill("custom");
  await tags.getByRole("button", { name: "OK" }).click();
  await action("Insert Row");
  await gridRows.last().getByLabel("Embedded").check();
  await gridRows.last().getByLabel("type", { exact: true }).fill("[]*model.Base");
  await gridRows.last().getByLabel("Description").fill("line one\nline two");
  await action("Move Up");
  await action("Move Down");
  await action("Insert Row");
  await action("Delete Row");
  await action("OK");
  await list.first().filter({ hasText: "CatalogItem" }).waitFor();
  assert.equal((await card.boundingBox()).x, moved.x);
  assert.equal(await card.locator(".property").count(), 2);
  await action("Add Kind");
  await physical.fill("Order");
  await action("Insert Row");
  await gridRows.first().getByLabel("pName").fill("Number");
  await page.keyboard.press("Tab");
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute("aria-label")), "lName");
  await gridRows.first().getByLabel("type", { exact: true }).fill("int64");
  const candidates = await editor.locator("datalist option").evaluateAll(items => items.map(item => item.value));

  for (const type of ["int64", "Basket", "[]*model.Product"]) {
    assert.ok(candidates.includes(type));
  }

  await shot("add");
  await action("OK");
  await list.last().filter({ hasText: "Order" }).waitFor();
  assert.equal(await list.last().getAttribute("aria-pressed"), "true");
  const bounds = await page.locator("article").evaluateAll(cards => cards.map(card => card.getBoundingClientRect().toJSON()));
  const added = bounds.pop();

  for (const box of bounds) {
    assert.ok(added.right <= box.left || added.left >= box.right || added.bottom <= box.top || added.top >= box.bottom);
  }

  await shot("canvas");
  const changed = await download();
  const result = parse(changed.toString());

  assert.deepEqual(Object.keys(result.kinds), ["order", "basket", "order2"]);
  assert.deepEqual(result.editor.cards.order, { x: Math.round(moved.x - left), y: Math.round(moved.y - top), detailed: true });
  assert.deepEqual(result.editor.cards.basket, { x: 520, y: 50 });
  assert.equal(result.kinds.basket.properties[0].type, "[]*model.Product");
  assert.equal(result.settings.model.accessors[0].kind, "Product");
  assert.equal(result.kinds.order.description, "Catalog");
  assert.equal(result.kinds.order.deprecated, true);
  assert.equal(result.kinds.order.properties[0].required, true);
  assert.equal(result.kinds.order.properties[0].deprecated, true);
  assert.equal(result.kinds.order.properties[0].extra, true);
  assert.deepEqual(result.kinds.order.properties[0].tags, { datastore: "-", json: "edited", custom: "" });
  assert.equal(result.kinds.order.properties[1].description, "line one\nline two");
  assert.equal(result.kinds.order.properties[1].isEmbedded, true);
  assert.equal(result.kinds.order.properties[1].type, "[]*model.Base");
  await open(changed);
  assert.deepEqual(await download(), changed);
  await list.first().dblclick();
  await shot("edit");
  await physical.fill("Discard");
  await action("Delete");
  const confirmation = page.getByRole("dialog", { name: "Delete Kind" });
  assert.equal(await page.evaluate(() => document.activeElement.textContent), "Cancel");
  await shot("delete");
  await confirmation.getByText("Cancel").click();
  assert.equal(await physical.inputValue(), "Discard");
  await action("Delete");
  await page.keyboard.press("Escape");
  assert.equal(await physical.inputValue(), "Discard");
  await action("Cancel");
  assert.equal(await dirty.count(), 0);
  assert.deepEqual(await download(), changed);
  await card.waitFor();
  const reopenedOrder = await card.boundingBox();
  await drag(reopenedOrder.x + 35, reopenedOrder.y + 20, 20, 25);
  await card.locator(".title strong").dblclick();
  await action("Delete");
  await confirmation.getByText("Delete", { exact: true }).click();
  await dirty.waitFor();
  delete result.kinds.order;
  delete result.editor.cards.order;
  const removed = await download();

  assert.deepEqual(parse(removed.toString()), result);
  await open(removed);
  assert.deepEqual(await download(), removed);

  await open(fixture);
  await card.waitFor();

  await origin();
  await page.evaluate(() => {
    URL.createObjectURL = () => { throw new Error("保存テスト"); };
  });

  let downloads = 0;
  page.on("download", () => downloads++);
  await button.click();
  await page.getByRole("alert").filter({ hasText: /Save failed/ }).waitFor();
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
  await drag(pane.x + pane.width - 50, pane.y + 110, 0, 70);
  assert.ok((await card.boundingBox()).y > y + 40);
  await page.mouse.wheel(0, -200);
  await page.waitForFunction(w => document.querySelector(".react-flow__node").getBoundingClientRect().width > w, width);
  console.log("Chrome", browser.version(), "ファイル操作・ドラッグ・パン・ズーム OK");
} finally {
  server?.kill();
  await browser.close();
}
