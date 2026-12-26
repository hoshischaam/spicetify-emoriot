// EmoRiot — animated background (canvas)
// Layers: smoke, heartbeat glow (follows playback), drifting checkerboard,
// rising embers, falling ash, vignette, occasional glitch.
(function emoRiot() {
	if (!document.body || !document.getElementById("main")) return setTimeout(emoRiot, 200);
	if (document.getElementById("riot-bg")) return;

	const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
	const canvas = document.createElement("canvas");
	canvas.id = "riot-bg";
	document.body.prepend(canvas);
	const ctx = canvas.getContext("2d");

	let W = 0, H = 0, DPR = 1;
	function resize() {
		DPR = Math.min(window.devicePixelRatio || 1, 1.5);
		W = innerWidth;
		H = innerHeight;
		canvas.width = Math.round(W * DPR);
		canvas.height = Math.round(H * DPR);
		ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
		if (reduceMotion) draw(0, 0, 0);
	}

	// Accent color follows the active color scheme (--spice-rgb-button)
	let accent = [227, 23, 47];
	function readAccent() {
		const v = getComputedStyle(document.documentElement).getPropertyValue("--spice-rgb-button").trim();
		const p = v.split(",").map((n) => parseInt(n, 10));
		if (p.length === 3 && p.every((n) => !isNaN(n))) accent = p;
	}
	const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;
	const shade = (c, k) => c.map((n) => Math.round(n * k));

	// Checkerboard pattern
	const TILE = 46;
	const pc = document.createElement("canvas");
	pc.width = pc.height = TILE * 2;
	const p = pc.getContext("2d");
	p.fillStyle = "#000";
	p.fillRect(0, 0, TILE * 2, TILE * 2);
	p.fillStyle = "#fff";
	p.fillRect(0, 0, TILE, TILE);
	p.fillRect(TILE, TILE, TILE, TILE);
	const checker = ctx.createPattern(pc, "repeat");

	const rnd = (a, b) => a + Math.random() * (b - a);
	const newEmber = (init) => ({
		x: rnd(0, W), y: init ? rnd(0, H) : H + 10,
		r: rnd(0.6, 2.2), vy: rnd(14, 42), vx: rnd(-8, 8),
		ph: rnd(0, 6.28), hot: Math.random() < 0.35,
	});
	const newAsh = (init) => ({
		x: rnd(0, W), y: init ? rnd(0, H) : -10,
		s: rnd(1, 3.2), vy: rnd(6, 18), vx: rnd(-6, 10),
		rot: rnd(0, 6.28), vr: rnd(-1.2, 1.2),
	});

	resize();
	readAccent();
	const embers = Array.from({ length: 60 }, () => newEmber(true));
	const ash = Array.from({ length: 34 }, () => newAsh(true));
	const blobs = [
		{ x: 0.18, y: 0.85, r: 0.6, sp: 0.05, seed: 1, kind: 0 },
		{ x: 0.82, y: 0.25, r: 0.5, sp: 0.04, seed: 2, kind: 1 },
		{ x: 0.5, y: 0.05, r: 0.45, sp: 0.03, seed: 3, kind: 2 },
		{ x: 0.62, y: 0.95, r: 0.55, sp: 0.06, seed: 4, kind: 0 },
	];

	const isPlaying = () => {
		try { return !!Spicetify.Player.isPlaying(); } catch (e) { return false; }
	};
	// "lub-dub" heartbeat, ~72 bpm
	function heartbeat(t) {
		const ph = (t % (60 / 72)) / (60 / 72);
		const k = (x, w) => Math.exp(-((x / w) ** 2));
		return k(ph - 0.05, 0.045) + 0.6 * k(ph - 0.23, 0.045);
	}


	// ---------------------------------------------------------------
	// Punk guitarist (original character, drawn procedurally)
	// Head-bangs, strums and bounces on the beat while music plays.
	// ---------------------------------------------------------------
	const PUNK_BPM = 132;
	const rot = (x, y, a) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
	// two-bone IK: returns the joint between a and b (bend: +1 / -1)
	function ik(ax, ay, bx, by, l1, l2, bend) {
		const dx = bx - ax, dy = by - ay;
		const d = Math.min(Math.hypot(dx, dy), l1 + l2 - 0.01);
		const a = Math.atan2(dy, dx);
		const c = Math.acos(Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d))));
		return [ax + Math.cos(a + bend * c) * l1, ay + Math.sin(a + bend * c) * l1];
	}
	let fretSlide = 0.4, fretTarget = 0.4, lastBar = -1, hairLag = 0;

	function drawPunk(t, dt, playing, ctx, fx, fy, figH) {
		const s = figH / 420; // figure ~420 units tall
		const beats = (t * PUNK_BPM) / 60;
		const b = beats % 1;
		const bar = Math.floor(beats / 8);

		// motion curves
		const bang = playing ? Math.exp(-b * 6) : 0;                       // snap down on each beat
		const sway = playing ? 0 : Math.sin(t * 1.3) * 0.04;
		const dip = playing ? Math.exp(-b * 5) * 9 : Math.sin(t * 1.3) * 1.5;
		const strum = playing ? Math.sin(beats * Math.PI * 2 * 2) * 16 : 0; // 8th-note strums
		if (playing && bar !== lastBar) { lastBar = bar; fretTarget = 0.15 + Math.random() * 0.7; }
		fretSlide += (fretTarget - fretSlide) * Math.min(1, dt * 10);
		const headA = -0.15 - bang * 0.55 + sway;          // negative = forward (facing left)
		hairLag += (headA - hairLag) * Math.min(1, dt * 7); // mohawk whips behind the head

		// spotlight disk behind him + shock rings on the beat
		const cx = fx - 10 * s, cy = fy - 290 * s;
		const R = 190 * s * (1 + (playing ? Math.exp(-b * 4) * 0.04 : 0));
		ctx.globalCompositeOperation = "source-over";
		let g = ctx.createRadialGradient(cx, cy, R * 0.2, cx, cy, R);
		g.addColorStop(0, rgba(accent, 0.55));
		g.addColorStop(0.85, rgba(shade(accent, 0.7), 0.4));
		g.addColorStop(1, rgba(shade(accent, 0.4), 0));
		ctx.fillStyle = g;
		ctx.beginPath(); ctx.arc(cx, cy, R, 0, 6.283); ctx.fill();
		// halftone dots on the disk
		ctx.fillStyle = "rgba(0,0,0,0.28)";
		const step = 11 * s;
		for (let yy = -R; yy < R; yy += step)
			for (let xx = -R; xx < R; xx += step) {
				const dd = Math.hypot(xx, yy) / R;
				if (dd > 1) continue;
				ctx.beginPath(); ctx.arc(cx + xx, cy + yy, step * 0.42 * dd, 0, 6.283); ctx.fill();
			}
		if (playing) {
			ctx.strokeStyle = rgba(accent, 0.5 * (1 - b));
			ctx.lineWidth = 3 * s;
			ctx.beginPath(); ctx.arc(cx, cy, R * (1 + b * 0.5), 0, 6.283); ctx.stroke();
		}

		ctx.save();
		ctx.translate(fx, fy);
		ctx.scale(s, s);

		// skeleton
		const lean = -0.1 - bang * 0.12 + sway * 0.5;
		const hip = [0, -205 + dip];
		const [sx, sy] = rot(0, -120, lean);
		const sh = [hip[0] + sx, hip[1] + sy];
		const footB = [34, 0], footF = [-46, 0];
		const kneeB = ik(hip[0] + 8, hip[1], footB[0], footB[1], 108, 104, 1);
		const kneeF = ik(hip[0] - 8, hip[1], footF[0], footF[1], 108, 104, 1);
		const [nx, ny] = rot(0, -14, lean);
		const neck = [sh[0] + nx, sh[1] + ny];
		const [hx, hy] = rot(-6, -30, headA);
		const head = [neck[0] + hx, neck[1] + hy];
		// guitar
		const gb = [hip[0] - 14, hip[1] + 8];
		const ga = -0.5 - bang * 0.05;
		const nd = [-Math.cos(-ga), -Math.sin(-ga)]; // neck direction (left/up)
		const fret = [gb[0] + nd[0] * (85 + fretSlide * 70), gb[1] + nd[1] * (85 + fretSlide * 70)];
		const strumH = [gb[0] + 10, gb[1] - 2 + strum];
		const shB = [sh[0] - 8, sh[1] + 4], shF = [sh[0] + 16, sh[1] + 10];
		const elbB = ik(shB[0], shB[1], fret[0], fret[1], 70, 72, -1);
		const elbF = ik(shF[0], shF[1], strumH[0], strumH[1], 74, 70, -1); // elbow back & down, forearm forward to the strings

		const limb = (pts, w, col) => {
			ctx.strokeStyle = col; ctx.lineWidth = w; ctx.lineCap = "round"; ctx.lineJoin = "round";
			ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
			for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
			ctx.stroke();
		};
		const rim = rgba(accent, 1), ink = "#050405";
		const pass = (extra, col) => {
			// back arm (fretting)
			limb([shB, elbB, fret], 18 + extra, col);
			// legs + boots
			limb([[hip[0] + 8, hip[1]], kneeB, footB], 25 + extra, col);
			limb([[hip[0] - 8, hip[1]], kneeF, footF], 25 + extra, col);
			for (const f of [footB, footF]) {
				ctx.fillStyle = col;
				ctx.beginPath();
				ctx.ellipse(f[0] - 12, f[1] - 4, 24 + extra / 2, 11 + extra / 2, 0, 0, 6.283);
				ctx.fill();
			}
			// torso (jacket)
			ctx.save();
			ctx.translate(hip[0], hip[1]);
			ctx.rotate(lean);
			ctx.fillStyle = col;
			ctx.beginPath();
			ctx.moveTo(-32 - extra, 8 + extra);
			ctx.lineTo(34 + extra, 8 + extra);
			ctx.lineTo(44 + extra, -110 - extra);
			ctx.quadraticCurveTo(0, -132 - extra, -42 - extra, -110 - extra);
			ctx.closePath();
			ctx.fill();
			ctx.restore();
			// neck + head
			limb([sh, neck], 16 + extra, col);
			ctx.fillStyle = col;
			ctx.save();
			ctx.translate(head[0], head[1]);
			ctx.rotate(headA);
			ctx.beginPath();
			ctx.ellipse(0, 0, 27 + extra / 2, 31 + extra / 2, 0, 0, 6.283);
			ctx.fill();
			// nose + chin, facing left
			ctx.beginPath();
			ctx.moveTo(-22 - extra, -4); ctx.lineTo(-33 - extra, 4); ctx.lineTo(-21 - extra, 9);
			ctx.lineTo(-16 - extra, 26 + extra / 2); ctx.lineTo(0, 24); ctx.closePath();
			ctx.fill();
			ctx.restore();
		};
		pass(6, rim);   // red rim light
		pass(0, ink);   // black silhouette

		// mohawk (accent, whips behind the head)
		ctx.save();
		ctx.translate(head[0], head[1]);
		ctx.rotate(headA);
		const whip = (hairLag - headA) * 1.6;
		ctx.fillStyle = rim;
		ctx.strokeStyle = ink;
		ctx.lineWidth = 2;
		for (let i = 0; i < 7; i++) {
			const a = -Math.PI * 0.86 + (i / 6) * Math.PI * 0.72;
			const len = 30 + Math.sin(i * 1.7) * 6 + (i === 2 || i === 3 ? 10 : 0);
			const r0 = 26, aw = 0.17;
			const tipA = a + whip * (0.5 + i * 0.08) + 0.12;
			ctx.beginPath();
			ctx.moveTo(Math.cos(a - aw) * r0, Math.sin(a - aw) * r0);
			ctx.lineTo(Math.cos(tipA) * (r0 + len), Math.sin(tipA) * (r0 + len));
			ctx.lineTo(Math.cos(a + aw) * r0, Math.sin(a + aw) * r0);
			ctx.closePath();
			ctx.fill();
			ctx.stroke();
		}
		// earring
		ctx.strokeStyle = "#e9e3e3";
		ctx.lineWidth = 2;
		ctx.beginPath(); ctx.arc(4, 12, 4, 0, 6.283); ctx.stroke();
		ctx.restore();

		// jacket studs + patch
		ctx.save();
		ctx.translate(hip[0], hip[1]);
		ctx.rotate(lean);
		ctx.fillStyle = "#e9e3e3";
		for (let i = 0; i < 5; i++) {
			ctx.beginPath(); ctx.arc(-24 + i * 12, -108, 2.4, 0, 6.283); ctx.fill();
		}
		ctx.fillStyle = rim;
		ctx.fillRect(10, -80, 16, 16);
		ctx.fillStyle = ink;
		ctx.fillRect(14, -76, 4, 4); ctx.fillRect(18, -72, 4, 4);
		ctx.restore();

		// guitar
		ctx.save();
		ctx.translate(gb[0], gb[1]);
		ctx.rotate(-ga);
		// neck + headstock
		ctx.fillStyle = ink;
		ctx.strokeStyle = "#e9e3e3";
		ctx.lineWidth = 2;
		ctx.beginPath(); ctx.rect(-190, -6, 160, 12); ctx.fill(); ctx.stroke();
		ctx.beginPath();
		ctx.moveTo(-190, -8); ctx.lineTo(-228, -14); ctx.lineTo(-226, 10); ctx.lineTo(-190, 7);
		ctx.closePath(); ctx.fill(); ctx.stroke();
		// body (offset double-cut), accent with white outline
		ctx.fillStyle = rim;
		ctx.beginPath();
		ctx.moveTo(-34, -14);
		ctx.bezierCurveTo(-40, -46, 0, -50, 8, -28);
		ctx.bezierCurveTo(22, -40, 60, -40, 58, -4);
		ctx.bezierCurveTo(60, 34, 20, 44, -6, 38);
		ctx.bezierCurveTo(-44, 44, -50, 14, -34, 10);
		ctx.closePath();
		ctx.fill();
		ctx.lineWidth = 3;
		ctx.stroke();
		// pickguard + pickups
		ctx.fillStyle = ink;
		ctx.beginPath(); ctx.ellipse(8, 8, 26, 17, 0.2, 0, 6.283); ctx.fill();
		ctx.fillStyle = "#e9e3e3";
		ctx.fillRect(-4, -6, 6, 20); ctx.fillRect(16, -6, 6, 20);
		// strings (vibrate while playing)
		ctx.strokeStyle = "rgba(233,227,227,0.75)";
		ctx.lineWidth = 0.8;
		for (let i = -1; i <= 1; i++) {
			const v = playing ? Math.sin(t * 60 + i) * 1.2 : 0;
			ctx.beginPath(); ctx.moveTo(-200, i * 3); ctx.quadraticCurveTo(-60, i * 3 + v, 30, i * 3); ctx.stroke();
		}
		ctx.restore();

		// front arm (strumming) on top of the guitar
		limb([shF, elbF, strumH], 24, rim);
		limb([shF, elbF, strumH], 18, ink);
		// wristband
		ctx.save();
		ctx.translate(strumH[0], strumH[1]);
		ctx.rotate(Math.atan2(strumH[1] - elbF[1], strumH[0] - elbF[0]));
		ctx.fillStyle = rim;
		ctx.fillRect(-14, -8, 7, 16);
		ctx.restore();

		ctx.restore();
	}

	// Overlay canvas for the punk: sits above Spotify's panels so he is never hidden.
	// Stands on top of the player bar, bottom-right of the main view.
	// Toggle with Ctrl+Alt+P (remembered).
	const punkCanvas = document.createElement("canvas");
	punkCanvas.id = "riot-punk";
	document.body.appendChild(punkCanvas);
	const pctx = punkCanvas.getContext("2d");
	let punkOn = localStorage.getItem("emoriot:punk") !== "off";
	punkCanvas.style.display = punkOn ? "" : "none";
	document.addEventListener("keydown", (e) => {
		if (e.ctrlKey && e.altKey && (e.code === "KeyP")) {
			punkOn = !punkOn;
			localStorage.setItem("emoriot:punk", punkOn ? "on" : "off");
			punkCanvas.style.display = punkOn ? "" : "none";
		}
	});
	let anchor = null, anchorAge = 99;
	function drawPunkLayer(t, dt, playing) {
		if (punkCanvas.width !== canvas.width || punkCanvas.height !== canvas.height) {
			punkCanvas.width = canvas.width;
			punkCanvas.height = canvas.height;
		}
		pctx.setTransform(DPR, 0, 0, DPR, 0, 0);
		pctx.clearRect(0, 0, W, H);
		if (!punkOn) return;
		anchorAge += dt || 1;
		if (!anchor || anchorAge > 1) {
			anchorAge = 0;
			const mv = document.querySelector(".Root__main-view");
			const r = mv && mv.getBoundingClientRect();
			anchor = r && r.width > 200
				? { x: r.right, y: r.bottom, h: r.height }
				: { x: W * 0.8, y: H - 90, h: H * 0.7 };
		}
		const figH = Math.max(150, Math.min(anchor.h * 0.42, 300));
		const sc = figH / 420;
		drawPunk(t, dt || 0, playing, pctx, anchor.x - 120 * sc, anchor.y + 4 * sc, figH);
	}

	let glitchUntil = 0;
	let nextGlitch = performance.now() + rnd(6000, 14000);

	function draw(t, dt, now) {
		const playing = isPlaying();
		const beat = playing ? heartbeat(t) : 0.12 + 0.06 * Math.sin(t * 0.8);

		ctx.globalCompositeOperation = "source-over";
		ctx.globalAlpha = 1;
		ctx.fillStyle = "#070607";
		ctx.fillRect(0, 0, W, H);

		// Smoke
		ctx.globalCompositeOperation = "lighter";
		const smokeCols = [accent, shade(accent, 0.55), [70, 20, 95]];
		const M = Math.max(W, H);
		for (const b of blobs) {
			const x = (b.x + Math.sin(t * b.sp * 2 + b.seed) * 0.15) * W;
			const y = (b.y + Math.cos(t * b.sp * 1.3 + b.seed) * 0.12) * H;
			const r = b.r * M;
			const g = ctx.createRadialGradient(x, y, 0, x, y, r);
			g.addColorStop(0, rgba(smokeCols[b.kind], 0.16));
			g.addColorStop(1, "rgba(0,0,0,0)");
			ctx.fillStyle = g;
			ctx.fillRect(0, 0, W, H);
		}

		// Heartbeat glow (bottom-center, behind the player)
		{
			const r = M * (0.45 + beat * 0.08);
			const g = ctx.createRadialGradient(W / 2, H * 1.05, 0, W / 2, H * 1.05, r);
			g.addColorStop(0, rgba(accent, 0.1 + beat * 0.22));
			g.addColorStop(1, "rgba(0,0,0,0)");
			ctx.fillStyle = g;
			ctx.fillRect(0, 0, W, H);
		}

		// Drifting checkerboard
		ctx.globalCompositeOperation = "source-over";
		ctx.save();
		ctx.globalAlpha = 0.04 + beat * 0.012;
		ctx.translate(W / 2, H / 2);
		ctx.rotate(-0.22);
		const off = (t * 14) % (TILE * 2);
		ctx.translate(off, off);
		ctx.fillStyle = checker;
		const D = Math.hypot(W, H);
		ctx.fillRect(-D - TILE * 2, -D - TILE * 2, D * 2 + TILE * 4, D * 2 + TILE * 4);
		ctx.restore();

		// Embers (rise faster on the beat)
		ctx.globalCompositeOperation = "lighter";
		const boost = 1 + beat * 0.6;
		for (let i = 0; i < embers.length; i++) {
			const e = embers[i];
			e.y -= e.vy * dt * boost;
			e.x += (e.vx + Math.sin(t * 1.7 + e.ph) * 10) * dt;
			if (e.y < -10 || e.x < -20 || e.x > W + 20) embers[i] = newEmber(false);
			const flick = 0.5 + 0.5 * Math.sin(t * 9 + e.ph);
			const fade = Math.min(1, e.y / (H * 0.6));
			const col = e.hot ? [255, 150, 60] : accent;
			ctx.fillStyle = rgba(col, (0.25 + 0.55 * flick) * fade);
			ctx.beginPath();
			ctx.arc(e.x, e.y, e.r, 0, 6.283);
			ctx.fill();
		}

		// Ash
		ctx.globalCompositeOperation = "source-over";
		for (let i = 0; i < ash.length; i++) {
			const a = ash[i];
			a.y += a.vy * dt;
			a.x += (a.vx + Math.sin(t * 0.6 + a.rot) * 6) * dt;
			a.rot += a.vr * dt;
			if (a.y > H + 10 || a.x > W + 20) ash[i] = newAsh(false);
			ctx.save();
			ctx.translate(a.x, a.y);
			ctx.rotate(a.rot);
			ctx.fillStyle = "rgba(170,160,165,0.22)";
			ctx.fillRect(-a.s, -a.s * 0.4, a.s * 2, a.s * 0.8);
			ctx.restore();
		}

		// Vignette
		{
			const g = ctx.createRadialGradient(W / 2, H / 2, M * 0.25, W / 2, H / 2, M * 0.75);
			g.addColorStop(0, "rgba(0,0,0,0)");
			g.addColorStop(1, "rgba(0,0,0,0.65)");
			ctx.fillStyle = g;
			ctx.fillRect(0, 0, W, H);
		}

		// Punk guitarist (own overlay canvas, above the UI)
		drawPunkLayer(t, dt, playing);

		// Glitch
		if (!reduceMotion && now >= nextGlitch) {
			glitchUntil = now + rnd(120, 260);
			nextGlitch = now + rnd(7000, 16000);
			document.body.classList.add("riot-glitch");
			setTimeout(() => document.body.classList.remove("riot-glitch"), glitchUntil - now);
		}
		if (now < glitchUntil) {
			for (let i = 0; i < 6; i++) {
				const y = rnd(0, H), h = rnd(3, 28), dx = rnd(-36, 36);
				ctx.drawImage(canvas, 0, y * DPR, W * DPR, h * DPR, dx, y, W, h);
				ctx.fillStyle = i % 2 ? rgba(accent, 0.18) : "rgba(0,255,230,0.08)";
				ctx.fillRect(0, y, W, h);
			}
		}
	}

	window.addEventListener("resize", resize);
	if (reduceMotion) {
		draw(0, 0, 0);
		return;
	}

	let last = performance.now();
	let accentTimer = 0;
	function frame(now) {
		requestAnimationFrame(frame);
		if (document.hidden) { last = now; return; }
		if (now - last < 33) return; // ~30 fps is plenty for a background
		const dt = Math.min((now - last) / 1000, 0.1);
		last = now;
		accentTimer += dt;
		if (accentTimer > 3) { accentTimer = 0; readAccent(); }
		draw(now / 1000, dt, now);
	}
	requestAnimationFrame(frame);
})();
