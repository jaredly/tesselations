import {expect, test, type Page} from '@playwright/test';

async function expectNoPageErrors(page: Page) {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
        if (message.type() === 'error') errors.push(message.text());
    });
    await page.goto('/');
    await expect(page.getByRole('heading', {name: 'Tessellations Path Studio'})).toBeVisible();
    return errors;
}

test('loads the standalone app and switches catalogs responsively', async ({page}) => {
    const errors = await expectNoPageErrors(page);
    await expect(page.getByRole('img', {name: /Tile type .* preview/})).toHaveCount(8);

    await page.getByRole('group', {name: 'Tile shape'}).getByRole('button', {name: 'Square'}).click();
    await expect(page.getByRole('img', {name: /Tile type .* preview/})).toHaveCount(4);

    await page.getByRole('group', {name: 'Tile shape'}).getByRole('button', {name: 'Rhombus'}).click();
    await expect(page.getByRole('img', {name: /Tile type .* preview/})).toHaveCount(2);
    await page.getByRole('spinbutton', {name: 'Rhombus angle in degrees'}).fill('72.5');
    await expect(page.getByRole('spinbutton', {name: 'Rhombus angle in degrees'})).toHaveValue('72.5');

    await page.setViewportSize({width: 390, height: 844});
    const editor = await page.getByRole('img', {name: 'Edit red fundamental path'}).boundingBox();
    expect(editor).not.toBeNull();
    expect(editor!.x).toBeGreaterThanOrEqual(0);
    expect(editor!.x + editor!.width).toBeLessThanOrEqual(390);
    expect(errors).toEqual([]);
});

test('imports, drags an anchor, and undoes the edit', async ({page}) => {
    await expectNoPageErrors(page);
    await page.getByRole('button', {name: 'Path data'}).click();
    await page.getByRole('textbox', {name: 'Normalized red SVG path'}).fill(
        'M 0 0 C .2 -.3 .4 -.2 .5 0 C .6 .2 .8 .3 1 0',
    );
    await page.getByRole('button', {name: 'Import'}).click();

    const anchor = page.locator('.anchor-hit').first();
    const anchorBox = await anchor.boundingBox();
    expect(anchorBox).not.toBeNull();
    await page.mouse.move(anchorBox!.x + anchorBox!.width / 2, anchorBox!.y + anchorBox!.height / 2);
    await page.mouse.down();
    await page.mouse.move(anchorBox!.x + anchorBox!.width / 2 + 30, anchorBox!.y + anchorBox!.height / 2 + 20, {steps: 4});
    await page.mouse.up();
    await expect(page.getByRole('button', {name: 'Undo'})).toBeEnabled();

    await page.getByRole('button', {name: 'Path data'}).click();
    const moved = await page.getByRole('textbox', {name: 'Normalized red SVG path'}).inputValue();
    await page.getByRole('button', {name: 'Close path data'}).click();
    expect(moved).not.toContain('0.5 0 C');

    await page.getByRole('button', {name: 'Undo'}).click();
    await page.getByRole('button', {name: 'Path data'}).click();
    await expect(page.getByRole('textbox', {name: 'Normalized red SVG path'})).toHaveValue(
        'M 0 0 C 0.2 -0.3 0.4 -0.2 0.5 0 C 0.6 0.2 0.8 0.3 1 0',
    );
});

test('draws freehand and generates a downloadable board preview', async ({page}) => {
    await expectNoPageErrors(page);
    await page.getByRole('group', {name: 'Editing mode'}).getByRole('button', {name: 'Draw'}).click();
    const editor = await page.getByRole('img', {name: 'Edit red fundamental path'}).boundingBox();
    expect(editor).not.toBeNull();
    await page.mouse.move(editor!.x + editor!.width * 0.2, editor!.y + editor!.height * 0.5);
    await page.mouse.down();
    await page.mouse.move(editor!.x + editor!.width * 0.5, editor!.y + editor!.height * 0.3, {steps: 8});
    await page.mouse.move(editor!.x + editor!.width * 0.8, editor!.y + editor!.height * 0.5, {steps: 8});
    await page.mouse.up();

    await page.getByRole('button', {name: 'Path data'}).click();
    const pathData = await page.getByRole('textbox', {name: 'Normalized red SVG path'}).inputValue();
    expect(pathData).toContain('Q');
    await page.getByRole('button', {name: 'Close path data'}).click();

    await page.getByRole('button', {name: 'Preview'}).click();
    await expect(page.getByText('Preview ready.')).toBeVisible();
    await expect(page.locator('.board-preview-surface svg')).toBeVisible();
    const firstSeed = await page.locator('.preview-meta output').textContent();
    await page.getByRole('button', {name: 'Regenerate'}).click();
    await expect(page.getByText('Preview ready.')).toBeVisible();
    await expect(page.locator('.preview-meta output')).not.toHaveText(firstSeed ?? '');

    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', {name: 'Download SVG'}).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('tessellations-hex-10x10.svg');
});
