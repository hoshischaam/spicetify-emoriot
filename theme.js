// EmoRiot — animated background (canvas)
// Layers: smoke, heartbeat glow (follows playback), drifting checkerboard,
// rising embers, falling ash, vignette, occasional glitch.
// Band overlay: a guitarist who walks the stage and a drummer.
(function emoRiot() {
	if (!document.body || !document.getElementById("main")) return setTimeout(emoRiot, 200);
	if (document.getElementById("riot-bg")) return;

	const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
	const canvas = document.createElement("canvas");
	canvas.id = "riot-bg";
	document.body.prepend(canvas);
	const ctx = canvas.getContext("2d");

	let W = 0, H = 0, DPR = 1, ready = false;
	function resize() {
		DPR = Math.min(window.devicePixelRatio || 1, 1.5);
		W = innerWidth;
		H = innerHeight;
		canvas.width = Math.round(W * DPR);
		canvas.height = Math.round(H * DPR);
		ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
		if (reduceMotion && ready) draw(0, 0, 0);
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
	// The band (original characters, drawn procedurally)
	// Everything they do is driven by one beat clock, so a real per-song
	// tempo can be plugged in later by changing currentBpm() only.
	// ---------------------------------------------------------------
	const DEFAULT_BPM = 132;
	const currentBpm = () => DEFAULT_BPM;
	const clock = { beats: 0, amt: 0 }; // amt: 0 = paused pose, 1 = playing pose
	const ease = (x) => x * x * (3 - 2 * x);
	const mix = (a, b, k) => a + (b - a) * k;
	const mix2 = (a, b, k) => [mix(a[0], b[0], k), mix(a[1], b[1], k)];

	const rot = (x, y, a) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
	// two-bone IK: returns the joint between a and b (bend: +1 / -1)
	function ik(ax, ay, bx, by, l1, l2, bend) {
		const dx = bx - ax, dy = by - ay;
		const d = Math.min(Math.hypot(dx, dy), l1 + l2 - 0.01);
		const a = Math.atan2(dy, dx);
		const c = Math.acos(Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d))));
		return [ax + Math.cos(a + bend * c) * l1, ay + Math.sin(a + bend * c) * l1];
	}
	// Walk cycle: a planted foot slides back exactly as fast as the body moves
	// forward, so the boots stick to the floor. One cycle = two steps.
	const STEP = 82;
	function stepFoot(ph) {
		ph = ((ph % 1) + 1) % 1;
		if (ph < 0.5) return [-STEP / 2 + ph * 2 * STEP, 0];
		const k = (ph - 0.5) * 2;
		return [STEP / 2 - ease(k) * STEP, -Math.sin(k * Math.PI) * 24];
	}
	let fretSlide = 0.4, fretTarget = 0.4, lastBar = -1, hairLag = 0;

	// Halftone spotlight, pre-rendered once per accent color
	const SPOT = 400;
	const spotCanvas = document.createElement("canvas");
	spotCanvas.width = spotCanvas.height = SPOT;
	let spotKey = "";
	function drawSpot(ctx, cx, cy, R, alpha) {
		const key = accent.join();
		if (key !== spotKey) {
			spotKey = key;
			const c = spotCanvas.getContext("2d"), r = SPOT / 2;
			c.clearRect(0, 0, SPOT, SPOT);
			const g = c.createRadialGradient(r, r, r * 0.2, r, r, r);
			g.addColorStop(0, rgba(accent, 0.55));
			g.addColorStop(0.85, rgba(shade(accent, 0.7), 0.4));
			g.addColorStop(1, rgba(shade(accent, 0.4), 0));
			c.fillStyle = g;
			c.beginPath(); c.arc(r, r, r, 0, 6.283); c.fill();
			c.fillStyle = "rgba(0,0,0,0.28)";
			const step = r / 17;
			for (let yy = -r; yy < r; yy += step)
				for (let xx = -r; xx < r; xx += step) {
					const dd = Math.hypot(xx, yy) / r;
					if (dd > 1) continue;
					c.beginPath(); c.arc(r + xx, r + yy, step * 0.42 * dd, 0, 6.283); c.fill();
				}
		}
		const b = clock.beats % 1;
		R *= 1 + clock.amt * Math.exp(-b * 4) * 0.04;
		ctx.save();
		ctx.globalAlpha = alpha;
		ctx.drawImage(spotCanvas, cx - R, cy - R, R * 2, R * 2);
		ctx.strokeStyle = rgba(accent, 0.5 * (1 - b) * clock.amt);
		ctx.lineWidth = 1.5;
		ctx.beginPath(); ctx.arc(cx, cy, R * (1 + b * 0.35), 0, 6.283); ctx.stroke();
		ctx.restore();
	}

	// pose: { flip, walk, phase, rest, jump } - see updateGuitarist()
	function drawPunk(t, dt, ctx, fx, fy, figH, pose) {
		const s = figH / 420; // figure ~420 units tall
		const amt = clock.amt, beats = clock.beats;
		const b = beats % 1;
		const bar = Math.floor(beats / 8);
		const playing = amt > 0.5;

		// motion curves (idle sway and playing motion are blended by amt)
		const force = pose.jam ? 1.25 : 1 - pose.walk * 0.45;
		const bang = Math.exp(-b * 6) * amt * force;                       // snap down on each beat
		const sway = Math.sin(t * 1.3) * 0.04 * (1 - amt);
		const dip = Math.exp(-b * 5) * 9 * amt * (1 - pose.walk) + Math.sin(t * 1.3) * 1.5 * (1 - amt) + pose.walk * 5;
		const strum = Math.sin(beats * Math.PI * 2 * 2) * 16 * amt; // 8th-note strums
		if (playing && bar !== lastBar) { lastBar = bar; fretTarget = 0.15 + Math.random() * 0.7; }
		fretSlide += (fretTarget - fretSlide) * Math.min(1, dt * 10);
		const headA = -0.15 - bang * 0.55 + sway + pose.rest * 0.12; // negative = forward (facing left)
		hairLag += (headA - hairLag) * Math.min(1, dt * 7); // mohawk whips behind the head

		ctx.save();
		ctx.translate(fx, fy - pose.jump * 34 * s);
		ctx.scale(s * pose.flip, s);

		// skeleton
		const lean = mix(-0.1, 0.17, pose.rest) - bang * 0.12 + sway * 0.5;
		const hip = [0, -205 + dip];
		const [sx, sy] = rot(0, -120, lean);
		const sh = [hip[0] + sx, hip[1] + sy];
		const footB = mix2(mix2([34, 0], [-22, 0], pose.rest), stepFoot(pose.phase), pose.walk);
		const footF = mix2(mix2([-46, 0], [-58, 0], pose.rest), stepFoot(pose.phase + 0.5), pose.walk);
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


	// ---------------------------------------------------------------
	// Drummer: 16th-note step pattern, 4-bar phrase with a crash and a fill
	// ---------------------------------------------------------------
	const KIT = {
		hat: [-148, -212], crashL: [-112, -326], crashR: [152, -314],
		tomL: [-43, -216], tomR: [43, -216], snare: [126, -176],
	};
	// where the hand sits relative to the spot the stick hits
	const GRIP = {
		hat: [48, -20], crashL: [44, 12], crashR: [-46, 12],
		tomL: [-14, -36], tomR: [14, -36], snare: [-36, -30],
	};
	const mod = (a, n) => ((a % n) + n) % n;
	function drumHit(hand, step) {
		const bar = mod(Math.floor(step / 16), 4), i = mod(step, 16);
		if (bar === 3 && i >= 12) { // fill
			if (hand === "L") return i % 2 ? null : "tomL";
			return i === 13 ? "tomR" : i === 15 ? "snare" : null;
		}
		if (bar === 0 && i === 0) return hand === "L" ? "crashL" : "crashR";
		if (hand === "L") return i % 2 ? null : "hat";
		return i === 4 || i === 12 ? "snare" : null;
	}
	const kickHit = (step) => [0, 8, 10].includes(mod(step, 16));
	// Stick position between the previous and the next hit
	function stickAt(hand, pos) {
		let a = Math.floor(pos), z = a + 1, A, Z;
		while (!(A = drumHit(hand, a))) a--;
		while (!(Z = drumHit(hand, z))) z++;
		const u = (pos - a) / (z - a);
		// long gaps: hover near the last drum, then wind up for the next one
		const p = mix2(KIT[A], KIT[Z], ease(u));
		return { p, grip: mix2(GRIP[A], GRIP[Z], ease(u)), lift: Math.sin(Math.PI * Math.pow(u, 0.8)) * Math.min(84, 36 + (z - a) * 11) };
	}
	// 1 right after a hit, fading out
	function ring(name, pos, decay) {
		for (let k = Math.floor(pos); k > pos - 24; k--)
			if (name === "kick" ? kickHit(k) : drumHit("L", k) === name || drumHit("R", k) === name)
				return Math.exp(-(pos - k) * decay) * clock.amt;
		return 0;
	}
	// Seen from the front the arms point at the viewer, so their length may
	// foreshorten; the elbow must always hang outside the body and below the shoulder.
	function elbow(sh, h, side) {
		const q = ease(Math.max(0, Math.min(1, (side * (h[0] - sh[0])) / 50)));
		const up = Math.max(0, sh[1] - h[1]);
		const e = [sh[0] + side * (mix(48, 22, q) + up * 0.35), sh[1] + Math.max(12, mix(38, 56, q) - up * 0.5)];
		const d = Math.hypot(h[0] - e[0], h[1] - e[1]);
		return d > 66 ? mix2(e, h, 1 - 66 / d) : e;
	}
	let drumHair = 0;

	function drawDrummer(t, dt, ctx, fx, fy, figH) {
		const s = figH / 420, amt = clock.amt, pos = clock.beats * 4, b = clock.beats % 1;
		const rim = rgba(accent, 1), ink = "#050405", bone = "#e9e3e3", dark = rgba(shade(accent, 0.45), 1);
		const bang = Math.exp(-b * 5) * amt;
		const breathe = Math.sin(t * 1.5) * 2 * (1 - amt);
		ctx.save();
		ctx.translate(fx, fy);
		ctx.scale(s, s);
		ctx.lineCap = ctx.lineJoin = "round";
		const line = (pts, w, col) => {
			ctx.strokeStyle = col; ctx.lineWidth = w;
			ctx.beginPath(); pts.forEach((q, i) => (i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]))); ctx.stroke();
		};
		const steel = "#8f888c", brass = "#cfa659";
		const tube = (pts, w) => { line(pts, w + 3, ink); line(pts, w, steel); };
		const cymbal = (name, r) => {
			const [x, y] = KIT[name];
			const hit = ring(name, pos, name === "hat" ? 0.9 : 0.22);
			const plate = (yy, ry) => {
				const g = ctx.createLinearGradient(-r, 0, r, 0);
				g.addColorStop(0, "#7d5d27"); g.addColorStop(0.32, "#f0d592"); g.addColorStop(0.5, brass);
				g.addColorStop(0.74, "#8f6b2f"); g.addColorStop(1, "#d9b469");
				ctx.fillStyle = g; ctx.strokeStyle = ink; ctx.lineWidth = 2;
				ctx.beginPath(); ctx.ellipse(0, yy, r, ry, 0, 0, 6.283); ctx.fill(); ctx.stroke();
				ctx.strokeStyle = "rgba(60,38,8,0.45)"; ctx.lineWidth = 0.9; // lathe grooves
				for (const k of [0.8, 0.6, 0.42]) { ctx.beginPath(); ctx.ellipse(0, yy, r * k, ry * k, 0, 0, 6.283); ctx.stroke(); }
			};
			ctx.save();
			ctx.translate(x, y);
			ctx.rotate((name === "hat" ? 0 : x < 0 ? 0.16 : -0.16) + Math.sin(t * 26) * 0.16 * hit);
			if (name === "hat") plate(6 - hit * 2, r * 0.13);
			plate(0, r * (name === "hat" ? 0.13 : 0.19));
			ctx.fillStyle = "#e6c67f"; ctx.strokeStyle = ink; ctx.lineWidth = 1.5;
			ctx.beginPath(); ctx.ellipse(0, -2, r * 0.2, r * 0.13, 0, Math.PI, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
			line([[0, -6], [0, -14]], 3.5, steel);
			ctx.restore();
		};
		// cylinder shell with hoops, lugs and tension rods. y = batter head, w = half width,
		// ry = how much of the head we see (0 = eye level)
		const drum = (x, y, w, h, ry, lugs, tilt, hit) => {
			ctx.save();
			ctx.translate(x, y + hit * 2.5);
			ctx.rotate(tilt);
			const g = ctx.createLinearGradient(-w, 0, w, 0);
			g.addColorStop(0, rgba(shade(accent, 0.3), 1)); g.addColorStop(0.24, rgba(accent, 1));
			g.addColorStop(0.33, rgba(accent.map((c) => Math.min(255, c + 90)), 1)); g.addColorStop(0.43, rgba(accent, 1));
			g.addColorStop(1, rgba(shade(accent, 0.22), 1));
			const band = (y0, y1, grow) => { // slice of the cylinder between two heights
				ctx.beginPath();
				ctx.moveTo(-w - grow, y0); ctx.lineTo(-w - grow, y1);
				ctx.ellipse(0, y1, w + grow, ry, 0, Math.PI, 0, true);
				ctx.lineTo(w + grow, y0);
				ctx.ellipse(0, y0, w + grow, ry, 0, 0, Math.PI, false);
				ctx.closePath();
			};
			ctx.strokeStyle = ink; ctx.lineWidth = 2.5;
			band(0, h, 0); ctx.fillStyle = g; ctx.fill(); ctx.stroke();
			// rods + lugs follow the curve of the shell
			for (let i = 0; i < lugs; i++) {
				const a = Math.PI * ((i + 0.5) / lugs), lx = Math.cos(a) * w * 0.97, ly = Math.sin(a) * ry;
				const lw = Math.max(2, 5.5 * Math.sin(a));
				line([[lx, ly + 2], [lx, ly + h - 2]], 1.6, "#d9d3d5");
				ctx.fillStyle = "#d9d3d5"; ctx.strokeStyle = ink; ctx.lineWidth = 1;
				ctx.beginPath(); ctx.rect(lx - lw / 2, ly + h * 0.34, lw, h * 0.32); ctx.fill(); ctx.stroke();
			}
			const c = ctx.createLinearGradient(-w, 0, w, 0);
			c.addColorStop(0, "#6d676a"); c.addColorStop(0.3, "#ffffff"); c.addColorStop(0.55, "#a9a2a5"); c.addColorStop(1, "#5a5457");
			ctx.strokeStyle = ink; ctx.lineWidth = 1.4;
			band(h - 5, h + 1, 2); ctx.fillStyle = c; ctx.fill(); ctx.stroke();
			// batter head
			ctx.fillStyle = hit > 0.35 ? "#ffffff" : "#ddd6d4";
			ctx.beginPath(); ctx.ellipse(0, -1, w + 2, ry, 0, 0, 6.283); ctx.fill(); ctx.stroke();
			ctx.strokeStyle = "rgba(0,0,0,0.18)"; ctx.beginPath(); ctx.ellipse(0, -1, w * 0.84, ry * 0.78, 0, 0, 6.283); ctx.stroke();
			band(-1, 5, 2); ctx.fillStyle = c; ctx.strokeStyle = ink; ctx.fill(); ctx.stroke();
			ctx.restore();
		};
		// tripod stand
		const stand = (x, y, spread) => {
			tube([[x, -34], [x - spread, -2]], 2.6); tube([[x, -34], [x + spread, -2]], 2.6); tube([[x, -34], [x + spread * 0.2, 0]], 2.6);
			tube([[x, y], [x, -90]], 2.8); tube([[x, -96], [x, -24]], 4.2);
			ctx.fillStyle = steel; ctx.strokeStyle = ink; ctx.lineWidth = 1.2;
			ctx.beginPath(); ctx.rect(x - 4.5, -100, 9, 8); ctx.fill(); ctx.stroke();
			line([[x + 4, -96], [x + 10, -99]], 2.5, steel);
			for (const f of [x - spread, x + spread, x + spread * 0.2]) line([[f - 2.5, -1], [f + 2.5, -1]], 5, ink);
		};

		stand(KIT.crashL[0], KIT.crashL[1], 24);
		stand(KIT.crashR[0], KIT.crashR[1], 26);
		cymbal("crashL", 50);
		cymbal("crashR", 52);

		// body
		const hd = [0, -330 + bang * 20 + breathe];
		const shY = -276 + bang * 6 + breathe;
		const arm = (side) => {
			const hand = side < 0 ? "L" : "R";
			const st = stickAt(hand, pos);
			const sh = [side * 40, shY + 6];
			if (side > 0) st.p[0] += st.lift * 0.75 * Math.max(0, Math.min(1, (152 - st.p[0]) / 65)); // wind up outwards, clear of the upper arm
			const tipP = [st.p[0], st.p[1] - 5 - st.lift];
			const handP = [st.p[0] + st.grip[0], st.p[1] + st.grip[1] - st.lift * 0.85];
			// paused: left hand rests on the tom, right hand twirls the stick
			const handI = side < 0 ? [-84, -238 + breathe] : [94, -288 + breathe * 2];
			const ang = side < 0 ? 2.9 : t * 7;
			const tipI = [handI[0] + Math.cos(ang) * 50, handI[1] + Math.sin(ang) * 50];
			const h = mix2(handI, handP, amt), tip = mix2(tipI, tipP, amt);
			const e = elbow(sh, h, side);
			const back = side > 0 ? (1 - amt) * 0.9 : 0.12;
			const tail = [h[0] - (tip[0] - h[0]) * back, h[1] - (tip[1] - h[1]) * back];
			return { sh, e, h, tip, tail };
		};
		const arms = [arm(-1), arm(1)];
		const body = (x, col) => {
			ctx.fillStyle = col;
			ctx.beginPath();
			ctx.moveTo(-34 - x, -120); ctx.lineTo(-48 - x, shY - x);
			ctx.quadraticCurveTo(0, shY - 24 - x, 48 + x, shY - x);
			ctx.lineTo(34 + x, -120); ctx.closePath(); ctx.fill();
			line([[0, shY], [hd[0], hd[1] + 10]], 20 + x * 2, col);
			ctx.beginPath(); ctx.ellipse(hd[0], hd[1], 26 + x, 31 + x, 0, 0, 6.283); ctx.fill();
		};
		body(3, rim); body(0, ink);
		// sleeveless band shirt: broken stripe
		ctx.fillStyle = bone;
		ctx.fillRect(-22, shY + 24, 18, 4); ctx.fillRect(4, shY + 24, 18, 4);
		ctx.fillRect(-12, shY + 32, 24, 4);

		// long hair, falls over the face and whips with a lag
		drumHair += (bang - drumHair) * Math.min(1, dt * 9);
		const fling = (bang - drumHair) * 34, side = Math.sin(clock.beats * Math.PI) * 9 * amt + Math.sin(t * 1.1) * 2;
		const lock = (x0, x1, len, w) => {
			ctx.beginPath();
			ctx.moveTo(x0 - w, hd[1] - 20);
			ctx.quadraticCurveTo(x1 - w * 1.3, hd[1] + len * 0.4, x1 + side, hd[1] + len - fling);
			ctx.quadraticCurveTo(x1 + w * 1.3, hd[1] + len * 0.4, x0 + w, hd[1] - 20);
			ctx.closePath(); ctx.fill(); ctx.stroke();
		};
		ctx.fillStyle = bone; ctx.strokeStyle = ink; ctx.lineWidth = 1.6;
		ctx.beginPath(); ctx.ellipse(hd[0], hd[1] - 9, 30, 27, 0, Math.PI, 0); ctx.fill();
		lock(-20, -40, 78, 9); lock(20, 40, 78, 9);
		lock(-13, -25, 88, 8); lock(13, 25, 86, 8);
		lock(-5, -11, 74, 7); lock(7, 10, 66, 7);
		// a mouth peeking through
		ctx.fillStyle = ink; ctx.fillRect(-2, hd[1] + 14, 9, 3 + bang * 5);

		// Depth, back to front: side drums + hi-hat, arms, kick, then the rack toms,
		// which sit on top of the kick and closest to the audience.
		for (const x of [-142, -66]) tube([[x, -92], [x, -2]], 2.6);
		drum(-104, -112, 42, 74, 8, 5, 0, 0);
		tube([[-140, -52], [-140, -2]], 2.6);
		stand(KIT.hat[0], KIT.hat[1], 22);
		cymbal("hat", 38);
		// snare in its basket
		tube([[126, -146], [100, -160]], 2.6); tube([[126, -146], [152, -160]], 2.6);
		tube([[126, -148], [126, -30]], 3.4);
		for (const d of [-22, 5, 24]) tube([[126, -36], [126 + d, -2]], 2.6);
		drum(KIT.snare[0], KIT.snare[1], 37, 20, 8, 6, 0, ring("snare", pos, 0.8));

		for (const a of arms) { line([a.sh, a.e, a.h], 22, rim); line([a.sh, a.e, a.h], 16, ink); }
		for (const a of arms) { line([a.tail, a.tip], 6.5, ink); line([a.tail, a.tip], 3.6, "#e3c48f"); }
		for (const a of arms) { ctx.fillStyle = dark; ctx.strokeStyle = ink; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(a.h[0], a.h[1], 8, 0, 6.283); ctx.fill(); ctx.stroke(); }

		// kick drum: spurs, wooden hoop with claws, printed front head
		const kick = ring("kick", pos, 0.7), KY = -72, KR = 71;
		tube([[-50, -34], [-82, -2]], 3.2); tube([[50, -34], [82, -2]], 3.2);
		ctx.fillStyle = rgba(shade(accent, 0.28), 1); ctx.strokeStyle = ink; ctx.lineWidth = 2.5; // shell behind the hoop
		ctx.beginPath(); ctx.ellipse(0, KY - 5, KR - 1, KR, 0, 0, 6.283); ctx.fill(); ctx.stroke();
		const hoop = ctx.createLinearGradient(-KR, KY - KR, KR, KY + KR);
		hoop.addColorStop(0, rgba(accent.map((c) => Math.min(255, c + 70)), 1)); hoop.addColorStop(0.45, rim); hoop.addColorStop(1, rgba(shade(accent, 0.4), 1));
		ctx.fillStyle = hoop;
		ctx.beginPath(); ctx.arc(0, KY, KR, 0, 6.283); ctx.fill(); ctx.stroke();
		const skin = ctx.createRadialGradient(-22, KY - 26, 6, 0, KY, KR - 8);
		skin.addColorStop(0, "#3a3236"); skin.addColorStop(0.55, "#141013"); skin.addColorStop(1, "#070607");
		ctx.fillStyle = skin; ctx.strokeStyle = "#cfc8ca"; ctx.lineWidth = 2;
		ctx.beginPath(); ctx.arc(0, KY, KR - 8, 0, 6.283); ctx.fill(); ctx.stroke();
		for (let i = 0; i < 8; i++) {
			ctx.save();
			ctx.translate(0, KY); ctx.rotate((i + 0.5) * Math.PI / 4);
			ctx.fillStyle = "#d9d3d5"; ctx.strokeStyle = ink; ctx.lineWidth = 1.2;
			ctx.beginPath(); ctx.rect(-4, -KR - 2, 8, 13); ctx.fill(); ctx.stroke();
			ctx.restore();
		}
		ctx.save();
		ctx.translate(0, KY - 8); ctx.scale(0.8 + kick * 0.09, 0.8 + kick * 0.09);
		ctx.fillStyle = rim;
		ctx.beginPath(); ctx.moveTo(0, 38);
		ctx.bezierCurveTo(-58, 0, -38, -44, 0, -18); ctx.bezierCurveTo(38, -44, 58, 0, 0, 38); ctx.fill();
		line([[0, -22], [-8, -6], [7, 5], [-5, 18], [0, 40]], 4.5, "#0d0a0c");
		ctx.restore();
		ctx.fillStyle = bone; ctx.textAlign = "center";
		ctx.font = "15px Impact, 'Arial Narrow Bold', sans-serif";
		ctx.fillText("EMORIOT", 0, KY + 44);

		// rack toms on a mount above the kick, tilted towards the drummer
		tube([[0, KY - KR + 2], [0, -186]], 5);
		tube([[-24, -190], [24, -190]], 3.6);
		drum(KIT.tomL[0], KIT.tomL[1], 39, 43, 5, 5, 0.07, ring("tomL", pos, 0.8));
		drum(KIT.tomR[0], KIT.tomR[1], 39, 43, 5, 5, -0.07, ring("tomR", pos, 0.8));
		ctx.restore();
	}

	// ---------------------------------------------------------------
	// Guitarist's stage routine: jam with the drummer -> walk away -> solo -> walk back.
	// Paused: he strolls back and leans against the kit.
	// x is the distance (px) left of the drummer.
	// ---------------------------------------------------------------
	const g1 = { x: null, mode: "jam", since: 0, dir: 1, flip: -1, walk: 0, phase: 0, rest: 0 };
	const HOLD = { jam: 16, solo: 12 }; // beats
	function updateGuitarist(dt, playing, near, far, lean, s) {
		if (g1.x === null) g1.x = near;
		const setMode = (m) => { g1.mode = m; g1.since = clock.beats; };
		const canWalk = far - near > 70;
		let target = g1.x;
		if (!playing) {
			target = lean;
			if (g1.mode !== "rest") setMode("rest");
		} else {
			if (g1.mode === "rest") setMode("back");
			if (g1.mode === "jam" || g1.mode === "solo") {
				target = g1.mode === "jam" ? near : canWalk ? far : near;
				if (canWalk && clock.beats - g1.since >= HOLD[g1.mode]) setMode(g1.mode === "jam" ? "away" : "back");
			}
			if (g1.mode === "away") target = canWalk ? far : near;
			if (g1.mode === "back") target = near;
		}
		const dist = target - g1.x, moving = Math.abs(dist) > 1.5;
		g1.walk += ((moving ? 1 : 0) - g1.walk) * Math.min(1, dt * 9);
		if (moving) {
			// one step per beat while playing, a lazy stroll when paused
			const speed = STEP * s * (playing ? currentBpm() / 60 : 1.5) * Math.max(0.25, g1.walk);
			const d = Math.min(Math.abs(dist), speed * dt);
			g1.x += Math.sign(dist) * d;
			const facing = dist > 0 ? 1 : -1;       // 1 = facing left (away from the drummer)
			g1.phase += (d / (2 * STEP * s)) * (facing === g1.dir ? 1 : -1);
			if (Math.abs(dist) > 6) g1.dir = facing;
		} else {
			if (g1.mode === "away") setMode("solo");
			if (g1.mode === "back") setMode("jam");
			g1.dir = g1.mode === "jam" ? -1 : 1;
		}
		g1.flip += Math.max(-dt * 7, Math.min(dt * 7, g1.dir - g1.flip));
		g1.rest += ((g1.mode === "rest" && !moving ? 1 : 0) - g1.rest) * Math.min(1, dt * 5);
		// a jump on the first beat of every 8 while standing
		const j = clock.beats % 8;
		const jump = playing && !moving && g1.walk < 0.1 && j < 0.9 ? Math.sin((j / 0.9) * Math.PI) : 0;
		const flip = Math.abs(g1.flip) < 0.12 ? (g1.flip < 0 ? -0.12 : 0.12) : g1.flip;
		return { flip, walk: g1.walk, phase: g1.phase, rest: g1.rest, jump, jam: g1.mode === "jam" && !moving };
	}

	// Overlay canvas for the band: sits above Spotify's panels so it is never hidden.
	// The player bar is the stage: drummer bottom-right, guitarist walks the main view.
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
				? { l: r.left, x: r.right, y: r.bottom, h: r.height }
				: { l: W * 0.2, x: W * 0.8, y: H - 90, h: H * 0.7 };
		}
		dt = dt || 0;
		clock.amt += ((playing ? 1 : 0) - clock.amt) * Math.min(1, dt * 6);
		if (playing) clock.beats += (dt * currentBpm()) / 60;

		const width = anchor.x - anchor.l;
		const figH = Math.max(120, Math.min(anchor.h * 0.38, 270, width * 0.45));
		const s = figH / 420, fy = anchor.y + 4 * s;
		const dx = anchor.x - 202 * s;                      // drummer
		const near = 385 * s, lean = 245 * s;
		const far = Math.max(near, dx - (anchor.l + Math.max(width * 0.32, 235 * s)));
		if (g1.x !== null) g1.x = Math.min(g1.x, far);      // window got smaller
		const pose = updateGuitarist(dt, playing, near, far, lean, s);
		const gx = dx - g1.x;
		drawSpot(pctx, dx, fy - 215 * s, 205 * s, 0.8);
		drawSpot(pctx, gx, fy - 270 * s, 165 * s, 0.75);
		drawDrummer(t, dt, pctx, dx, fy, figH);
		drawPunk(t, dt, pctx, gx, fy, figH, pose);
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

		// The band (own overlay canvas, above the UI)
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
	ready = true;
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
