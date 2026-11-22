const assert = require("node:assert/strict");
const { createServer } = require("node:http");
const { mkdir, readFile } = require("node:fs/promises");
const { resolve, sep, extname } = require("node:path");
const { chromium, webkit } = require("playwright");

const root = resolve(__dirname, "..");
const captures = process.env.WORKING_FOLDER_CAPTURES;
const mime = {
	".html": "text/html",
	".css": "text/css",
	".js": "text/javascript",
	".json": "application/json",
	".yaml": "text/plain",
	".jpg": "image/jpeg",
};
const server = createServer(async (request, response) => {
	try {
		const uri = new URL(request.url, "http://127.0.0.1");
		const path = resolve(
			root,
			"." +
				decodeURIComponent(uri.pathname === "/" ? "/index.html" : uri.pathname),
		);
		if (!path.startsWith(root + sep)) return response.writeHead(403).end();
		const contents = await readFile(path);
		response
			.writeHead(200, {
				"Content-Type": mime[extname(path)] || "application/octet-stream",
			})
			.end(contents);
	} catch {
		response.writeHead(404).end();
	}
});

async function smoke(browser, fixture, viewport) {
	const mobile = viewport.width < 600;
	const context = await browser.newContext({
		viewport,
		isMobile: mobile,
		hasTouch: mobile,
		reducedMotion: "reduce",
		ignoreHTTPSErrors: true,
	});
	await context.addInitScript({
		content: fixture.replace(
			"onAuthStateChanged(callback) {",
			"onAuthStateChanged(callback) { window.applyWorkingFolderAuth = callback;",
		),
	});
	await context.addInitScript(() => {
		window.grecaptcha = {
			ready: (run) => run(),
			execute: async () => "working-folder-test-token",
		};
	});
	await context.route(
		/https:\/\/(?:www\.gstatic\.com\/firebasejs|www\.google\.com\/recaptcha|www\.instagram\.com\/embed)/,
		(route) => route.abort(),
	);
	await context.route(
		/https:\/\/[^/]*(formspree|firestore|firebaseapp)\./,
		(route) => route.abort(),
	);
	const page = await context.newPage();
	const errors = [];
	page.on("pageerror", (error) => errors.push(error));
	try {
		const index = `http://127.0.0.1:${server.address().port}/`;
		await page.goto(index, { waitUntil: "domcontentloaded" });
		await page
			.locator(".panel:not([inert]) h1")
			.filter({ hasText: /^About$/ })
			.waitFor({ state: "attached" });
		await page.waitForFunction(() => window.isAdminUser());
		assert.equal(await page.locator("[data-kal-site]").count(), 0);
		await page.evaluate(() => document.fonts.ready);
		await page.locator(".categories a[href='#build']").click();
		const book = page.locator("#note-book");
		await book.waitFor();
		assert.equal(await page.evaluate(() => innerWidth), viewport.width);
		const hire = page.locator(mobile ? ".phone-hire" : ".desktop-hire");
		assert(await hire.isVisible());
		assert.equal(
			await page.locator(mobile ? ".desktop-hire" : ".phone-hire").isVisible(),
			false,
		);
		const noteAction = await book.locator(".action").boundingBox();
		assert(
			noteAction &&
				noteAction.y >= 0 &&
				noteAction.y + noteAction.height <= viewport.height,
		);
		if (captures)
			await page.screenshot({
				path: resolve(captures, `build-${viewport.width}.jpg`),
				quality: 82,
			});
		await book.locator("button.action").click();
		assert.equal(await book.getAttribute("data-layer"), "1");
		await book.locator("button.action").click();
		assert.equal(await book.getAttribute("data-layer"), "2");
		assert.equal(
			await book.locator("a.action").getAttribute("target"),
			"_blank",
		);
		await page.locator(".categories a[href='#systems']").click();
		await page.locator(".categories a[href='#build']").click();
		assert.equal(await book.getAttribute("data-layer"), "2");
		await book.locator(".back").click();
		assert.equal(await book.getAttribute("data-layer"), "1");

		await hire.click();
		await page.locator("dialog[open] #contactForm").waitFor();
		assert.equal(new URL(page.url()).hash, "#hire");
		await page.keyboard.press("Escape");
		await page.locator("dialog[open]").waitFor({ state: "hidden" });
		assert.equal(
			await hire.evaluate((node) => document.activeElement === node),
			true,
		);
		assert.equal(await book.getAttribute("data-layer"), "1");
		await page.goForward();
		await page.locator("dialog[open] #contactForm").waitFor();
		await page.locator("[data-close]").click();
		await page.locator("dialog[open]").waitFor({ state: "hidden" });

		for (const [id, expected] of [
			["work", "Work & Notes"],
			["employers", "For employers"],
			["personal", "Personal"],
			["guide", "How to build an idea"],
		]) {
			await page.locator(`[data-route="${id}"]:visible`).first().click();
			await page.locator("dialog[open]").waitFor();
			assert.equal(
				await page.locator("#folder-sheet-title").textContent(),
				expected,
			);
			await page.locator("[data-close]").click();
			await page.locator("dialog[open]").waitFor({ state: "hidden" });
		}
		await page.locator(".categories a[href='#build']").click();
		await hire.click();
		await page.locator("[data-close]").evaluate((control) => {
			control.click();
			control.click();
		});
		await page.locator("dialog[open]").waitFor({ state: "hidden" });
		assert.equal(new URL(page.url()).hash, "#build");

		await page.locator("#loginButton").click();
		await page.getByRole("link", { name: "Edit portfolio content" }).click();
		await page.locator("dialog[open] .folder-editor").waitFor();
		await page.locator("[data-close]").click();
		await page.locator("dialog[open]").waitFor({ state: "hidden" });
		assert.equal(await page.locator(".folder-editor").count(), 0);
		await exerciseQuote(page, hire);
		const categories = [
			"about",
			"build",
			"security",
			"systems",
			"automation",
			"ai",
			"games",
			"writing",
		];
		const sheets = ["hire", "employers", "work", "personal", "guide"];
		for (const [ids, selector] of [
			[categories, ".panel:not([inert])"],
			[sheets, "dialog[open] [data-sheet]:not([hidden])"],
		]) {
			for (const id of ids) {
				await page.goto(`${index}#${id}`);
				await page.reload({ waitUntil: "domcontentloaded" });
				await page.locator(selector).waitFor();
				assert.equal(
					await page
						.locator(selector)
						.evaluate((node) => node.dataset.category || node.dataset.sheet),
					id,
				);
			}
		}
		await page.goto(`${index}index.html#/hire`);
		await page.locator("dialog[open] #contactForm").waitFor();
		await page.goto(`${index}hire.html`);
		await page.locator("dialog[open] #contactForm").waitFor();
		assert.equal(new URL(page.url()).hash, "#hire");
		await page.goto(`${index}index.html#portfolio`);
		await page.locator("dialog[open] #q").waitFor();
		for (const [fragment, selector] of [
			["contact", "#contactForm"],
			["gallery", "#personal-photos"],
			["quotes", "#quotesSection"],
			["links", "#linksSection"],
			["products", "[data-sheet=products]"],
		]) {
			await page.goto(`${index}#${fragment}`);
			await page.locator(`dialog[open] ${selector}`).waitFor();
		}
		await page.goto(`${index}#edit-content`);
		await page.locator("dialog[open] .folder-editor").waitFor();
		await page.evaluate(() => {
			window.testFailPostReads = true;
			window.applyWorkingFolderAuth({ uid: "fixture-public" });
		});
		await page.locator("dialog[open]").waitFor({ state: "hidden" });
		assert.equal(await page.locator(".folder-editor").count(), 0);
		await page
			.locator("#loginButton")
			.filter({ hasText: /^Login$/ })
			.waitFor();
		await page
			.locator(".panel:not([inert])")
			.getByText("Notes are currently unavailable.", { exact: false })
			.waitFor();
		await page.locator(mobile ? ".phone-hire" : ".desktop-hire").click();
		await page.locator("dialog[open] #contactForm").waitFor();

		await page.goto(`${index}#edit-services`);
		await page.reload({ waitUntil: "domcontentloaded" });
		await page.locator("dialog[open] #addServiceButton").click();
		await page
			.locator(".serviceEditor [name=title]")
			.fill("Draft service sample");
		await page.evaluate(() => {
			window.testFailPostReads = true;
			window.applyWorkingFolderAuth({ uid: "fixture-public" });
		});
		await page.locator("dialog[open]").waitFor({ state: "hidden" });
		assert.equal(await page.locator(".serviceEditor").count(), 0);
		assert.deepEqual(
			errors.map((error) => error.message),
			[],
		);
		console.log(
			viewport.width +
				"×" +
				viewport.height +
				": folder, note return, quote retry, and direct addresses passed.",
		);
	} finally {
		await context.close();
	}
}

async function exerciseQuote(page, hire) {
	await hire.click();
	const form = page.locator("#contactForm");
	await form.waitFor();
	await page.evaluate(() => {
		const original = window.fetch;
		window.folderQuoteCount = 0;
		window.fetch = (input, options) => {
			if (!String(input).startsWith("https://formspree.io/"))
				return original(input, options);
			window.folderQuoteCount++;
			return new Promise((resolve) => {
				window.finishFolderQuote = (status) =>
					resolve(new Response("{}", { status }));
			});
		};
	});
	const submit = form.locator("[type=submit]");
	const name = form.locator("#quoteName");
	const message = form.locator("#quoteMessage");
	await submit.click();
	assert.equal(await name.getAttribute("aria-invalid"), "true");
	assert.equal(await page.evaluate(() => window.folderQuoteCount), 0);
	await name.fill("Sample Client");
	await form.locator("#quoteEmail").fill("sample@example.com");
	await message.fill("I would like a book site.");
	await name.press("Enter");
	await page.waitForFunction(() => window.folderQuoteCount === 1);
	await name.press("Enter");
	await page.locator("[data-close]").click();
	await page.locator("dialog[open]").waitFor({ state: "hidden" });
	await hire.click();
	assert.equal(await page.evaluate(() => window.folderQuoteCount), 1);
	await page.evaluate(() => window.finishFolderQuote(429));
	await page.locator("#contactError").waitFor();
	assert.equal(await message.inputValue(), "I would like a book site.");
	await submit.click();
	await page.waitForFunction(() => window.folderQuoteCount === 2);
	await page.evaluate(() => window.finishFolderQuote(200));
	await page.locator("#quoteConfirmation").waitFor();
	await page.locator("[data-close]").click();
	await page.locator("dialog[open]").waitFor({ state: "hidden" });
	await page.locator('[data-route="personal"]:visible').click();
	await page
		.getByRole("link", { name: "Send feedback or request an update" })
		.click();
	await page.locator("dialog[open] [data-sheet=hire]:not([hidden])").waitFor();
}

async function checkKal(browser, fixture, viewport, mobile = false) {
	const context = await browser.newContext({
		viewport,
		isMobile: mobile,
		hasTouch: mobile,
		reducedMotion:
			mobile && viewport.width === 320 ? "reduce" : "no-preference",
	});
	await context.addInitScript({
		content: fixture.replace(
			'callback({ email: "jmjrice94@gmail.com", uid: "browser-test-admin" })',
			'callback({ uid: "kal-preview-visitor" })',
		),
	});
	await context.route(
		/https:\/\/(?:www\.gstatic\.com\/firebasejs|www\.google\.com\/recaptcha|www\.instagram\.com\/embed)/,
		(route) => route.abort(),
	);
	const page = await context.newPage();
	page.setDefaultTimeout(6500);
	const visit = `http://127.0.0.1:${server.address().port}/`;
	try {
		await page.goto(visit, { waitUntil: "domcontentloaded" });
		assert.equal(
			await page.locator('script[defer][src="/assets/ai-helpers.js"]').count(),
			1,
		);
		const host = page.locator("[data-kal-site]");
		const open = page.getByRole("button", { name: "Open Kal", exact: true });
		await open.waitFor();
		assert.equal(await host.count(), 1);
		assert.deepEqual(
			await page.evaluate(() =>
				window.AIHelpers.mount()
					.listStops()
					.map(({ id }) => id),
			),
			["build", "work", "hire"],
		);
		const hire = page.locator(".hire:visible");
		const activate = async (control) =>
			mobile ? control.tap() : control.click();
		const tab = (name) => host.getByRole("tab", { name, exact: true });
		const button = (name) => host.getByRole("button", { name, exact: true });
		const capture = async (state) => {
			if (captures)
				await page.screenshot({
					path: resolve(captures, `kal-${viewport.width}-${state}.png`),
					scale: "css",
				});
		};
		await page.evaluate(() => document.fonts.ready);
		await capture("home");
		for (const control of [
			hire,
			page.locator(".guide > a"),
			page.locator("#loginButton"),
			page.locator(".destinations a[href='#personal']"),
		]) {
			const hit = await control.evaluate((node) => {
				const { left, top, width, height } = node.getBoundingClientRect();
				const actual = document.elementFromPoint(
					left + width / 2,
					top + height / 2,
				);
				const widget = document.querySelector("[data-kal-site]");
				const avatar = widget.shadowRoot.querySelector(".kal-avatar");
				return {
					clickable: node.contains(actual),
					actual: actual?.outerHTML.slice(0, 95),
					x: left,
					y: top,
					width,
					avatar: avatar.getBoundingClientRect().toJSON(),
					padding: getComputedStyle(document.querySelector(".guide"))
						.paddingRight,
				};
			});
			assert.ok(
				hit.clickable,
				`Kal's idle launcher leaves ${await control.textContent()} clickable: ${JSON.stringify(hit)}`,
			);
		}
		await activate(hire);
		await page.locator("dialog[open] #quoteName").waitFor();
		await host.waitFor({ state: "detached" });
		await page.locator("#quoteMessage").fill("Kal privacy canary 3eb741");
		await page.keyboard.press("Escape");
		await open.waitFor();
		assert.ok(
			await hire.evaluate((control) => control === document.activeElement),
		);
		await activate(page.locator(".categories a[href='#build']"));
		await page.locator("#note-book").waitFor();
		assert.deepEqual(
			await page.evaluate(() =>
				window.AIHelpers.mount()
					.listStops()
					.map(({ id }) => id),
			),
			["build", "work", "hire"],
		);
		await activate(page.locator("#loginButton"));
		await page.locator("#loginModal.show").waitFor();
		await host.waitFor({ state: "detached" });
		await activate(page.locator("#loginCancel"));
		await open.waitFor();

		if (mobile) await activate(open);
		else {
			await open.focus();
			await page.keyboard.press("Enter");
		}
		await activate(button("Start review"));
		const orb = viewport.width === 320;
		for (const [id, selector] of [
			["build", ".categories a[href='#build']"],
			["work", ".destinations a[href='#work']"],
			["hire", ".hire:visible"],
		]) {
			assert.ok(
				await page.evaluate((id) => window.AIHelpers.mount().goTo(id), id),
			);
			const target = page
				.locator(selector)
				.and(page.locator("[data-kal-target]"));
			await target.waitFor();
			const outline = host.locator(".kal-outline:not([hidden])");
			await outline.waitFor({ state: "attached" });
			assert.ok(
				await target.evaluate((element) => {
					const bounds = element.getBoundingClientRect();
					const shadow = document.querySelector("[data-kal-site]").shadowRoot;
					const highlight = shadow
						.querySelector(".kal-outline")
						.getBoundingClientRect();
					const panel = shadow
						.querySelector(".kal-bubble")
						.getBoundingClientRect();
					return (
						highlight.left >= bounds.left - 1 &&
						highlight.right <= bounds.right + 1 &&
						highlight.top >= bounds.top - 1 &&
						highlight.bottom <= bounds.bottom + 1 &&
						(panel.right <= highlight.left + 1 ||
							panel.left >= highlight.right - 1 ||
							panel.bottom <= highlight.top + 1 ||
							panel.top >= highlight.bottom - 1)
					);
				}),
				`The ${id} highlight stays inside the native control and clear of the panel`,
			);
			if (mobile && !orb && id === "hire") {
				// The original art uses its highlight when there is no clear arm pose.
				await capture("guide");
				continue;
			}
			const dot = host.locator(".kal-focus-dot:not([hidden])");
			await dot.waitFor({ state: "attached" });
			assert.ok(
				await target.evaluate((element) => {
					const bounds = element.getBoundingClientRect();
					const shadow = document.querySelector("[data-kal-site]").shadowRoot;
					const dot = shadow.querySelector(".kal-focus-dot");
					const x = Number(dot.getAttribute("cx"));
					const y = Number(dot.getAttribute("cy"));
					return (
						x >= bounds.left &&
						x <= bounds.right &&
						y >= bounds.top &&
						y <= bounds.bottom
					);
				}),
				`Kal's pointer lands inside the ${id} control`,
			);
			if (!orb) {
				const beam = host.locator(".kal-beam:not([hidden])");
				await beam.waitFor({ state: "attached" });
				assert.ok(
					await beam.evaluate((line) => {
						const dot = line.parentElement.querySelector(".kal-focus-dot");
						return (
							line.getAttribute("x2") === dot.getAttribute("cx") &&
							line.getAttribute("y2") === dot.getAttribute("cy")
						);
					}),
				);
			}
			if (id === "hire") await capture("guide");
		}

		// Tiny-screen guiding peeks out of the modal. Open the tools again to ask.
		if (orb) await activate(host.locator(".kal-avatar"));
		const picker = host.getByRole("combobox", {
			name: "Kal tools",
			exact: true,
		});
		if (await picker.isVisible()) await picker.selectOption("chat");
		else await activate(tab("Chat"));
		const ask = host.getByRole("textbox", { name: "Ask about this page" });
		const log = host.getByRole("log");
		await ask.fill("How do I request a quote?");
		await ask.press("Enter");
		await log
			.getByText(/Use Hire me to tell me what you need help with/)
			.waitFor();
		await ask.fill("Kal privacy canary 3eb741");
		await ask.press("Enter");
		await log
			.getByText(/no .*excerpt|couldn't find|didn't find|couldn’t find/i)
			.waitFor();
		if (!mobile) {
			await activate(tab("Helpers"));
			await activate(button("Saved pins and notes"));
			const pending = page.waitForEvent("download");
			await activate(button("Download annotated page"));
			const exported = await readFile(await (await pending).path(), "utf8");
			assert.match(exported, /Work &amp; Notes/);
			assert.doesNotMatch(
				exported,
				/3eb741|quoteMessage|contactForm|loginForm/,
			);
			let releaseAsset;
			const held = new Promise((resolve) => {
				releaseAsset = resolve;
			});
			await page.route("**/assets/ai-helpers.js", async (route) => {
				await held;
				await route.abort();
			});
			try {
				await page.goto(visit, { waitUntil: "commit" });
				await page
					.locator("body.loaded .panel:not([inert]) h1")
					.filter({ hasText: /^About$/ })
					.waitFor();
				await activate(hire);
				await page.locator("dialog[open] #quoteName").waitFor();
			} finally {
				releaseAsset();
			}
			await page.waitForLoadState("domcontentloaded");
			assert.equal(await host.count(), 0);
		}
		console.log(
			`Kal ${viewport.width}×${viewport.height}: public targets, local excerpts and native controls passed`,
		);
	} finally {
		await context.close();
	}
}

(async () => {
	if (captures) await mkdir(captures, { recursive: true });
	const source = await readFile(
		resolve(root, "tests/single-page-browser-test.html"),
		"utf8",
	);
	const fixture = [...source.matchAll(/<script>([\s\S]*?)<\/script>/g)].find(
		(match) => match[1].includes("const testPost"),
	)?.[1];
	assert(fixture, "The incumbent browser double is required");
	await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
	const browser = await chromium.launch();
	try {
		await checkKal(browser, fixture, { width: 1440, height: 900 });
		for (const viewport of [
			{ width: 1440, height: 900 },
			{ width: 390, height: 844 },
			{ width: 375, height: 667 },
		]) {
			await smoke(browser, fixture, viewport);
		}
		const phoneBrowser = await webkit.launch();
		try {
			await checkKal(phoneBrowser, fixture, { width: 390, height: 664 }, true);
			await checkKal(phoneBrowser, fixture, { width: 320, height: 568 }, true);
		} finally {
			await phoneBrowser.close();
		}
	} finally {
		await browser.close();
		await new Promise((resolve) => server.close(resolve));
	}
})().catch((error) => {
	console.error(error);
	server.close();
	process.exitCode = 1;
});
