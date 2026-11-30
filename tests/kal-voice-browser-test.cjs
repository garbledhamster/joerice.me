const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { createServer } = require("node:http");
const { readFile } = require("node:fs/promises");
const { resolve, sep, extname } = require("node:path");
const root = resolve(__dirname, "..");
const mime = {
	".js": "text/javascript",
	".css": "text/css",
	".html": "text/html",
	".m4a": "audio/mp4",
};
const server = createServer(async (req, res) => {
	try {
		const pathname = decodeURIComponent(
			new URL(req.url, "http://localhost").pathname,
		);
		const file = resolve(
			root,
			`.${pathname.endsWith("/") ? `${pathname}index.html` : pathname}`,
		);
		if (!file.startsWith(root + sep)) return res.writeHead(403).end();
		const contents = await readFile(file);
		res
			.writeHead(200, {
				"Content-Type": mime[extname(file)] || "application/octet-stream",
			})
			.end(contents);
	} catch {
		res.writeHead(404).end();
	}
});
(async () => {
	await new Promise((done) => server.listen(0, "127.0.0.1", done));
	const browser = await chromium.launch({ headless: true });
	try {
		for (const viewport of [
			{ width: 1280, height: 800 },
			{ width: 390, height: 844 },
		]) {
			const context = await browser.newContext({
				viewport,
				hasTouch: viewport.width < 500,
			});
			await context.addInitScript(() => {
				const Native = window.AudioContext || window.webkitAudioContext;
				window.audioEvidence = {
					contexts: [],
					sources: [],
					stops: 0,
					active: null,
				};
				window.AudioContext = class extends Native {
					constructor(...args) {
						super(...args);
						window.audioEvidence.contexts.push(this);
					}
					createBufferSource() {
						const source = super.createBufferSource();
						const start = source.start.bind(source),
							stop = source.stop.bind(source);
						source.start = (...args) => {
							window.audioEvidence.sources.push(source);
							window.audioEvidence.active = source;
							return start(...args);
						};
						source.stop = (...args) => {
							window.audioEvidence.stops++;
							if (window.audioEvidence.active === source)
								window.audioEvidence.active = null;
							return stop(...args);
						};
						source.addEventListener("ended", () => {
							if (window.audioEvidence.active === source)
								window.audioEvidence.active = null;
						});
						return source;
					}
				};
			});
			const page = await context.newPage();
			await page.goto(`http://127.0.0.1:${server.address().port}/`);
			const avatar = page.locator(
				'.kal-avatar[aria-controls="kal-companion-panel"]',
			);
			await avatar.waitFor();
			assert.equal(
				await page.evaluate(() => audioEvidence.contexts.length),
				0,
				"silent before opening",
			);
			await avatar.click();
			await page.waitForFunction(
				() =>
					audioEvidence.contexts.some((c) => c.state === "running") &&
					audioEvidence.sources.length > 0,
			);
			const button = page.locator(".kal-guide-voice");
			await button.waitFor({ state: "visible" });
			assert.match(await button.getAttribute("aria-label"), /Mute/);
			const tip = page.locator(".kal-voice-tip");
			await tip.waitFor({ state: "visible" });
			const box = await tip.boundingBox();
			assert(
				box.x >= 0 &&
					box.y >= 0 &&
					box.x + box.width <= viewport.width &&
					box.y + box.height <= viewport.height,
				"tip fits viewport",
			);
			assert(
				await tip.evaluate((node) => {
					const rect = node.getBoundingClientRect();
					const root = node.getRootNode();
					const identity = root
						.querySelector(".kal-guide-identity")
						.getBoundingClientRect();
					return (
						node.parentElement.classList.contains("kal-surface") &&
						rect.top >= identity.bottom &&
						[0.2, 0.5, 0.8].every(
							(fraction) =>
								root.elementFromPoint(
									rect.left + rect.width * fraction,
									rect.top + rect.height / 2,
								) === node,
						)
					);
				}),
				"tip is inside the guide, below its controls, and unobscured",
			);
			await button.click();
			assert.equal(await tip.isVisible(), false, "mute hides tip");
			assert.equal(
				await page.evaluate(() => localStorage.getItem("portfolio-kal-muted")),
				"true",
			);
			await page.reload();
			await avatar.waitFor();
			await avatar.click();
			await button.waitFor({ state: "visible" });
			assert.match(await button.getAttribute("aria-label"), /Unmute/);
			assert.equal(
				await page.evaluate(() => audioEvidence.sources.length),
				0,
				"saved mute prevents playback",
			);
			assert.equal(await tip.isVisible(), false);
			await button.click();
			await page.waitForFunction(() => audioEvidence.sources.length > 0);
			await tip.waitFor({ state: "visible" });
			const starts = await page.evaluate(() => audioEvidence.sources.length);
			await page
				.getByRole("button", { name: /^Tour Joe.s portfolio$/u })
				.click();
			await page.waitForFunction(
				(count) =>
					audioEvidence.sources.length > count &&
					audioEvidence.active === audioEvidence.sources.at(-1),
				starts,
			);
			await tip.waitFor({ state: "visible" });
			const before = await page.evaluate(() => audioEvidence.stops);
			await page.keyboard.press("Escape");
			assert(
				(await page.evaluate(() => audioEvidence.stops)) > before,
				"close stops audio",
			);
			assert.equal(await tip.isVisible(), false, "close hides tip");
			await avatar.click();
			await tip.waitFor({ state: "visible" });
			await tip.waitFor({ state: "hidden", timeout: 10000 });
			assert.equal(
				await page.evaluate(() =>
					localStorage.getItem("portfolio-kal-mute-tip-seen"),
				),
				"true",
				"tip is remembered after exposure",
			);
			console.log(
				`PASS ${viewport.width}x${viewport.height}: open, mute, reload, unmute, navigation, tip, close`,
			);
			await context.close();
		}
	} finally {
		await browser.close();
		server.close();
	}
})().catch((error) => {
	console.error(error);
	server.close();
	process.exitCode = 1;
});
