// How often the home page is drawn (after magical-bayou's pace.ts). Left alone, a browser draws a
// frame on every refresh of the screen while anything moves: 165 a second on a 165 Hz monitor. On
// the home page something always moves (the motes, the headline's sheen, the live panel), so it
// was redrawn at that rate for as long as it was open: about 0.8 CPU cores in Edge at 2560×1300,
// measured. While the home page is shown, the motes' canvas and every CSS animation are
// held and stepped together on one timer instead, 30 times a second, and 15 once no one has moved
// the pointer, scrolled or typed for 10 s: about 0.17 and 0.09 cores. They move slowly, so they look
// the same. Capping the canvas alone saves nothing while CSS animations run free, and pausing any
// single animation saves nothing while another runs; it takes both, on one clock.
//
// Every CSS animation is held, endless or not: the live panel starts new one-offs with every scene,
// so holding only the endless ones left something running at the screen's rate nearly all the time.
// CSS transitions are not held: hovers and presses answer the visitor at the screen's rate.

const AWAKE_MS = 1000 / 30;
const IDLE_MS = 1000 / 15;
/** How long without a pointer move, scroll or key before drawing at the idle rate, in ms. */
const IDLE_AFTER = 10_000;

const waiting = new Map<number, FrameRequestCallback>();
/** The animations held, each with when it ends (Infinity for an endless one), read once as it's held. */
const held = new Map<Animation, number>();
let nextId = 1;
let timer = 0;
let step = 0;
let last = 0;
let stirred = 0;
let users = 0;

function tick() {
	const now = performance.now();
	const dt = now - last;
	last = now;
	for (const a of document.getAnimations()) {
		// CSS animations only: transitions (hovers, presses) answer the visitor at the screen's rate.
		if (!(a instanceof CSSAnimation)) continue;
		if (a.playState === "running" && !held.has(a)) {
			a.pause();
			const end = a.effect?.getComputedTiming().endTime;
			held.set(a, typeof end === "number" ? end : Number.POSITIVE_INFINITY);
			continue;
		}
		const end = held.get(a);
		if (end === undefined || a.playState !== "paused") continue;
		const at = Number(a.currentTime ?? 0) + dt;
		// A one-off lets go at its end, so it finishes as it would have (its fill, its events).
		if (at >= end) {
			a.finish();
			held.delete(a);
		} else a.currentTime = at;
	}
	for (const a of held.keys()) {
		const target = (a.effect as KeyframeEffect | null)?.target;
		if (a.playState === "idle" || !target?.isConnected) held.delete(a);
	}
	const due = [...waiting.values()];
	waiting.clear();
	for (const draw of due) draw(now);
	if (step !== IDLE_MS && now - stirred > IDLE_AFTER) run(IDLE_MS);
}

/**
 * An interval, not a timeout set again each tick: in magical-bayou, a timeout for less than 32 ms
 * cost Edge's GPU process about a fifth more CPU on Windows.
 */
function run(ms: number) {
	window.clearInterval(timer);
	step = ms;
	timer = window.setInterval(tick, ms);
}

function stir() {
	stirred = performance.now();
	if (step !== AWAKE_MS) run(AWAKE_MS);
}

const EVENTS = ["pointermove", "pointerdown", "scroll", "keydown", "wheel"] as const;

/** Starts pacing (the home page, while it's shown). Returns the matching stop. Nested calls share one clock. */
export function startPacing(): () => void {
	if (users++ === 0) {
		last = performance.now();
		stirred = last;
		run(AWAKE_MS);
		for (const e of EVENTS) window.addEventListener(e, stir, { passive: true });
	}
	return () => {
		if (--users > 0) return;
		window.clearInterval(timer);
		for (const e of EVENTS) window.removeEventListener(e, stir);
		for (const a of held.keys()) if (a.playState === "paused") a.play(); // whatever's left runs freely again
		held.clear();
		const due = [...waiting.values()];
		waiting.clear();
		for (const draw of due) requestAnimationFrame(draw);
	};
}

/** `requestAnimationFrame` on the pacing clock while pacing, else the browser's own. */
export function frame(draw: FrameRequestCallback): number {
	if (users === 0) return requestAnimationFrame(draw);
	const id = -nextId++; // negative: never mistaken for a browser frame id
	waiting.set(id, draw);
	return id;
}

export function cancelFrame(id: number) {
	if (id < 0) waiting.delete(id);
	else cancelAnimationFrame(id);
}
