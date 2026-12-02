// Nodal Red Push Skin — renderer. The only code that talks to the Push display.
// The device script sends setters, then "bang".
// Output: "jit_matrix <name>" to [live.push]. Only rows 23–141 are ours; Push
// draws its own rows above and below, and the encoders' small values near the
// top of the strip.
autowatch = 1;
inlets = 1;
outlets = 1;

var W = 960, H = 160;
var STRIP = [0, 23, 960, 118]; // x, y, w, h
var layer = new MGraphics(W, H);
var outMatrix = new JitterMatrix(4, "char", W, H);

var title = "", lines = ["", "", ""], accent = [0.94, 0.6, 0.48];
var env = null; // { a, d, s, r (0–127), hi (stage 0–3 or -1), label }
var frames = 0;

function settitle() { title = arrayfromargs(arguments).join(" "); }
function setline(n) { lines[n | 0] = arrayfromargs(arguments).slice(1).join(" "); }
function setaccent(r, g, b) { accent = [r, g, b]; }
function clearenv() { env = null; }

// ---------- panel mode (the skin device) ----------
// SKIN_DIR / SKIN_PANEL come from the skin device's prelude (tools/skin_params.py).
// Each of the 8 columns (one per encoder) shows its control's piece of the
// plugin's panel, with the knob frame for the current value or the lit LED on top.
var cells = [];                  // column -> { key, raw, touched }
var imgs = null, imgTried = false, drawErr = false;
function cell(c, key, raw, touched) { cells[c | 0] = { key: String(key), raw: +raw, touched: touched | 0 }; }
function clearcells() { cells = []; }

// Max's Image gives a 32x32 placeholder (and posts "sketch_image: can't find
// file") when it can't find a file, so a file counts as loaded only at its
// real size. Tried in order: the device's own folder (the install step copies
// the images there), then the installed skin folder.
var RENDER_PATCHER = this.patcher;
function imageDirs() {
	var dirs = [], fp = String((RENDER_PATCHER && RENDER_PATCHER.filepath) || "");
	if (fp.lastIndexOf("/") >= 0) dirs.push(fp.substring(0, fp.lastIndexOf("/") + 1));
	dirs.push("Macintosh HD:" + SKIN_DIR + "/", SKIN_DIR + "/");
	return dirs;
}
function loadImage(file, w, h) {
	var dirs = imageDirs(), seen = [];
	for (var i = 0; i < dirs.length; i++) {
		try {
			var im = new Image(dirs[i] + file);
			if (im.size && im.size[0] === w && im.size[1] === h) return im;
			seen.push(dirs[i] + file + " -> " + (im.size ? im.size.join("x") : "?"));
		} catch (e) { seen.push(dirs[i] + file + " -> " + e); }
	}
	post("NodalRender: " + file + " not loaded: " + seen.join(" | ") + "\n");
	return null;
}
function loadImages() {
	imgTried = true;
	if (typeof SKIN_PANEL === "undefined") return;
	var bg = loadImage("background.png", 3200, 1224), kn = loadImage("knob.png", 1680, 1200),
		led = loadImage("button_round.png", 31, 62);
	if (!bg || !kn || !led) { post("NodalRender: panel pictures off, text view\n"); return; }
	imgs = { bg: bg, knob: kn, led: led };
	post("NodalRender: skin images loaded (" + bg.size.join("x") + ", " + kn.size.join("x") + ", " + led.size.join("x") + ")\n");
}

// draw part s = [x, y, w, h] of an image into d = [x, y, w, h]
function drawImg(img, s, d) {
	if (!drawErr) {
		try { layer.image_surface_draw(img, s, d); return; }
		catch (e) { drawErr = true; post("NodalRender: image_surface_draw failed (" + e + "), using the clip fallback\n"); }
	}
	var kx = d[2] / s[2], ky = d[3] / s[3];
	layer.save();
	layer.rectangle(d[0], d[1], d[2], d[3]);
	layer.clip();
	layer.translate(d[0] - s[0] * kx, d[1] - s[1] * ky);
	layer.scale(kx, ky);
	layer.set_source_surface(img, 0, 0);
	layer.paint();
	layer.restore();
}

var PANEL_TOP = 40; // Push draws the encoders' small values above this
function drawPanel() {
	var cw = 120, h = 141 - PANEL_TOP;
	for (var c = 0; c < 8; c++) {
		var ce = cells[c], pn = ce && SKIN_PANEL[ce.key];
		if (!pn) continue;
		var r = pn.rect, sc = Math.min((cw - 4) / r[2], (h - 2) / r[3]);
		var dw = r[2] * sc, dh = r[3] * sc, dx = c * cw + (cw - dw) / 2, dy = PANEL_TOP + (h - dh) / 2;
		drawImg(imgs.bg, r, [dx, dy, dw, dh]);
		if (pn.knob) {
			var f = Math.max(0, Math.min(127, Math.round((ce.raw - pn.min) / (pn.max - pn.min) * 127)));
			drawImg(imgs.knob, [(f % 14) * 120, Math.floor(f / 14) * 120, 120, 120],
				[dx + (pn.knob[0] - r[0]) * sc, dy + (pn.knob[1] - r[1]) * sc, 120 * sc, 120 * sc]);
		}
		for (var i = 0; i < pn.leds.length; i++) {
			var l = pn.leds[i];
			if (pn.leds.length === 1 ? !(ce.raw > 0) : l[0] !== ce.raw) continue;
			drawImg(imgs.led, [0, 31, 31, 31], [dx + (l[1] - r[0]) * sc, dy + (l[2] - r[1]) * sc, 31 * sc, 31 * sc]);
		}
		if (ce.touched) {
			rgb(accent);
			layer.set_line_width(2);
			layer.rectangle(dx - 2, dy - 2, dw + 4, dh + 4);
			layer.stroke();
		}
	}
}
function setenv(a, d, s, r, hi) { env = { a: a, d: d, s: s, r: r, hi: hi | 0, label: arrayfromargs(arguments).slice(5).join(" ") }; }

function rgb(c, a) { layer.set_source_rgba(c[0], c[1], c[2], a === undefined ? 1 : a); }
function text(s, x, y, size) { layer.set_font_size(size); layer.move_to(x, y); layer.show_text(String(s)); }

var TXT = [0.8, 0.8, 0.77], DIM = [0.25, 0.25, 0.24];

// ADSR: each time segment up to a quarter of the width, sustain held for a fixed stretch.
function drawEnv(x0, y0, w, h) {
	if (!env) return;
	var seg = w / 4.4, ax = seg * env.a / 127, dx = seg * env.d / 127, rx = seg * env.r / 127;
	var top = y0, bot = y0 + h, sy = bot - h * env.s / 127, hold = w - ax - dx - rx;
	var pts = [[x0, bot], [x0 + ax, top], [x0 + ax + dx, sy], [x0 + ax + dx + hold, sy], [x0 + w, bot]];
	// pts[0..4]; stage k spans pts[k]..pts[k+1] (k: 0 A, 1 D, 2 S, 3 R)
	rgb(DIM);
	layer.rectangle(x0, bot, w, 1); layer.fill();
	if (env.hi >= 0) {
		rgb(accent, 0.25);
		var xa = pts[env.hi][0], xb = pts[env.hi + 1][0];
		layer.rectangle(xa, top - 2, Math.max(2, xb - xa), h + 4); layer.fill();
	}
	layer.set_line_width(3);
	rgb(accent);
	layer.move_to(pts[0][0], pts[0][1]);
	for (var i = 1; i < pts.length; i++) layer.line_to(pts[i][0], pts[i][1]);
	layer.stroke();
	rgb(TXT);
	if (env.label) text(env.label, x0, y0 - 4, 10);
}

function bang() {
	frames++;
	layer.identity_matrix();
	layer.select_font_face("Arial Bold");
	rgb([0, 0, 0]);
	layer.rectangle(STRIP[0], STRIP[1], STRIP[2], STRIP[3]); // opaque black first (alpha blending)
	layer.fill();

	if (!imgTried) loadImages();
	if (imgs && cells.length) {
		drawPanel();
		rgb(TXT);
		if (lines[0]) text(lines[0], 24, 36, 10); // warnings only: the panel fills the rest
		var pimg = new Image(layer);
		pimg.tonamedmatrix(outMatrix.name);
		outlet(0, "jit_matrix", outMatrix.name);
		return;
	}
	rgb([1, 1, 1]);
	text(title, 24, 62, 14);
	rgb(TXT);
	for (var i = 0; i < lines.length; i++) if (lines[i]) text(lines[i], 24, 84 + i * 16, 11);
	drawEnv(640, 66, 300, 60);


	var img = new Image(layer);
	img.tonamedmatrix(outMatrix.name);
	outlet(0, "jit_matrix", outMatrix.name);
}
