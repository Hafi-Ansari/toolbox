// The home page's background: soft green motes of light drifting slowly down the page, at a few
// depths (nearer ones are larger, brighter and a little faster), each swaying and twinkling on
// its own, drawn on the home page's pacing clock (pace.ts: 30 fps, 15 when idle; browsers slow it
// to about once a second in a hidden tab). Scrolling nudges them up by depth, so they feel part of
// the page rather than painted on the window. One fixed canvas behind everything, and a still
// frame for people who prefer reduced motion.
import { useEffect, useRef } from "react";
import s from "./Hero.module.css";
import { cancelFrame, frame } from "./pace.ts";

interface Mote {
	x: number;
	y: number;
	/** Depth, 0 (far) to 1 (near). */
	z: number;
	fall: number;
	swayAmp: number;
	swayFreq: number;
	twinkle: number;
	phase: number;
}

/** Small seeded generator, so the first frame looks the same on every visit. */
function seeded(seed: number) {
	let a = seed;
	return () => {
		a = (a + 0x6d2b79f5) | 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

/** A soft round glow, drawn once and stamped for every mote. */
function glowSprite(rgb: string): HTMLCanvasElement {
	const c = document.createElement("canvas");
	c.width = c.height = 64;
	const g = c.getContext("2d");
	if (g) {
		const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
		grad.addColorStop(0, `rgba(${rgb},1)`);
		grad.addColorStop(0.12, `rgba(${rgb},0.8)`);
		grad.addColorStop(0.35, `rgba(${rgb},0.18)`);
		grad.addColorStop(1, `rgba(${rgb},0)`);
		g.fillStyle = grad;
		g.fillRect(0, 0, 64, 64);
	}
	return c;
}

function accentRgb(): string {
	const hex = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#00ed64";
	const n = Number.parseInt(hex.replace("#", ""), 16);
	return `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`;
}

export function Motes() {
	const canvasRef = useRef<HTMLCanvasElement>(null);

	useEffect(() => {
		const canvas = canvasRef.current;
		const ctx = canvas?.getContext("2d");
		if (!canvas || !ctx) return;
		const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
		const glow = glowSprite(accentRgb());
		const rand = seeded(11);
		let w = 0;
		let h = 0;
		let scale = 1;
		const motes: Mote[] = [];
		let lastScroll = window.scrollY;

		const spawn = (y: number): Mote => {
			const z = rand() ** 1.6; // mostly far, a few near
			return {
				x: rand() * w,
				y,
				z,
				fall: 5 + z * 14,
				swayAmp: 6 + rand() * 14,
				swayFreq: 0.1 + rand() * 0.25,
				twinkle: 0.4 + rand() * 1.1,
				phase: rand() * Math.PI * 2,
			};
		};

		const resize = () => {
			const dpr = Math.min(1.5, window.devicePixelRatio || 1);
			w = window.innerWidth;
			h = window.innerHeight;
			// Motes grow with the page's own scale on large screens (tokens.css, --u).
			scale = Math.min(1.8, Math.max(1, w / 1440));
			canvas.width = Math.round(w * dpr);
			canvas.height = Math.round(h * dpr);
			ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
			const count = Math.round(Math.min(170, Math.max(50, (w * h) / (12_000 * scale * scale))));
			while (motes.length < count) motes.push(spawn(rand() * h));
			motes.length = count;
			if (still) draw(0, 0);
		};

		function draw(t: number, dt: number) {
			if (!ctx) return;
			// Scrolling carries the motes along a little, nearer ones more (parallax).
			const scrolled = window.scrollY - lastScroll;
			lastScroll = window.scrollY;
			ctx.clearRect(0, 0, w, h);
			for (const m of motes) {
				m.y += m.fall * scale * dt - scrolled * (0.15 + m.z * 0.35);
				if (m.y > h + 30) Object.assign(m, spawn(-30));
				else if (m.y < -40) Object.assign(m, spawn(h + 20));
				const x = m.x + Math.sin(t * m.swayFreq + m.phase) * m.swayAmp * scale;
				const sparkle = 0.55 + 0.45 * Math.sin(t * m.twinkle + m.phase * 3);
				ctx.globalAlpha = (0.18 + m.z * 0.6) * sparkle;
				const size = (5 + m.z * 13) * scale;
				ctx.drawImage(glow, x - size, m.y - size, size * 2, size * 2);
			}
			ctx.globalAlpha = 1;
		}

		let handle = 0;
		let last = performance.now();
		const loop = (now: number) => {
			const dt = Math.min(0.05, (now - last) / 1000);
			last = now;
			draw(now / 1000, dt);
			handle = frame(loop);
		};
		const onScroll = () => draw(0, 0);

		resize();
		window.addEventListener("resize", resize);
		if (still) window.addEventListener("scroll", onScroll, { passive: true });
		else handle = frame(loop);
		return () => {
			cancelFrame(handle);
			window.removeEventListener("resize", resize);
			window.removeEventListener("scroll", onScroll);
		};
	}, []);

	return <canvas ref={canvasRef} className={s.motes} />;
}
