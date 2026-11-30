const assert = require("node:assert/strict");
const { createServer } = require("node:http");
const { readFile } = require("node:fs/promises");
const { resolve, extname, sep } = require("node:path");
const { chromium } = require("playwright");
const root = resolve(__dirname, "..");
const types = {
	".html": "text/html",
	".js": "text/javascript",
	".css": "text/css",
	".json": "application/json",
};
function folderTab(page, id) {
	return page.locator(`.tab-rail:not(.tab-measure) .tab-link[href="#${id}"]`);
}

async function openFolderTab(page, id) {
	const link = folderTab(page, id);
	if (!(await link.isVisible()))
		await link.locator("..").locator(".tab-toggle").click();
	await link.click();
}
const server = createServer(async (req, res) => {
	const pathname = new URL(req.url, "http://localhost").pathname;
	const file = resolve(root, `.${pathname === "/" ? "/index.html" : pathname}`);
	if (!file.startsWith(root + sep)) return res.writeHead(403).end();
	try {
		const contents = await readFile(file);
		res.writeHead(200, {
			"Content-Type": types[extname(file)] || "application/octet-stream",
		});
		res.end(contents);
	} catch {
		res.writeHead(404).end();
	}
});
(async () => {
	await new Promise((done) => server.listen(0, "127.0.0.1", done));
	const browser = await chromium.launch({ headless: true });
	try {
		const missing = await fetch(
			`http://127.0.0.1:${server.address().port}/missing-file`,
		);
		assert.equal(missing.status, 404);
		for (const viewport of [
			{ width: 1280, height: 800 },
			{ width: 390, height: 844 },
		]) {
			const page = await browser.newPage({
				viewport,
				reducedMotion: "no-preference",
				hasTouch: viewport.width < 720,
			});
			await page.goto(`http://127.0.0.1:${server.address().port}/`);
			await folderTab(page, "build").waitFor({ state: "attached" });
			if (viewport.width < 720)
				await page.locator(".phone-picker select").selectOption("build");
			else await openFolderTab(page, "build");
			const cover = page.locator(".folder-motion-folder-cover--departing");
			await cover.waitFor();
			assert.equal(
				await cover.getAttribute("data-motion-phase"),
				"folder-close",
			);
			assert.equal(
				await cover.evaluate(
					(el) => el.getAnimations()[0].effect.getTiming().duration,
				),
				1000,
			);
			await page.locator(".folder-motion-playback").click();
			assert.equal(
				await cover.evaluate((el) => el.getAnimations()[0].playState),
				"paused",
			);
			assert.equal(await cover.count(), 1, "Playback must not skip motion");
			await page.mouse.click(5, 5, { button: "right" });
			assert.equal(
				await cover.count(),
				1,
				"Secondary click must not skip motion",
			);
			if (viewport.width < 720) await page.touchscreen.tap(5, 5);
			else {
				const link = folderTab(page, "security");
				await ((await link.isVisible())
					? link
					: link.locator("..").locator(".tab-toggle")
				).click();
			}
			assert.equal(await cover.count(), 0);
			assert.equal(
				new URL(page.url()).hash,
				"#build",
				"Skip must not activate the clicked tab",
			);
			assert.equal(
				await folderTab(page, "build").getAttribute("aria-current"),
				"location",
			);
			assert.equal(
				await page
					.locator('.panel[data-category="build"]')
					.evaluate((el) => el.inert),
				false,
			);
			await page.locator(".folder-motion-playback").click();
			await page.emulateMedia({ reducedMotion: "reduce" });
			if (viewport.width < 720)
				await page.locator(".phone-picker select").selectOption("security");
			else await openFolderTab(page, "security");
			assert.equal(
				await page.locator(".folder-motion-folder-cover").count(),
				0,
			);
			assert.equal(
				await page
					.locator('.panel[data-category="security"]')
					.evaluate((el) => el.inert),
				false,
			);
			await page.goto(`http://127.0.0.1:${server.address().port}/#guide`);
			const sheet = page.locator(".route-sheet");
			await sheet.waitFor({ state: "visible" });
			assert.equal(await sheet.getAttribute("data-route"), "guide");
			const geometry = await sheet
				.locator(".sheet-heading")
				.evaluate((heading) => {
					const bounds = heading.getBoundingClientRect();
					const title = heading.querySelector("h1").getBoundingClientRect();
					const close = heading
						.querySelector(".sheet-close")
						.getBoundingClientRect();
					return {
						center: Math.abs(
							(title.left + title.right - bounds.left - bounds.right) / 2,
						),
						close: close.left > title.right,
					};
				});
			assert(
				geometry.center < 1 && geometry.close,
				"Heading is centered and close is on the right",
			);
			assert.equal(
				await sheet.evaluate(
					(el) =>
						getComputedStyle(el.querySelector(".sheet-heading"))
							.backgroundColor,
				),
				"rgb(32, 62, 80)",
			);
			await page.keyboard.press("Escape");
			await sheet.waitFor({ state: "hidden" });
			await page.goto(`http://127.0.0.1:${server.address().port}/#work`);
			await sheet.waitFor({ state: "visible" });
			assert.equal(await sheet.getAttribute("data-route"), "work");
			const workHeader = await sheet
				.locator(".sheet-heading")
				.evaluate((heading) => {
					const bounds = heading.getBoundingClientRect();
					const title = heading.querySelector("h1").getBoundingClientRect();
					const close = heading
						.querySelector(".sheet-close")
						.getBoundingClientRect();
					return (
						Math.abs(
							(title.left + title.right - bounds.left - bounds.right) / 2,
						) < 1 && close.left >= title.right
					);
				});
			assert(workHeader, "B heading is centered and close is on the right");
			assert.equal(await page.locator(".folder-motion-skip").count(), 0);
			assert.equal(
				await page.evaluate(
					() => document.documentElement.scrollWidth <= innerWidth,
				),
				true,
			);
			await page.close();
		}
		console.log("Folder motion regression passed: desktop and phone.");
	} finally {
		await browser.close();
		server.close();
	}
})().catch((error) => {
	console.error(error);
	server.close();
	process.exitCode = 1;
});
