const assert = require("node:assert/strict");
const { chromium } = require("playwright");

const studioUrl = "http://127.0.0.1:3123/";

async function importActivePath(page, pathData) {
  await page.locator("#path-data-button").click();
  await page.locator("#path-data").fill(pathData);
  await page.locator("#import-button").click();
  await page.locator("#path-dialog").waitFor({ state: "hidden" });
}

async function readActivePath(page) {
  await page.locator("#path-data-button").click();
  const value = await page.locator("#path-data").inputValue();
  await page.locator('#path-dialog button[aria-label="Close path data"]').click();
  return value;
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const browserErrors = [];
    page.on("pageerror", (error) => browserErrors.push(error.message));
    await page.goto(studioUrl);
    assert.equal(await page.locator("#red-side-button").getAttribute("aria-pressed"), "true");
    assert.equal(await page.locator(".tile-preview").count(), 8);
    assert.equal(await page.locator('[id*="tile-path-red-"]').count(), 8);
    assert.equal(await page.locator('[id*="tile-path-blue-"]').count(), 8);

    await importActivePath(page, "M 0 0 C .2 -.5 .8 -.5 1 0");
    await page.locator("#blue-side-button").click();
    let bluePath = await readActivePath(page);
    assert.match(bluePath, /0\.5/);

    await page.locator("#red-side-button").click();
    await importActivePath(page, "M 0 0 C .2 -.4 .8 -.4 1 0");
    await page.locator("#blue-side-button").click();
    bluePath = await readActivePath(page);
    assert.match(bluePath, /0\.4/);

    const segmentCenter = await page.locator(".segment-hit").first().evaluate((path) => {
      const point = path.getPointAtLength(path.getTotalLength() / 2);
      const screen = new DOMPoint(point.x, point.y).matrixTransform(path.getScreenCTM());
      return { x: screen.x, y: screen.y };
    });
    await page.mouse.move(segmentCenter.x, segmentCenter.y);
    await page.mouse.down();
    await page.mouse.move(segmentCenter.x, segmentCenter.y + 24, { steps: 4 });
    await page.mouse.up();
    const draggedBlue = await readActivePath(page);
    assert.notEqual(draggedBlue, bluePath);
    await page.locator("#clear-button").click();
    assert.match(await readActivePath(page), /0\.4/);

    await importActivePath(page, "M 0 0 C .2 .8 .8 .6 1 0");
    const explicitBlue = await readActivePath(page);

    await page.locator("#red-side-button").click();
    await importActivePath(page, "M 0 0 C .2 -.2 .8 -.3 1 0");
    await page.locator("#blue-side-button").click();
    assert.equal(await readActivePath(page), explicitBlue);

    await page.locator("#clear-button").click();
    assert.match(await readActivePath(page), /0\.2/);

    await page.locator("#undo-button").click();
    assert.equal(await readActivePath(page), explicitBlue);
    await page.locator("#redo-button").click();
    assert.match(await readActivePath(page), /0\.2/);

    await page.locator("#draw-mode-button").click();
    assert.equal(await page.locator("#draw-mode-button").getAttribute("aria-pressed"), "true");
    await page.locator("#red-side-button").click();
    await page.locator("#path-mode-button").click();
    assert.match(await readActivePath(page), /-0\.2/);
    assert.deepEqual(browserErrors, []);
    await page.screenshot({ path: ".tasks/066wx-blue/studio-desktop.png", fullPage: true });

    const mobile = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await mobile.goto(studioUrl);
    for (const selector of ["#red-side-button", "#blue-side-button", "#draw-status"]) {
      const box = await mobile.locator(selector).boundingBox();
      assert.notEqual(box, null);
      assert.ok(box.x >= 0 && box.x + box.width <= 390, `${selector} exceeds the viewport`);
    }
    const editorBox = await mobile.locator("#path-editor").boundingBox();
    assert.ok(editorBox.width <= 362);
    await mobile.locator("#blue-side-button").click();
    assert.match(await mobile.locator("#editor-heading").textContent(), /blue/);
    await mobile.screenshot({ path: ".tasks/066wx-blue/studio-mobile.png", fullPage: true });
    await mobile.close();

    process.stdout.write("Studio browser verification passed.\n");
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
