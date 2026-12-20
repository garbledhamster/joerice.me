import {
	closeModal,
	getCurrentModal,
	initModals,
} from "../components/modal.js";
import { getSocialLinksTemplate } from "../components/profile.js";
import { createElement } from "../core/dom.js";
import {
	getContactTemplate,
	initContact,
	prepareQuoteInquiry,
} from "../pages/contact.js?v=services1";
import { getGalleryTemplate, initGallery } from "../pages/gallery.js";
import { getLinksTemplate } from "../pages/links.js";
import {
	getPortfolioTemplate,
	initPortfolio,
	portfolioResultPosition,
	selectLinkedPortfolioPost,
} from "../pages/portfolio.js";
import { getProductsTemplate, initProducts } from "../pages/products.js";
import { getQuotesTemplate, initQuotes } from "../pages/quotes.js";
import {
	getServices,
	loadServices,
	resetPublishedServiceVisibility,
	selectService,
} from "../services/catalog.js";
import { employers, guide } from "./contents.js";
import { mountPortfolioTour } from "./kal-tour.js?v=owl-player";
import { mountFolderMotion } from "./motion.js";
import { createNote } from "./notes.js?v=services2";
import { startingCatalog } from "./starting-catalog.js?v=services2";
import {
	folderTemplate,
	owlStoryCard,
	setupTabs,
} from "./template.js?v=owl-player";

const titles = {
	hire: "Hire me",
	employers: "For employers",
	work: "Work & Notes",
	personal: "Personal",
	guide: "How to build an idea",
	products: "Books and tools",
};
const quoteServices = new Map(
	startingCatalog.flatMap(({ notes }) =>
		notes
			.filter(({ front }) => front)
			.map(({ id, title }) => [`hire/${id}`, title]),
	),
);
const retiredRoutes = new Set(["loginModal", "edit-services", "edit-content"]);
const legacyAddresses = {
	contact: { id: "hire" },
	portfolio: { id: "work" },
	blog: { id: "work" },
	services: { id: "build" },
	gallery: { id: "personal", anchor: "personal-photos" },
	quotes: { id: "personal", anchor: "quotesSection" },
	links: { id: "personal", anchor: "linksSection" },
};

function element(tag, attributes, text) {
	return createElement(tag, attributes, text === undefined ? [] : [text]);
}

function setupOwlPlayer(root) {
	const player = root.querySelector("#owl-player");
	const film = player.querySelector("video");
	for (const link of root.querySelectorAll('[aria-controls="owl-player"]')) {
		link.addEventListener("click", (event) => {
			if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
				return;
			event.preventDefault();
			player.showModal();
			player.scrollTop = 0;
			// Start during the user gesture. Native controls remain available if blocked.
			film.play().catch(() => {});
		});
	}
	player
		.querySelector(".sheet-close")
		.addEventListener("click", () => player.close());
	player.addEventListener("click", (event) => {
		if (event.target === player) player.close();
	});
	player.addEventListener("close", () => {
		film.pause();
		film.currentTime = 0;
	});
}

export function mountWorkingFolder(root) {
	const personal = `
		<div id="personal-photos">
			<img class="personal-portrait" src="assets/images/pictures/joe-v4-smile.webp" width="140" height="140" alt="Portrait of Joe Rice">
			${getGalleryTemplate()}
		</div>
		${getQuotesTemplate({ readOnly: true })}
		${getLinksTemplate()}
		<h2>Profiles</h2>
		${getSocialLinksTemplate({ labels: ["Instagram", "GitHub", "Etsy"] })}
		<a class="action" href="#hire" data-route="hire" data-feedback-entry>Send feedback or request an update</a>
	`;
	root.innerHTML = folderTemplate({
		categories: startingCatalog,
		quote: getContactTemplate({ sheet: true }),
		work:
			getPortfolioTemplate({ folder: true }) +
			`<a class="action" href="#hire" data-route="hire">Ask about this work</a>`,
		products: getProductsTemplate(),
		personal,
		employers,
		guide,
	});

	const phone = matchMedia("(max-width: 720px)");
	const nav = root.querySelector(".categories");
	const picker = root.querySelector("#folder-category");
	const board = root.querySelector(".whiteboard");
	const track = root.querySelector(".track");
	const sheet = root.querySelector(".route-sheet");
	const motion = mountFolderMotion(root, sheet, () => closeSheet(true));
	const heading = sheet.querySelector("#folder-sheet-title");
	const close = sheet.querySelector("[data-close]");
	const layers = new Map();
	const sheetPanels = Array.from(sheet.querySelectorAll("[data-sheet]"));
	const categoryIds = new Set(startingCatalog.map((category) => category.id));
	let activeCategory = "about";
	let displayedCategory;
	let activeRoute;
	let opener;
	let closingSheet = false;
	let openerKey = 0;
	const routeOpeners = new Map();
	let personalStarted = false;
	let productsStarted = false;
	let workResultsReturn;

	function renderCatalog() {
		const panels = startingCatalog.map((category) => {
			const panel = element("section", {
				className: "panel",
				"data-category": category.id,
				"aria-labelledby": `folder-heading-${category.id}`,
			});
			const intro = element("header", { className: "intro" });
			const lead = element("div", {});
			lead.append(
				element(
					"h1",
					{ id: `folder-heading-${category.id}`, tabIndex: -1 },
					category.name,
				),
				element("p", {}, category.intro),
			);
			intro.append(lead);
			if (category.mission) {
				lead.insertAdjacentHTML("beforeend", owlStoryCard);
				const mission = element("section", {
					className: "mission-note",
					"aria-labelledby": "folder-mission-title",
				});
				const details = element("details", {});
				details.append(
					element("summary", {}, "Where AI fits"),
					element("p", {}, category.mission.ai),
				);
				mission.append(
					element("h2", { id: "folder-mission-title" }, "My mission"),
					element("p", {}, category.mission.statement),
					details,
				);
				intro.append(mission);
			}
			if (category.handoff) {
				const aside = element("aside", { className: "handoff" });
				aside.append(
					element("strong", {}, category.handoff.title),
					element("p", {}, category.handoff.text),
				);
				intro.append(aside);
			}
			const isAbout = category.id === "about";
			const notes = element("div", {
				className: isAbout ? "notes about-notes" : "notes",
			});
			if (isAbout) {
				for (const destination of startingCatalog.filter(
					({ about }) => about,
				)) {
					const titleId = `about-card-title-${destination.id}`;
					const summaryId = `about-card-summary-${destination.id}`;
					const card = element("a", {
						className: "note about-card",
						href: `#${destination.id}`,
						"aria-labelledby": titleId,
						"aria-describedby": summaryId,
					});
					const face = element("div", { className: "face", "data-layer": "0" });
					const copy = element("div", { className: "note-copy" });
					copy.append(
						element("h2", { id: titleId }, destination.name),
						element("p", { id: summaryId }, destination.about),
					);
					face.append(
						copy,
						element(
							"span",
							{ className: "about-arrow", "aria-hidden": "true" },
							"→",
						),
					);
					card.append(face);
					notes.append(card);
				}
			} else {
				for (const note of category.notes)
					notes.append(createNote(note, layers, inquire));
			}
			panel.append(intro, notes);
			return panel;
		});
		track.append(...panels);
		return panels;
	}

	const panels = renderCatalog();
	setupOwlPlayer(root);
	const tabs = setupTabs(root);

	function inquire(control, note) {
		const service = getServices().find(
			(entry) => entry.id === note.serviceId && entry.available,
		);
		if (service) selectService(service.id, true);
		navigate("hire", undefined, control);
	}

	function selectCategory(id) {
		const index = panels.findIndex((panel) => panel.dataset.category === id);
		if (index < 0) return;
		activeCategory = id;
		picker.value = id;
		const currentLink = nav.querySelector(`[href="#${id}"]`);
		tabs.select(nav, currentLink);
		const showPanel = () => {
			const departing = panels.find(
				(panel) =>
					panel.dataset.category !== id &&
					panel.contains(document.activeElement),
			);
			if (departing)
				(phone.matches
					? picker
					: tabs.visibleControl(currentLink.closest(".folder-tab"))
				).focus({ preventScroll: true });
			panels.forEach((panel, position) => {
				panel.inert = position !== index;
			});
			displayedCategory = id;
		};
		if (motion && displayedCategory && displayedCategory !== id) {
			motion.openFolder(displayedCategory, id, showPanel);
		} else if (!motion?.folderIsHeadingTo(id)) {
			motion?.cancelFolder();
			showPanel();
		}
	}

	function openRoute(id, anchor, quoteService) {
		const inquiryChanged = id === "hire" && prepareQuoteInquiry(quoteService);
		if (id === activeRoute && sheet.open && !anchor && !inquiryChanged) return;
		motion?.beforeRoute(id);
		const legacyModal = getCurrentModal();
		if (legacyModal) closeModal(legacyModal);
		activeRoute = id;
		heading.textContent = titles[id];
		for (const panel of sheetPanels) panel.hidden = panel.dataset.sheet !== id;
		for (const rail of root.querySelectorAll(".destinations, .guide"))
			tabs.select(rail, rail.querySelector(`[data-route="${id}"]`));
		sheet.dataset.route = id;
		if (!sheet.open) {
			if (!motion?.open(id)) {
				sheet.showModal();
				sheet.animate(
					[
						{ transform: "translateY(24px) scale(0.98)", opacity: 0.6 },
						{ transform: "none", opacity: 1 },
					],
					{ duration: 260, easing: "cubic-bezier(0.18, 0.75, 0.28, 1)" },
				);
			}
		}
		if (id === "products" && !productsStarted) {
			productsStarted = true;
			initProducts();
		}
		if (id === "personal" && !personalStarted) {
			personalStarted = true;
			initGallery();
			initQuotes();
		}
		sheet.scrollTop = 0;
		heading.focus({ preventScroll: true });
		if (anchor)
			root.querySelector(`#${anchor}`)?.scrollIntoView({ block: "start" });
	}

	function syncLocation() {
		queueMicrotask(() => motion?.endSync());
		motion?.cancel();
		const hash = location.hash.slice(1);
		const raw = hash.replace(/^\//, "");
		const legacy = legacyAddresses[raw];
		const postKey = raw.startsWith("work/") ? raw.slice(5) : "";
		const quoteService = quoteServices.get(raw);
		const id = postKey ? "work" : quoteService ? "hire" : legacy?.id || raw;
		if (legacy || hash !== raw) {
			history.replaceState(
				{ ...history.state, folderAnchor: legacy?.anchor },
				"",
				`#${legacy ? id : raw}`,
			);
		}
		if (Object.hasOwn(titles, id)) {
			motion?.finishFolder();
			if (categoryIds.has(history.state?.folderCategory))
				selectCategory(history.state.folderCategory);
			opener = routeOpeners.get(history.state?.folderOpener) || opener;
			openRoute(id, history.state?.folderAnchor, quoteService);
			selectLinkedPortfolioPost(postKey);
			if (id !== "work") workResultsReturn = undefined;
			if (!postKey && id === "work" && workResultsReturn) {
				const { control, scrollTop } = workResultsReturn;
				workResultsReturn = undefined;
				(control.isConnected ? control : root.querySelector("#q")).focus({
					preventScroll: true,
				});
				sheet.scrollTop = scrollTop;
			}
			return;
		}
		selectLinkedPortfolioPost("");
		workResultsReturn = undefined;
		const boardOnly = raw === "whiteboard" || retiredRoutes.has(raw);
		if (retiredRoutes.has(raw))
			history.replaceState(null, "", `#${activeCategory}`);
		const closedRoute = activeRoute;
		for (const rail of root.querySelectorAll(".destinations, .guide"))
			tabs.select(rail);
		activeRoute = undefined;
		closingSheet = false;
		selectCategory(
			categoryIds.has(id) ? id : boardOnly ? activeCategory : "about",
		);
		if (sheet.open) {
			const legacyModal = getCurrentModal();
			if (legacyModal) closeModal(legacyModal);
			sheet.close();
			const routeControls = [
				...root.querySelectorAll(`[data-route="${closedRoute}"]`),
			];
			const returnTarget =
				[
					opener,
					...routeControls.flatMap((control) => {
						const tab = control.closest(".folder-tab");
						return tab ? [control, tabs.visibleControl(tab)] : [control];
					}),
					phone.matches
						? picker
						: tabs.visibleControl(
								nav.querySelector(".folder-tab[data-current]"),
							),
				].find(
					(control) =>
						control?.isConnected &&
						!control.closest("[inert]") &&
						control.getClientRects().length,
				) || board;
			returnTarget.focus({ preventScroll: true });
			opener = undefined;
		}
	}

	function navigate(
		id,
		replace = Boolean(activeRoute) && !categoryIds.has(id),
		quoteControl,
	) {
		motion?.cancel();
		const sameHash = location.hash === `#${id}`;
		if (sameHash && !quoteControl) {
			syncLocation();
			return;
		}
		const category = categoryIds.has(id);
		if (
			category &&
			!replace &&
			activeRoute &&
			id === activeCategory &&
			history.state?.folderRouteFromBoard
		) {
			history.back();
			return;
		}
		const fromBoard = replace
			? Boolean(history.state?.folderRouteFromBoard)
			: !activeRoute;
		let source = history.state?.folderOpener;
		if (!category && (quoteControl || (!replace && opener))) {
			source = ++openerKey;
			routeOpeners.set(source, quoteControl || opener);
		}
		const state = category
			? null
			: {
					folderRouteFromBoard: fromBoard,
					folderCategory: activeCategory,
					folderOpener: source,
				};
		if (replace || sameHash) history.replaceState(state, "", `#${id}`);
		else history.pushState(state, "", `#${id}`);
		syncLocation();
	}

	function navigateFromTab(id, control) {
		const quoteControl = id === "hire" ? control : undefined;
		if (motion && activeRoute && motion.handles(activeRoute) && sheet.open) {
			const destination = control?.closest(".folder-tab");
			const visible = destination ? tabs.visibleControl(destination) : control;
			// Capture the destination before a compact tab closes its disclosure.
			const targetRect = visible?.getBoundingClientRect();
			motion.refold(activeRoute, () => {
				if (sheet.contains(document.activeElement))
					visible?.focus({ preventScroll: true });
				sheet.close();
				motion.cancel();
				motion.setSource(id, targetRect);
				navigate(id, undefined, quoteControl);
			});
			return;
		}
		navigate(id, undefined, quoteControl);
	}

	function closeSheet(keepClipped = false) {
		if (keepClipped !== true) motion?.cancel();
		if (closingSheet || !sheet.open) return;
		closingSheet = true;
		if (history.state?.folderRouteFromBoard) history.back();
		else navigate(activeCategory, true);
	}

	function isBackdrop(event) {
		if (event.target !== sheet) return false;
		const { left, right, top, bottom } = sheet.getBoundingClientRect();
		return (
			event.clientX < left ||
			event.clientX >= right ||
			event.clientY < top ||
			event.clientY >= bottom
		);
	}

	for (const { id, name } of startingCatalog) {
		picker.append(element("option", { value: id }, name));
	}
	root.addEventListener("click", (event) => {
		const link = event.target.closest("a[href^='#']");
		if (
			!link ||
			event.defaultPrevented ||
			event.metaKey ||
			event.ctrlKey ||
			event.shiftKey ||
			event.altKey
		)
			return;
		const fragment = link.getAttribute("href").slice(1);
		if (fragment.startsWith("work/")) {
			event.preventDefault();
			if (activeRoute === "work") {
				const accordion = link.closest(".postAccordion");
				const control = accordion?.querySelector(".postTitleButton");
				if (control)
					workResultsReturn = {
						control,
						scrollTop: portfolioResultPosition(accordion) ?? sheet.scrollTop,
					};
			} else if (!activeRoute) opener = link;
			navigate(fragment);
			sheet.scrollTop = 0;
			return;
		}
		if (link.hasAttribute("data-return-to-results") && !workResultsReturn)
			workResultsReturn = { control: root.querySelector("#q"), scrollTop: 0 };
		const serviceQuote = quoteServices.has(fragment);
		const id = serviceQuote
			? "hire"
			: (legacyAddresses[fragment]?.id ?? fragment);
		if (id === "whiteboard") {
			event.preventDefault();
			board.focus();
			return;
		}

		if (!categoryIds.has(id) && !Object.hasOwn(titles, id)) return;
		event.preventDefault();
		if (!activeRoute && Object.hasOwn(titles, id)) opener = link;
		if (categoryIds.has(id) || link.closest(".destinations"))
			tabs.collapseFrom(link);
		if (
			link.hasAttribute("data-feedback-entry") &&
			root.querySelector("#quoteConfirmation:not([hidden])")
		) {
			root.querySelector("#restartQuote").click();
		}
		if (link.closest(".categories, .destinations, .guide"))
			navigateFromTab(id, link);
		else
			navigate(
				serviceQuote ? fragment : id,
				undefined,
				id === "hire" ? link : undefined,
			);
		if (link.classList.contains("about-card")) {
			const destination = panels.find((panel) => panel.dataset.category === id);
			if (destination) {
				destination.scrollTop = 0;
				destination.querySelector("h1").focus({ preventScroll: true });
			}
		}
	});
	picker.addEventListener("change", () => {
		const id = picker.value;
		if (activeRoute && motion?.handles(activeRoute))
			picker.value = activeCategory;
		navigateFromTab(id, picker);
	});
	function requestCloseSheet() {
		if (closingSheet || !sheet.open) return;
		if (!motion.refold(activeRoute, () => closeSheet(true))) closeSheet();
	}
	close.addEventListener("click", requestCloseSheet);
	// A nonmodal paper has no backdrop: only a complete primary pointer click
	// on blank space outside it should dismiss it. Controls keep their own action.
	const interactiveOutside =
		'a, button, input, select, textarea, label, form, dialog, summary, details, iframe, object, embed, audio, video, [contenteditable]:not([contenteditable="false"]), [tabindex], [role], [popover], [onclick], [draggable="true"], .tab-rail, .guide, .destinations, .kal-helper';
	let outsidePointer;
	function isBlankOutside(event) {
		const target = document.elementFromPoint(event.clientX, event.clientY);
		const rect = sheet.getBoundingClientRect();
		return (
			target &&
			!target.closest(interactiveOutside) &&
			!target.shadowRoot &&
			!getCurrentModal() &&
			(event.clientX < rect.left ||
				event.clientX >= rect.right ||
				event.clientY < rect.top ||
				event.clientY >= rect.bottom) &&
			!document.querySelector("dialog[open]:not(.route-sheet), :popover-open")
		);
	}
	document.addEventListener("pointerdown", (event) => {
		outsidePointer =
			sheet.open &&
			sheet.classList.contains("folder-motion-window") &&
			event.isPrimary &&
			event.button === 0 &&
			isBlankOutside(event)
				? { id: event.pointerId, route: activeRoute, endedOutside: false }
				: undefined;
	});
	document.addEventListener("pointerup", (event) => {
		if (outsidePointer?.id === event.pointerId)
			outsidePointer.endedOutside = isBlankOutside(event);
	});
	document.addEventListener("pointercancel", () => {
		outsidePointer = undefined;
	});
	document.addEventListener("click", (event) => {
		const started = outsidePointer;
		outsidePointer = undefined;
		if (
			started?.endedOutside &&
			event.detail > 0 &&
			event.button === 0 &&
			started.route === activeRoute &&
			sheet.open &&
			isBlankOutside(event)
		)
			requestCloseSheet();
	});
	let startedOnBackdrop = false;
	sheet.addEventListener("pointerdown", (event) => {
		startedOnBackdrop = isBackdrop(event);
	});
	sheet.addEventListener("pointercancel", () => {
		startedOnBackdrop = false;
	});
	sheet.addEventListener("click", (event) => {
		if (startedOnBackdrop && isBackdrop(event)) closeSheet();
		startedOnBackdrop = false;
	});
	sheet.addEventListener("keydown", (event) => {
		const modal = getCurrentModal();
		if (modal && event.key === "Escape") {
			event.preventDefault();
			event.stopPropagation();
			closeModal(modal);
			heading.focus({ preventScroll: true });
		} else if (event.key === "Escape" && motion.handles(activeRoute)) {
			event.preventDefault();
			requestCloseSheet();
		}
	});
	sheet.addEventListener("cancel", (event) => {
		event.preventDefault();
		closeSheet();
	});
	window.addEventListener("popstate", syncLocation);
	window.addEventListener("hashchange", syncLocation);
	initModals();
	resetPublishedServiceVisibility();
	void loadServices().catch(() => {
		// The service catalog retains its unavailable state when a read fails.
	});
	initContact();
	window.addEventListener("open-related-post", () => {
		if (activeRoute !== "work") navigate("work");
	});
	initPortfolio();
	syncLocation();
	document.body.classList.add("loaded");
	mountPortfolioTour(root);
}
