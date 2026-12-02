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
	text(env.label, x0, y0 - 4, 10);
}

function bang() {
	frames++;
	layer.identity_matrix();
	layer.select_font_face("Arial Bold");
	rgb([0, 0, 0]);
	layer.rectangle(STRIP[0], STRIP[1], STRIP[2], STRIP[3]); // opaque black first (alpha blending)
	layer.fill();

	rgb([1, 1, 1]);
	text(title, 24, 62, 14);
	rgb(TXT);
	for (var i = 0; i < lines.length; i++) if (lines[i]) text(lines[i], 24, 84 + i * 16, 11);
	drawEnv(640, 66, 300, 60);
	rgb(DIM);
	text("frame " + frames, 24, 139, 9);

	var img = new Image(layer);
	img.tonamedmatrix(outMatrix.name);
	outlet(0, "jit_matrix", outMatrix.name);
}
