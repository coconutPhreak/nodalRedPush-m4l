// Nodal Red Push Skin — screen renderer for the skin device (M2). The only code
// that talks to the Push display. No text: Push's own rows show the bank,
// the encoder names and values; this draws one picture per bank.
// Messages from the device script:
//   setaccent r g b           track colour (0..1)
//   warn <text…>              a problem (only "NodalRed2x not loaded"), "" clears
//   scene <kind> <hi> v…      what to draw; hi = touched encoder (0–7) or -1
//   slot <letter>             the selected slot (A–D), drawn small in the right margin of every bank
//   toast <text…>             a short note over the middle (a step button's new value), "" clears
//   bang                      draw and output "jit_matrix <name>" to [live.push]
// Kinds and values (plugin raw values, from 0):
//   osc    w1 w2 pitch fine fm pw mix sync
//   filter cutoff res type
//   adsr   a d s r
//   adsr2  fa fd fs fr aa ad as ar              (filter env left, amp env right; hi 0–3 / 4–7)
//   modenv a d amount
//   lfo    rate div amount wave syncOn          (LFO 1)
//   lfo2   rate div dest range syncOn            (LFO 2 / arp)
//   patches selected loaded                      (names: SKIN_PATCH_NAMES, built in, then from "patchnames n…")
//   patchnames <name…>        the patch list
//   none
autowatch = 1;
inlets = 1;
outlets = 1;

var W = 960, H = 160;
var STRIP = [0, 23, 960, 118];   // ours: rows 23–141 (Push draws above and below)
// Push draws the encoders' values in the top of the strip: at TOP 48 the value
// text overlapped the pictures by about half its height (seen on Push), so the
// pictures start at 62. Bottom: 4 px clear of Push's lower row at 141.
var TOP = 62, BOT = 137, PAD = 2;
var X0 = 24, X1 = 936;
var layer = new MGraphics(W, H);
var outMatrix = new JitterMatrix(4, "char", W, H);

var accent = [0.94, 0.6, 0.48], warning = "", kind = "none", hi = -1, v = [], slotName = "";
var DIM = [0.22, 0.22, 0.21], MID = [0.45, 0.45, 0.43];

function setaccent(r, g, b) { accent = [r, g, b]; }
// the patch list, sent by the device script whenever it reads the user bank
function patchnames() { SKIN_PATCH_NAMES = arrayfromargs(arguments).map(String); }
function slot(L) { slotName = String(L || ""); }
function warn() { warning = arrayfromargs(arguments).join(" "); }
var toastText = "";
function toast() { toastText = arrayfromargs(arguments).join(" "); }
// "scene kind hi v…" as separate atoms, or as one string "kind hi v…"
function scene() {
	var a = arrayfromargs(arguments);
	if (a.length === 1) a = String(a[0]).split(" ");
	kind = String(a[0]); hi = a[1] | 0; v = a.slice(2).map(Number);
}

function rgb(c, a) { layer.set_source_rgba(c[0], c[1], c[2], a === undefined ? 1 : a); }
function box(x, y, w, h, c, a) { rgb(c, a); layer.rectangle(x, y, w, h); layer.fill(); }
function vline(x, c, a) { box(Math.round(x), TOP - PAD, 1, BOT - TOP + 2 * PAD, c, a); }
function hline(y, x0, x1, c, a) { box(x0, Math.round(y), x1 - x0, 1, c, a); }
function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }

// polyline of f(t), t 0..1, over [x0, x1] × [y0, y1] (f: -1..1, +1 at the top)
function plot(f, x0, x1, y0, y1, c, width, n) {
	n = n || Math.round(x1 - x0);
	var mid = (y0 + y1) / 2, amp = (y1 - y0) / 2;
	layer.set_line_width(width || 2.5);
	rgb(c, c[3]);
	for (var i = 0; i <= n; i++) {
		var t = i / n, x = x0 + t * (x1 - x0), y = mid - amp * clamp(f(t), -1, 1);
		if (i === 0) layer.move_to(x, y); else layer.line_to(x, y);
	}
	layer.stroke();
}

// fixed pseudo-random values (same picture every time)
function rnd(i) { var s = Math.sin(i * 78.233 + 12.9898) * 43758.5453; s -= Math.floor(s); return s * 2 - 1; }

// one cycle of a wave at phase p (0..1), -1..1
function wave(kind, p, pw, cyc) {
	p = p - Math.floor(p);
	switch (kind) {
		case "pulse": return p < pw ? 1 : -1;
		case "saw": return 1 - 2 * p;
		case "tri": return p < 0.5 ? 4 * p - 1 : 3 - 4 * p;
		case "sine": return Math.sin(2 * Math.PI * p);
		case "square": return p < 0.5 ? 1 : -1;
		case "noise": return rnd(Math.floor(p * 24) + cyc * 24);
	}
	return 0;
}

// ---------- Oscillators: Osc 1 left, Osc 2 right ----------
var OSC1 = ["pulse", "saw", "tri", "sine"], OSC2 = ["pulse", "saw", "tri", "noise"];
function drawOsc() {
	var w1 = OSC1[v[0]] || "saw", w2 = OSC2[v[1]] || "saw";
	var semis = (v[2] - 60) + (v[3] - 64) / 64, ratio = clamp(Math.pow(2, semis / 12), 1 / 8, 16);
	var fm = v[4] / 127, pw = 0.5 - 0.45 * v[5] / 127, mix = v[6] / 127, sync = v[7] > 0;
	var gap = 24, half = (X1 - X0 - gap) / 2, ax = X0, bx = X0 + half + gap;
	// touched: 0 Osc1 wave, 4 FM -> Osc 1; 1–3 Osc 2 wave/pitch/fine -> Osc 2; 5 PW, 6 Mix -> both
	var t1 = hi === 0 || hi === 4 || hi === 5 || hi === 6, t2 = (hi >= 1 && hi <= 3) || hi === 5 || hi === 6;
	if (t1) box(ax, TOP - PAD, half, BOT - TOP + 2 * PAD, accent, 0.14);
	if (t2) box(bx, TOP - PAD, half, BOT - TOP + 2 * PAD, accent, 0.14);
	hline((TOP + BOT) / 2, ax, ax + half, DIM); hline((TOP + BOT) / 2, bx, bx + half, DIM);
	var CYC = 2; // Osc 1 cycles shown; Osc 2 runs at its pitch ratio, reset each Osc 1 cycle when synced
	// below 0 semitones the true ratio soon shows only a sliver of Osc 2, so the
	// cycles shown shrink at a fifth of the rate: every step still changes the
	// picture, and -60 shows one full cycle. 0 and up: the true ratio.
	var cyc2 = semis < 0 ? CYC * Math.pow(2, 0.2 * semis / 12) : CYC * ratio;
	function o2(t) {
		var ph = sync ? (t * CYC - Math.floor(t * CYC)) * ratio : t * cyc2;
		return wave(w2, ph, pw, Math.floor(ph));
	}
	function o1(t) { return wave(w1, t * CYC + fm * 0.25 * Math.sin(2 * Math.PI * t * CYC * ratio), pw, 0); }
	// level: Mix 0 = Osc 1 only, 127 = Osc 2 only
	var l1 = 1 - mix, l2 = mix;
	// mix: each oscillator's brightness is its level (never fully dark)
	plot(o1, ax + 6, ax + half - 6, TOP, BOT, accent.concat([0.3 + 0.7 * Math.min(1, 2 * l1)]), 2.5, w1 === "pulse" ? 600 : 0);
	plot(o2, bx + 6, bx + half - 6, TOP, BOT, accent.concat([0.3 + 0.7 * Math.min(1, 2 * l2)]), 2.5, w2 === "pulse" || w2 === "noise" || sync ? 900 : 0);
}

// ---------- Filter: response over 10 octaves around the cutoff range ----------
function lp2(w, q) { return 1 / Math.sqrt((1 - w * w) * (1 - w * w) + (w / q) * (w / q)); }
function response(type, w, q) {
	switch (type) {
		case 0: return lp2(w, q);                                  // LP 12
		case 1: return lp2(w, q) * lp2(w, 0.71);                   // LP 24 (second stage flat to the cutoff, so the knee is sharp)
		case 2: return lp2(1 / w, q) * lp2(1 / w, 0.71);           // HP 24
		case 3: return (w / q) * lp2(w, q);                        // band pass
		case 4: return Math.abs(1 - w * w) * lp2(w, q) * lp2(w / 2, 0.7); // notch + LP
	}
	return 1;                                                      // off
}
// Height = amplitude, not dB: a dB scale in this wide, low strip makes 12 and
// 24 dB/oct look alike. Amplitude 1 (the pass band) sits at FILTER_UNITY of the
// height, a resonance peak rises above it (compressed smoothly toward the top), and the
// slope past the cutoff shows the order: 12 dB keeps a long tail, 24 dB drops
// almost straight down. The width spans FILTER_OCTAVES octaves; faint lines
// mark each octave from the cutoff.
var FILTER_OCTAVES = 6, FILTER_UNITY = 0.55;
// linear up to 1, then easing into the top with the same slope at 1 (no kink)
function filterHeight(m) {
	var U = FILTER_UNITY;
	if (m <= 1) return U * m;
	var L = Math.log(m), c = (1 - U) / U; // slope U at m = 1, like the linear part
	return U + (1 - U) * L / (L + c);
}
function drawFilter() {
	var cut = v[0] / 127, q = 0.6 + 10 * Math.pow(v[1] / 127, 2), type = v[2] | 0;
	var xc = X0 + (X1 - X0) * (0.08 + 0.84 * cut), oct = (X1 - X0) / FILTER_OCTAVES;
	function y(m) { return BOT - (BOT - TOP) * filterHeight(m); }
	for (var g = -FILTER_OCTAVES; g <= FILTER_OCTAVES; g++) { // octave lines
		var gx = xc + g * oct;
		if (g && gx > X0 && gx < X1) vline(gx, DIM, 0.6);
	}
	hline(y(1), X0, X1, DIM);
	vline(xc, hi === 0 ? accent : MID, hi === 0 ? 0.9 : 0.5);
	var pts = [];
	for (var x = X0; x <= X1; x += 2) {
		var w = Math.pow(2, (x - xc) / oct);
		pts.push([x, y(response(type, w, q))]);
	}
	// area under the curve, brighter when type or resonance is touched
	rgb(accent, hi === 1 || hi === 2 ? 0.3 : 0.12);
	layer.move_to(X0, BOT);
	for (var i = 0; i < pts.length; i++) layer.line_to(pts[i][0], pts[i][1]);
	layer.line_to(X1, BOT); layer.close_path(); layer.fill();
	layer.set_line_width(3);
	rgb(accent);
	for (i = 0; i < pts.length; i++) if (i) layer.line_to(pts[i][0], pts[i][1]); else layer.move_to(pts[i][0], pts[i][1]);
	layer.stroke();
}

// ---------- envelopes ----------
// ADSR: each time segment up to a fifth of the width, sustain held for the rest
function drawAdsr() { adsrIn(X0, X1, v, hi >= 0 && hi < 4 ? hi : -1, 1); }
// both envelopes: filter env under encoders 1–4, amp env under 5–8
function drawAdsr2() {
	var mid = (X0 + X1) / 2, gap = 24;
	adsrIn(X0, mid - gap, v.slice(0, 4), hi >= 0 && hi < 4 ? hi : -1, hi >= 4 ? 0.45 : 1);
	adsrIn(mid + gap, X1, v.slice(4, 8), hi >= 4 && hi < 8 ? hi - 4 : -1, hi >= 0 && hi < 4 ? 0.45 : 1);
}
// one ADSR over [x0, x1]; k = lit stage; fade < 1 dims the curve (the other envelope is touched)
function adsrIn(x0, x1, e, k, fade) {
	var w = x1 - x0, seg = w / 4.6, a = seg * e[0] / 127, d = seg * e[1] / 127, r = seg * e[3] / 127;
	var sy = BOT - (BOT - TOP) * e[2] / 127, hold = w - a - d - r;
	var pts = [[x0, BOT], [x0 + a, TOP], [x0 + a + d, sy], [x0 + a + d + hold, sy], [x1, BOT]];
	stages(pts, k, x0, x1, fade, ["att", "exp", "lin", "exp"]);
}
// Segment shapes, as an analog envelope moves: "att" rises like a charging
// capacitor (fast, then easing into the peak), "exp" falls (or rises) toward
// its target fast first, then slowly; "lin" is straight (sustain).
var ENV_CURVE = { att: 2.2, exp: 4.5 };
function curveAt(shape, t) {
	if (shape === "lin" || !ENV_CURVE[shape]) return t;
	var c = ENV_CURVE[shape];
	return (1 - Math.exp(-c * t)) / (1 - Math.exp(-c));
}
function segmentTo(p, q, shape) {
	var n = Math.max(2, Math.round(Math.abs(q[0] - p[0]) / 3));
	for (var j = 1; j <= n; j++) {
		var t = j / n;
		layer.line_to(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * curveAt(shape, t));
	}
}
// Mod env: attack, decay, amount up or down from the centre
function drawModEnv() {
	var w = X1 - X0, seg = w / 2.2, a = seg * v[0] / 127, d = seg * v[1] / 127;
	var mid = (TOP + BOT) / 2, peak = mid - (BOT - TOP) / 2 * (v[2] - 64) / 64;
	hline(mid, X0, X1, DIM);
	var pts = [[X0, mid], [X0 + a, peak], [X0 + a + d, mid], [X1, mid]];
	stages(pts, hi === 0 ? 0 : hi === 1 ? 1 : -1, X0, X1, 1, ["att", "exp", "lin"]);
	if (hi === 2) { box(X0, Math.min(mid, peak), w, Math.abs(peak - mid), accent, 0.14); }
}
// pts: corner points; shapes[i]: the curve from pts[i] to pts[i+1] (curveAt)
function stages(pts, k, x0, x1, fade, shapes) {
	var a = fade === undefined ? 1 : fade, i, base = pts[0][1];
	hline(BOT, x0, x1, DIM);
	if (k >= 0) { var xa = pts[k][0], xb = pts[k + 1][0]; box(xa, TOP - PAD, Math.max(2, xb - xa), BOT - TOP + 2 * PAD, accent, 0.25); }
	function path() {
		layer.move_to(pts[0][0], pts[0][1]);
		for (i = 1; i < pts.length; i++) segmentTo(pts[i - 1], pts[i], shapes[i - 1]);
	}
	rgb(accent, 0.1 * a); // faint area between the curve and its resting level
	path(); layer.line_to(pts[pts.length - 1][0], base); layer.line_to(pts[0][0], base); layer.close_path(); layer.fill();
	layer.set_line_width(3);
	rgb(accent, a);
	path();
	layer.stroke();
}

// ---------- LFOs ----------
var DIV_CYCLES = [0.5, 1, 2, 4, 8, 16 / 3, 16]; // cycles per bar: 2/1 … 1/16
var LFO1 = ["sh", "saw", "tri", "square", "smooth"];
function cyclesOf(rate, div, synced) { return synced ? DIV_CYCLES[div] || 1 : 0.5 + 15.5 * Math.pow(rate / 127, 2); }
function beatGrid() { for (var b = 1; b < 4; b++) vline(X0 + (X1 - X0) * b / 4, DIM); }
function lfoShape(name, ph) {
	var n = Math.floor(ph * 3), f = ph * 3 - n; // S&H / smooth: three values per cycle
	if (name === "sh") return rnd(n);
	if (name === "smooth") { var k = (1 - Math.cos(Math.PI * f)) / 2; return rnd(n) * (1 - k) + rnd(n + 1) * k; }
	return wave(name, ph, 0.5, 0);
}
function drawLfo1() {
	var synced = v[4] > 0, cyc = cyclesOf(v[0], v[1], synced), amt = 0.12 + 0.88 * v[2] / 127, name = LFO1[v[3]] || "tri";
	// touched: 0 rate, 1 clock -> speed; 2 amount; 3 wave
	if (synced) beatGrid();
	hline((TOP + BOT) / 2, X0, X1, DIM);
	if (hi === 2) box(X0, (TOP + BOT) / 2 - (BOT - TOP) / 2 * amt, X1 - X0, (BOT - TOP) * amt, accent, 0.12);
	if (hi === 0 || hi === 1 || hi === 3) box(X0, TOP - PAD, (X1 - X0) / cyc, BOT - TOP + 2 * PAD, accent, 0.14); // one cycle
	plot(function (t) { return amt * lfoShape(name, t * cyc); }, X0, X1, TOP, BOT, accent, 2.5, name === "sh" || name === "square" || name === "saw" ? 2000 : 0);
}
// LFO 2 dest raw: 0 Down, 1 Up, 2 Up/Dn, 5 Random, 6 Echo, 8 (arp) · 3 Amp, 4 Osc 1+2, 7 Filter (triangle LFO)
var ARP = { 0: "down", 1: "up", 2: "updown", 5: "random", 6: "echo", 8: "up" };
function drawLfo2() {
	var synced = v[4] > 0, cyc = cyclesOf(v[0], v[1], synced), mode = ARP[v[2]];
	if (synced) beatGrid();
	if (!mode) {
		hline((TOP + BOT) / 2, X0, X1, DIM);
		if (hi === 0 || hi === 1) box(X0, TOP - PAD, (X1 - X0) / cyc, BOT - TOP + 2 * PAD, accent, 0.14);
		plot(function (t) { return wave("tri", t * cyc + 0.25, 0.5, 0); }, X0, X1, TOP, BOT, accent, 2.5);
		return;
	}
	// arp: notes as steps, one step per half cycle, over 1–4 octaves (3 notes each)
	var oct = 1 + Math.min(3, Math.floor(v[3] / 32)), notes = [];
	for (var o = 0; o < oct; o++) for (var k = 0; k < 3; k++) notes.push(o * 12 + [0, 4, 7][k]);
	var seq = [], n = notes.length, i;
	if (mode === "up") seq = notes.slice();
	else if (mode === "down") seq = notes.slice().reverse();
	else if (mode === "updown") seq = notes.concat(notes.slice(1, n - 1).reverse());
	else if (mode === "random") for (i = 0; i < 2 * n; i++) seq.push(notes[Math.floor((rnd(i + 7) + 1) / 2 * n) % n]);
	else for (i = 0; i < n; i++) seq.push(notes[i], notes[i]); // echo: each note repeated
	var steps = clamp(Math.round(cyc * 2), 2, 64), sw = (X1 - X0) / steps, span = 12 * oct + 7;
	var rowH = (BOT - TOP) / (span / 2 + 1);
	if (hi === 3) box(X0, TOP - PAD, X1 - X0, BOT - TOP + 2 * PAD, accent, 0.1);
	for (i = 0; i < steps; i++) {
		var note = seq[i % seq.length], y = BOT - rowH - (BOT - TOP - rowH) * note / span;
		var echo = mode === "echo" && i % 2 === 1;
		box(X0 + i * sw + 1, y, Math.max(2, sw - 3), Math.max(4, rowH * 0.8), accent, echo ? 0.4 : 1);
	}
}

// ---------- Patches: a list of names around the selected one (the only text besides the warning) ----------
// Push hides its encoder labels and values on this bank (skin_main.js
// viewWantHook), so the list uses the whole strip.
var ROWS = 5, LIST_TOP = 26, LIST_BOT = 139;
function drawPatches() {
	var names = typeof SKIN_PATCH_NAMES === "undefined" ? [] : SKIN_PATCH_NAMES;
	var sel = v[0] | 0, loaded = v[1], rh = (LIST_BOT - LIST_TOP) / ROWS, first = sel - Math.floor(ROWS / 2);
	layer.select_font_face("Arial Bold");
	layer.set_font_size(18);
	for (var r = 0; r < ROWS; r++) {
		var i = first + r, y = LIST_TOP + r * rh;
		if (i < 0 || i >= names.length) continue;
		if (i === sel) box(X0, y + 1, X1 - X0, rh - 2, accent, hi === 0 ? 0.45 : 0.3);
		if (i === loaded) box(X0 + 8, y + rh / 2 - 4, 8, 8, accent);           // the patch in slot A
		rgb(i === sel ? [1, 1, 1] : [0.55, 0.55, 0.53]);
		layer.move_to(X0 + 28, y + rh / 2 + 6);
		layer.show_text((i + 1) + "   " + names[i]);
	}
}

// the selected slot's letter, in the strip's right margin (right of X1, below Push's value text)
function drawSlot() {
	if (!slotName) return;
	layer.select_font_face("Arial Bold");
	layer.set_font_size(14);
	rgb(accent);
	var ext = layer.text_measure(slotName);
	layer.move_to(W - 12 - ext[0] / 2, TOP + 12);
	layer.show_text(slotName);
}

function bang() {
	knobsShown = false;
	layer.identity_matrix();
	rgb([0, 0, 0]);
	layer.rectangle(STRIP[0], STRIP[1], STRIP[2], STRIP[3]); // opaque black first (alpha blending)
	layer.fill();
	if (warning) {
		layer.select_font_face("Arial Bold");
		rgb([0.8, 0.8, 0.77]);
		layer.set_font_size(12); layer.move_to(X0, 90); layer.show_text(warning);
	} else if (kind === "patches" && knobsReady()) drawPatchesNord();
	else if (kind !== "patches" && anyKnob() && knobsReady()) { drawKnobs(); knobSlot(); }
	else if (kind === "osc") drawOsc();
	else if (kind === "filter") drawFilter();
	else if (kind === "adsr") drawAdsr();
	else if (kind === "adsr2") drawAdsr2();
	else if (kind === "modenv") drawModEnv();
	else if (kind === "lfo") drawLfo1();
	else if (kind === "lfo2") drawLfo2();
	else if (kind === "patches") drawPatches();
	drawKnobTextsSmall();
	if (!knobsShown) drawSlot();
	if (toastText && !warning) drawToast(toastText);
	var img = new Image(layer);
	img.tonamedmatrix(outMatrix.name);
	outlet(0, "jit_matrix", outMatrix.name);
}
