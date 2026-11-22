import { isAdminUser, onAuthStateChange } from "../services/auth.js";

export function initFolderGuide(root, sheet, phone) {
	const script = document.getElementById("aiHelpersScript");
	if (!script) return;

	const folder = root.querySelector(".folder");
	const login = root.querySelector("#loginModal");
	let guide;

	function unmount() {
		guide?.destroy();
		guide = undefined;
	}

	function sync() {
		if (sheet.open || login.classList.contains("show") || isAdminUser()) {
			unmount();
			return;
		}
		guide ??= window.AIHelpers?.mount({
			root: folder,
			stops: [
				{
					id: "build",
					title: "Find a service",
					target: folder.querySelector('.categories a[href="#build"]'),
				},
				{
					id: "work",
					title: "Work & Notes",
					target: folder.querySelector('.destinations a[href="#work"]'),
				},
				{
					id: "hire",
					title: "Request a quote",
					target: folder.querySelector(
						phone.matches ? ".phone-hire" : ".desktop-hire",
					),
				},
			],
		});
	}

	// The guide is outside the site's modal focus order. Give the native sheets
	// the entire viewport and restore the launcher when visitors return.
	const observer = new MutationObserver(sync);
	observer.observe(sheet, { attributeFilter: ["open"] });
	observer.observe(login, { attributeFilter: ["class"] });
	phone.addEventListener("change", () => {
		unmount();
		sync();
	});
	script.addEventListener("load", sync, { once: true });
	onAuthStateChange(sync);
}
