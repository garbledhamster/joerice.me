import { kalNarrationTracks } from "./kal-narration-tracks.js";

const muteKey = "portfolio-kal-muted";
const tipKey = "portfolio-kal-mute-tip-seen";

export function createPortfolioVoice(onVoicing) {
	const AudioContext = window.AudioContext || window.webkitAudioContext;
	const button = document.createElement("button");
	button.type = "button";
	button.className = "kal-guide-icon kal-guide-voice";
	const icon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
	for (const [name, value] of Object.entries({
		viewBox: "0 0 24 24",
		"aria-hidden": "true",
		fill: "none",
		stroke: "currentColor",
		"stroke-width": "2",
		"stroke-linecap": "round",
		"stroke-linejoin": "round",
	}))
		icon.setAttribute(name, value);
	const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
	icon.append(path);
	button.append(icon);

	const read = (key) => {
		try {
			return localStorage.getItem(key);
		} catch {
			return null;
		}
	};
	const save = (key, value) => {
		try {
			localStorage.setItem(key, value);
		} catch {
			/* Storage is optional. */
		}
	};
	let muted = read(muteKey) === "true";
	let tipSeen = read(tipKey) === "true";
	const tip = document.createElement("span");
	tip.className = "kal-voice-tip";
	tip.textContent = "Psst… you can mute me anytime.";
	tip.hidden = true;
	let track, context, buffer, playback, pending, tipTimer;
	let offset = 0;
	let failed = false;

	function speechFrame() {
		if (!playback) return;
		const audio = playback.source.buffer;
		const samples = audio.getChannelData(0);
		const time = offset + Math.max(0, context.currentTime - playback.startedAt);
		const start = Math.floor(time * audio.sampleRate);
		const end = Math.min(samples.length, start + audio.sampleRate * 0.035);
		let energy = 0;
		let count = 0;
		for (let i = start; i < end; i += 3) {
			energy += samples[i] ** 2;
			count++;
		}
		const level = count ? Math.sqrt(energy / count) : 0;
		return { time, mouth: level < 0.015 ? 0 : level < 0.065 ? 1 : 2 };
	}
	function hideTip() {
		clearTimeout(tipTimer);
		tip.hidden = true;
	}
	function showTip() {
		if (tipSeen || muted || !button.isConnected || !tip.hidden) return;
		tip.hidden = false;
		tipTimer = setTimeout(() => {
			tipSeen = true;
			save(tipKey, "true");
			hideTip();
		}, 8000);
	}
	function sync() {
		const label = muted
			? "Unmute Kal’s voice"
			: failed
				? "Retry Kal’s voice"
				: "Mute Kal’s voice";
		button.setAttribute("aria-label", label);
		button.setAttribute("aria-pressed", String(muted));
		button.title = !AudioContext
			? "Voice playback is unavailable in this browser"
			: failed
				? "Kal’s voice could not play. Try again."
				: label;
		button.disabled = !AudioContext || !track;
		path.setAttribute(
			"d",
			muted || failed
				? "M11 5 6 9H3v6h3l5 4V5z M16 9l5 6 M21 9l-5 6"
				: "M11 5 6 9H3v6h3l5 4V5z M15 9a4 4 0 0 1 0 6 M18 6a8 8 0 0 1 0 12",
		);
		onVoicing(Boolean(playback), speechFrame);
	}
	function cancel() {
		pending?.abort();
		pending = undefined;
		const previous = playback;
		playback = undefined;
		if (previous) {
			previous.source.onended = null;
			previous.source.stop();
			previous.source.disconnect();
		}
	}
	async function play() {
		if (!AudioContext || !track || muted) return;
		const request = new AbortController();
		pending = request;
		failed = false;
		sync();
		try {
			context ??= new AudioContext();
			if (context.state !== "running") await context.resume();
			if (pending !== request) return;
			if (context.state !== "running") throw new Error("Audio blocked");
			let audio = buffer;
			if (!audio) {
				const response = await fetch(
					new URL(`../../audio/kal/${track}`, import.meta.url),
					{ signal: request.signal },
				);
				if (!response.ok) throw new Error("Narration clip unavailable");
				audio = await context.decodeAudioData(await response.arrayBuffer());
			}
			if (pending !== request) return;
			buffer = audio;
			const source = context.createBufferSource();
			source.buffer = audio;
			source.connect(context.destination);
			source.onended = () => {
				source.disconnect();
				if (playback?.source !== source) return;
				playback = undefined;
				offset = 0;
				sync();
			};
			const startedAt = context.currentTime;
			source.start(startedAt, offset);
			playback = { source, startedAt };
			pending = undefined;
			sync();
			showTip();
		} catch {
			if (pending !== request) return;
			pending = undefined;
			failed = true;
			hideTip();
			sync();
		}
	}
	button.addEventListener("click", () => {
		if (failed && !muted) {
			void play();
			return;
		}
		muted = !muted;
		save(muteKey, String(muted));
		if (muted) {
			if (playback) {
				offset += context.currentTime - playback.startedAt;
				if (offset >= buffer.duration) offset = 0;
			}
			cancel();
			hideTip();
			sync();
		} else void play();
	});
	function show(line = "") {
		const nextTrack = Object.hasOwn(kalNarrationTracks, line)
			? kalNarrationTracks[line]
			: undefined;
		if (nextTrack === track) return;
		cancel();
		track = nextTrack;
		buffer = undefined;
		offset = 0;
		failed = false;
		if (!muted && track) void play();
		else sync();
	}
	function stop() {
		hideTip();
		show();
	}
	sync();
	window.addEventListener("pagehide", stop);
	return { button, tip, show, stop };
}
