/** Motion for folder sections and destination papers. */
export function mountFolderMotion(root, sheet, closeRoute) {
	const routes = new Set(["hire", "employers", "work", "personal", "guide"]);
	const board = root.querySelector(".whiteboard");
	let source;
	let windowAnimation;
	let closing = false;
	let pendingReturn;
	let folderTransition;
	const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
	let playing = true;
	let skipping = false;
	const playback = document.createElement("button");
	playback.type = "button";
	playback.className = "folder-motion-playback";
	root.querySelector(".masthead").append(playback);
	function updatePlayback() {
		playback.setAttribute(
			"aria-label",
			playing ? "Pause animations" : "Play animations",
		);
		playback.title = playing ? "Pause animations" : "Play animations";
		playback.innerHTML = playing
			? '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M6 4h4v16H6zM14 4h4v16h-4z"/></svg>'
			: '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M7 4v16l13-8z"/></svg>';
	}
	updatePlayback();
	playback.addEventListener("click", () => {
		playing = !playing;
		updatePlayback();
		for (const animation of [windowAnimation, folderTransition?.animation]) {
			if (animation) playing ? animation.play() : animation.pause();
		}
	});
	function settlePending() {
		const action = pendingReturn;
		const hadReturn = Boolean(action);
		skipping = true;
		cancelWindowAnimation();
		action?.();
		if (folderTransition) {
			const transition = folderTransition;
			folderTransition = undefined;
			transition.animation?.cancel();
			for (const cover of transition.covers) cover.remove();
			transition.layer?.remove();
			board.classList.remove("folder-motion-depth-turn");
			if (!transition.committed) transition.showPanel();
		}
		if (!hadReturn) skipping = false;
	}
	// Consume only the pointer click that skips a motion already in progress.
	document.addEventListener(
		"click",
		(event) => {
			if (
				!(windowAnimation || folderTransition || closing) ||
				event.detail === 0 ||
				event.button !== 0 ||
				event.metaKey ||
				event.ctrlKey ||
				event.altKey ||
				event.shiftKey ||
				playback.contains(event.target)
			)
				return;
			event.preventDefault();
			event.stopImmediatePropagation();
			settlePending();
		},
		true,
	);
	reducedMotion.addEventListener("change", () => {
		if (
			reducedMotion.matches &&
			(windowAnimation || folderTransition || closing)
		)
			settlePending();
	});
	function cancelWindowAnimation() {
		closing = false;
		delete sheet.dataset.motionPhase;
		pendingReturn = undefined;
		const animation = windowAnimation;
		windowAnimation = undefined;
		animation?.cancel();
	}
	function shape(rect, id) {
		const w = sheet.getBoundingClientRect();
		const transpose = id === "guide";
		const point = (x, y) => (transpose ? `${y}px ${x}px` : `${x}px ${y}px`);
		const width = transpose ? w.height : w.width,
			height = transpose ? w.width : w.height;
		const x = transpose ? rect.top - w.top : rect.left - w.left;
		const y = transpose ? rect.left - w.left : rect.top - w.top;
		const x2 = transpose ? rect.bottom - w.top : rect.right - w.left;
		const y2 = transpose ? rect.right - w.left : rect.bottom - w.top;
		const midX = width * 0.68,
			midY = (y + y2) / 2;
		const polygon = (...points) =>
			`polygon(${points.map(([px, py]) => point(px, py)).join(", ")})`;
		return {
			start: polygon([x, y], [x2, y], [x2, y2], [x, y2], [x, y2], [x, y]),
			pinch: polygon(
				[0, 0],
				[midX, midY - 18],
				[x2, y],
				[x2, y2],
				[midX, midY + 18],
				[0, height],
			),
			end: polygon(
				[0, 0],
				[width, 0],
				[width, 0],
				[width, height],
				[width, height],
				[0, height],
			),
		};
	}
	function refold(id, done) {
		if (
			!sheet.open ||
			!sheet.classList.contains("folder-motion-window") ||
			sheet.dataset.route !== id
		)
			return false;
		pendingReturn = done;
		if (closing) return true;
		const tab = root
			.querySelector(
				`.destinations [data-route="${id}"], .guide [data-route="${id}"]`,
			)
			?.closest(".folder-tab");
		const control = tab?.querySelector(
			tab.parentElement.hasAttribute("data-compact")
				? ".tab-toggle"
				: ".tab-link",
		);
		const finish = () => {
			const action = pendingReturn;
			pendingReturn = undefined;
			closing = false;
			const animation = windowAnimation;
			windowAnimation = undefined;
			animation?.cancel();
			delete sheet.dataset.motionPhase;
			action?.();
		};
		closing = true;
		if (
			reducedMotion.matches ||
			skipping ||
			!sheet.animate ||
			!control?.getClientRects().length
		) {
			finish();
			return true;
		}
		const current = getComputedStyle(sheet).clipPath;
		const { start, pinch, end } = shape(control.getBoundingClientRect(), id);
		const prior = windowAnimation;
		const progress = prior
			? Math.max(0, Math.min(1, Number(prior.currentTime) / 650))
			: 1;
		windowAnimation = undefined;
		prior?.cancel();
		try {
			const frames = [{ clipPath: current === "none" ? end : current }];
			if (progress > 0.48) frames.push({ clipPath: pinch, offset: 0.52 });
			frames.push({ clipPath: start });
			const animation = sheet.animate(frames, {
				duration: Math.max(80, 650 * progress),
				easing: "cubic-bezier(.4,0,.55,1)",
				fill: "forwards",
			});
			windowAnimation = animation;
			if (!playing) animation.pause();
			sheet.dataset.motionPhase = "paper-return";
			animation.finished.then(
				() => {
					if (windowAnimation !== animation || !closing) return;
					finish();
				},
				() => {},
			);
		} catch {
			finish();
		}
		return true;
	}
	root.addEventListener(
		"click",
		(event) => {
			if (
				event.button !== 0 ||
				event.metaKey ||
				event.ctrlKey ||
				event.shiftKey ||
				event.altKey
			)
				return;
			const control = event.target.closest(
				".destinations .tab-link, .destinations .tab-toggle, .guide .tab-link, .guide .tab-toggle",
			);
			if (!control?.getClientRects().length) return;
			const link = control
				.closest(".folder-tab")
				?.querySelector("a[data-route]");
			if (!link) return;
			const id = link.dataset.route;
			if (
				sheet.open &&
				sheet.classList.contains("folder-motion-window") &&
				sheet.dataset.route === id
			) {
				event.preventDefault();
				event.stopImmediatePropagation();
				refold(id, closeRoute);
				return;
			}
			if (!sheet.open) {
				cancelWindowAnimation();
				if (control === link)
					source = { id, rect: control.getBoundingClientRect() };
				else source = undefined;
			}
		},
		true,
	);
	function position() {
		const rect = board.getBoundingClientRect();
		Object.assign(sheet.style, {
			left: `${rect.left}px`,
			top: `${rect.top}px`,
			width: `${rect.width}px`,
			height: `${rect.height}px`,
		});
	}
	window.addEventListener("resize", () => {
		if (sheet.classList.contains("folder-motion-window")) position();
	});
	return {
		handles: (id) => routes.has(id),
		cancel: cancelWindowAnimation,
		refold,
		endSync() {
			skipping = false;
		},
		setSource(id, rect) {
			source = rect ? { id, rect } : undefined;
		},
		folderIsHeadingTo: (id) => folderTransition?.target === id,
		cancelFolder() {
			const transition = folderTransition;
			folderTransition = undefined;
			transition?.animation?.cancel();
			for (const cover of transition?.covers || []) cover.remove();
			transition?.layer?.remove();
			board.classList.remove("folder-motion-depth-turn");
		},
		finishFolder() {
			const transition = folderTransition;
			if (!transition) return;
			this.cancelFolder();
			if (!transition.committed) transition.showPanel();
		},
		openFolder(from, target, showPanel) {
			if (folderTransition?.target === target) return;
			this.cancelFolder();
			if (reducedMotion.matches || skipping || !board.animate) {
				showPanel();
				return;
			}
			const track = root.querySelector(".track");
			const makeCover = (id, layer) => {
				const cover = document.createElement("div");
				cover.className = `folder-motion-folder-cover folder-motion-folder-cover--${layer}`;
				cover.setAttribute("aria-hidden", "true");
				cover.dataset.category = id;
				const link = root.querySelector(`.categories a[href="#${id}"]`);
				const label = document.createElement("span");
				label.className = "folder-motion-cover-label";
				const icon = link?.querySelector(".tab-symbol .tab-orb");
				if (icon) label.append(icon.cloneNode(true));
				label.append(
					document.createTextNode(
						link?.querySelector(".tab-title")?.textContent || id,
					),
				);
				cover.append(label);
				return cover;
			};
			const departingCover = makeCover(from, "departing");
			const targetCover = makeCover(target, "target");
			const layer = document.createElement("div");
			layer.className = "folder-motion-depth-layer";
			layer.append(targetCover, departingCover);
			track.append(layer);
			const transition = {
				target,
				showPanel,
				covers: [departingCover, targetCover],
				layer,
				animation: undefined,
			};
			folderTransition = transition;
			const sweep = async (cover, start, end, phase, duration) => {
				cover.dataset.motionPhase = phase;
				const outbound = phase === "folder-reveal" || phase === "folder-open";
				if (outbound) board.classList.add("folder-motion-depth-turn");
				const trackRect = track.getBoundingClientRect();
				const width = trackRect.width;
				// Reserve 8px at each viewport edge and cap the free edge at 12% growth halfway.
				const clearance = Math.max(
					0,
					Math.min(trackRect.top, window.innerHeight - trackRect.bottom) - 8,
				);
				const halfHeight = trackRect.height / 2;
				const depthRatio = Math.min(
					0.12 / 1.12 / Math.SQRT1_2,
					clearance / (halfHeight + clearance || 1),
				);
				const distance = width / (depthRatio || 0.000001);
				const projection = (angle) => {
					const vanishingPoint = width * Math.cos((angle * Math.PI) / 180);
					return `translateX(${vanishingPoint}px) perspective(${Math.max(1200, distance)}px) translateX(${-vanishingPoint}px) rotateY(${angle}deg)`;
				};
				// A vanishing point above the board keeps the spine fixed and brings
				// the entering edge down to its flat resting position.
				const incomingProjection = (angle) => {
					const x = width * Math.cos((angle * Math.PI) / 180);
					const y = -trackRect.height * 0.95; // relative to the left-center origin
					return `translate(${x}px, ${y}px) perspective(${Math.max(1200, width / 0.12)}px) translate(${-x}px, ${-y}px) rotateY(${angle}deg)`;
				};
				const animation = cover.animate(
					phase === "folder-close"
						? Array.from({ length: 19 }, (_, i) => ({
								transform: incomingProjection(start + ((end - start) * i) / 18),
								offset: i / 18,
							}))
						: outbound
							? Array.from({ length: 19 }, (_, i) => ({
									transform: projection(start + ((end - start) * i) / 18),
									offset: i / 18,
								}))
							: [
									{ transform: `perspective(1200px) rotateY(${start}deg)` },
									{ transform: `perspective(1200px) rotateY(${end}deg)` },
								],
					{ duration, easing: "cubic-bezier(.3,0,.7,1)", fill: "forwards" },
				);
				transition.animation = animation;
				if (!playing) animation.pause();
				await animation.finished;
				if (outbound) board.classList.remove("folder-motion-depth-turn");
			};
			(async () => {
				try {
					await sweep(departingCover, 90, 0, "folder-close", 1000);
					if (folderTransition !== transition) return;
					targetCover.style.visibility = "visible";
					await sweep(departingCover, 0, 0, "folder-closed-hold", 1500);
					if (folderTransition !== transition) return;
					await sweep(departingCover, 0, -90, "folder-reveal", 1000);
					if (folderTransition !== transition) return;
					departingCover.remove();
					showPanel();
					transition.committed = true;
					await sweep(targetCover, 0, 0, "folder-target-hold", 1500);
					if (folderTransition !== transition) return;
					await sweep(targetCover, 0, -90, "folder-open", 1000);
					if (folderTransition === transition) this.cancelFolder();
				} catch {
					if (folderTransition === transition) {
						this.cancelFolder();
						if (!transition.committed) showPanel();
					}
				}
			})();
		},
		beforeRoute(id) {
			if (sheet.open) source = undefined;
			if (
				sheet.open &&
				sheet.classList.contains("folder-motion-window") !== routes.has(id)
			)
				sheet.close();
		},
		open(id) {
			if (!routes.has(id)) {
				sheet.classList.remove("folder-motion-window");
				return false;
			}
			sheet.classList.add("folder-motion-window");
			position();
			sheet.show();
			const clicked = source;
			source = undefined;
			const target = clicked?.id === id ? clicked.rect : null;
			if (
				!reducedMotion.matches &&
				playing &&
				!skipping &&
				target &&
				sheet.animate
			) {
				const { start, pinch, end } = shape(target, id);
				try {
					const animation = sheet.animate(
						[
							{ clipPath: start },
							{ clipPath: pinch, offset: 0.48 },
							{ clipPath: end },
						],
						{ duration: 650, easing: "cubic-bezier(.4,0,.55,1)" },
					);
					windowAnimation = animation;
					if (!playing) animation.pause();
					sheet.dataset.motionPhase = "paper-open";
					animation.finished.then(
						() => {
							if (windowAnimation === animation) {
								windowAnimation = undefined;
								delete sheet.dataset.motionPhase;
							}
						},
						() => {},
					);
				} catch {
					/* Instant fallback. */
				}
			}
			return true;
		},
	};
}
