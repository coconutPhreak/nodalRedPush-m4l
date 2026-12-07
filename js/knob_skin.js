// ---------- knob skin ----------
// The NodalRed2x skin's own knobs on Push: a panel-coloured band over the whole
// strip (Push's encoder names and values hidden), per encoder the skin's scale ring with the
// knob turned to the value, or the skin's LEDs for short lists and switches.
// Pictures come from tools/knob_assets.py (KNOB_LAYOUT in the prelude): opaque
// PNGs in the device folder. If they can't be loaded, the old pictures stay.
//   knobs <hi> t a b ×8     per encoder: t 0 empty, 1 knob (a frame 0–127, b ring tile),
//                           2 LEDs (a count, b lit index; count 1 = a switch, b 0/1)
var knobCells = [], KI = null, knobTried = false, knobErr = false;
function knobs() {
	var a = arrayfromargs(arguments);
	if (a.length === 1) a = String(a[0]).split(" ");
	a = a.map(Number);
	knobCells = [];
	for (var c = 0; c < 8; c++) knobCells.push([a[1 + 3 * c] | 0, a[2 + 3 * c] | 0, a[3 + 3 * c] | 0]);
}

var KNOB_PATCHER = this.patcher;
function knobDirs() {
	var dirs = [], fp = String((KNOB_PATCHER && KNOB_PATCHER.filepath) || "");
	fp = fp.replace(/^[^\/]*:/, "");                       // "Macintosh HD:/Users/…" -> "/Users/…"
	if (fp.lastIndexOf("/") >= 0) dirs.push(fp.substring(0, fp.lastIndexOf("/") + 1));
	if (typeof KNOB_DIR_BUILT !== "undefined" && dirs.indexOf(KNOB_DIR_BUILT) < 0) dirs.push(KNOB_DIR_BUILT);
	return dirs;
}
function okSize(im, wh) { return im && im.size && im.size[0] === wh[0] && im.size[1] === wh[1]; }
// three ways to get a PNG into an Image; the first that gives the real size wins
function knobImage(file) {
	var wh = KNOB_LAYOUT.sizes[file], dirs = knobDirs(), seen = [];
	for (var i = 0; i < dirs.length; i++) {
		var path = dirs[i] + file;
		try { var a = new Image(path); if (okSize(a, wh)) { knobLog(file + ": Image(path)"); return a; } seen.push("Image " + (a.size || "?")); }
		catch (e) { seen.push("Image " + e); }
		try { var b = new Image("Macintosh HD:" + path); if (okSize(b, wh)) { knobLog(file + ": Image(HD path)"); return b; } seen.push("HD " + (b.size || "?")); }
		catch (e2) { seen.push("HD " + e2); }
		try {
			var m = new JitterMatrix(4, "char", wh[0], wh[1]);
			m.adapt = 1;
			m.importmovie(path);
			var c = new Image(wh[0], wh[1]);
			c.fromnamedmatrix(m.name);
			if (okSize(c, wh) && String(m.dim) === String(wh)) { knobLog(file + ": importmovie"); return c; }
			seen.push("importmovie " + m.dim);
		} catch (e3) { seen.push("importmovie " + e3); }
	}
	knobLog(file + " NOT loaded (" + dirs.join(", ") + "): " + seen.join(" | "));
	return null;
}
function knobLog(s) { post("NodalKnobs: " + s + "\n"); }
function knobsReady() {
	if (!knobTried) {
		knobTried = true;
		if (typeof KNOB_LAYOUT === "undefined") return false;
		var beds = knobImage("nrk_beds.png"), kn = knobImage("nrk_knobs.png"), leds = knobImage("nrk_leds.png"), logo = knobImage("nrk_logo.png");
		if (beds && kn && leds && logo) { KI = { beds: beds, knobs: kn, leds: leds, logo: logo }; knobLog("knob skin on"); }
		else knobLog("knob skin off: the bank pictures stay");
	}
	return !!KI;
}

// part s = [x, y, w, h] of an image into d = [x, y, w, h]
function knobDraw(img, s, d) {
	if (!knobErr) {
		try { layer.image_surface_draw(img, s, d); return; }
		catch (e) { knobErr = true; knobLog("image_surface_draw failed (" + e + "), drawing through set_source_surface"); }
	}
	// (Max's JS MGraphics has no clip: fill just the part, painted with the image)
	var kx = d[2] / s[2], ky = d[3] / s[3];
	layer.save();
	layer.translate(d[0] - s[0] * kx, d[1] - s[1] * ky);
	layer.scale(kx, ky);
	layer.set_source_surface(img, 0, 0);
	layer.rectangle(s[0], s[1], s[2], s[3]);
	layer.fill();
	layer.restore();
}

// Push's own encoder names and values are hidden (skin_main.js viewWantHook), so
// the panel uses the whole strip: per encoder the value on top, the knob (or a
// list of LEDs with the choices' names), and the name on a blue label below,
// like the plugin's panel.
//   ktext name^value^item~item…|…   per encoder (items only for LED lists)
var knobTexts = [];
function ktext() {
	var str = arrayfromargs(arguments).join(" ");
	knobTexts = str.split("|").map(function (c) { var f = c.split("^"); return { name: f[0] || "", value: f[1] || "", items: f[2] ? f[2].split("~") : [] }; });
}
var BAND_TOP = 23, BAND_BOT = 141, VAL_Y = 41, KCY = 75, PILL_Y = 109, PILL_H = 17;
var LABEL_BLUE = [0.22, 0.31, 0.5], INK = [0.08, 0.08, 0.1], INK_DIM = [0.32, 0.31, 0.34];
function fitText(t, w) { while (t.length > 1 && layer.text_measure(t)[0] > w) t = t.slice(0, -1); return t; }
function centreText(t, cx, y, size, c, w) {
	layer.select_font_face("Arial Bold"); layer.set_font_size(size);
	t = fitText(String(t), w || 112);
	rgb(c); layer.move_to(cx - layer.text_measure(t)[0] / 2, y); layer.show_text(t);
}
function drawKnobs() {
	var L = KNOB_LAYOUT, T = L.tile, K = L.knob, P = L.panel, D = L.led;
	// the plugin's red body round a dark-framed grey panel, as on its window
	var B = L.body || [183, 29, 38], F = L.frame || [30, 24, 38];
	box(0, BAND_TOP, W, BAND_BOT - BAND_TOP, [B[0] / 255, B[1] / 255, B[2] / 255]);
	var SX = 9, SY = 4;                                // red margin: wider at the sides, slim top and bottom (little height)
	rgb([F[0] / 255, F[1] / 255, F[2] / 255]); layer.rectangle_rounded(SX, BAND_TOP + SY, W - 2 * SX, BAND_BOT - BAND_TOP - 2 * SY, 18, 18); layer.fill();
	rgb([P[0] / 255, P[1] / 255, P[2] / 255]); layer.rectangle_rounded(SX + 2, BAND_TOP + SY + 2, W - 2 * SX - 4, BAND_BOT - BAND_TOP - 2 * SY - 4, 14, 14); layer.fill();
	for (var c = 0; c < 8; c++) {
		var ce = knobCells[c], tx = knobTexts[c] || { name: "", value: "", items: [] };
		if (!ce || !ce[0]) continue;
		var cx = c * 120 + 60, lit = c === hi;
		// the name on a blue label, as on the plugin's panel
		layer.select_font_face("Arial Bold"); layer.set_font_size(12);
		var nm = fitText(tx.name, 104), nw = layer.text_measure(nm)[0] + 14;
		rgb(lit ? accent : LABEL_BLUE); layer.rectangle_rounded(cx - nw / 2, PILL_Y, nw, PILL_H, 6, 6); layer.fill();
		rgb([1, 1, 1]); layer.move_to(cx - nw / 2 + 7, PILL_Y + 13); layer.show_text(nm);
		if (ce[0] === 1 || ce[1] <= 1) {
			centreText(tx.value, cx, VAL_Y, 14, INK);
			if (ce[0] === 1) {
				knobDraw(KI.beds, [ce[2] * T, 0, T, T], [cx - T / 2, KCY - T / 2, T, T]);
				var f = Math.max(0, Math.min(127, ce[1]));   // the frame is clear outside the ring's hole
				knobDraw(KI.knobs, [(f % 16) * K, Math.floor(f / 16) * K, K, K], [cx - K / 2, KCY - K / 2, K, K]);
				if (lit) { layer.set_line_width(2); rgb(accent); layer.arc(cx, KCY, T / 2 - 0.5, 0, 2 * Math.PI); layer.stroke(); }
			} else ledAt(cx, KCY, ce[2] > 0, D);           // a switch: one LED
		} else {
			// a list: every choice with its LED, the selected one lit and in dark ink
			var n = ce[1], top = BAND_TOP + 7, room = PILL_Y - 4 - top, pitch = Math.min(16, room / n), y0 = top + (room - pitch * n) / 2;
			for (var i = 0; i < n; i++) {
				var on = ce[2] === i, ly = y0 + i * pitch + pitch / 2;
				ledAt(cx - 39, ly, on, D * Math.min(1, (pitch - 2) / D));
				layer.select_font_face("Arial Bold"); layer.set_font_size(pitch < 14 ? 11 : 12);
				var it = fitText(tx.items[i] === undefined ? "" : tx.items[i], 84);
				rgb(on ? INK : INK_DIM); layer.move_to(cx - 28, ly + 4); layer.show_text(it);
			}
		}
	}
}
function ledAt(x, y, on, d) {
	rgb([0.1, 0.1, 0.11]); layer.arc(x, y, d / 2, 0, 2 * Math.PI); layer.fill();   // the socket, as on the panel
	if (on) knobDraw(KI.leds, [KNOB_LAYOUT.led, 0, KNOB_LAYOUT.led, KNOB_LAYOUT.led], [x - d / 2, y - d / 2, d, d]);
}
// images not loaded: the old pictures, and the names and values small at the top
// (Push's own are hidden)
function drawKnobTextsSmall() {
	if (KI || kind === "patches") return;
	for (var c = 0; c < 8; c++) {
		var tx = knobTexts[c];
		if (!tx || !tx.name) continue;
		centreText(tx.name, c * 120 + 60, 36, 11, [0.6, 0.6, 0.58], 110);
		centreText(tx.value, c * 120 + 60, 52, 12, [1, 1, 1], 110);
	}
}
function anyKnob() { for (var c = 0; c < knobCells.length; c++) if (knobCells[c][0]) return true; return false; }
// the slot letter, inside the panel's top right corner (the red border would hide it)
var knobsShown = false;
function knobSlot() {
	knobsShown = true;
	if (!slotName) return;
	centreText(slotName, W - 26, BAND_TOP + 22, 13, INK, 20);
}

// ---------- Patches page (knob skin) ----------
// Every encoder turns the patch (Patch, Patch 2..8). Left: the NodalRed2x logo.
// Middle: a black LED display with the patch list written in red, slanted
// segment letters like the Nord's LED digits; the selected patch big and bright
// (its unlit segments glow faintly), the ones above and below smaller and dimmer, a red
// LED at the patch loaded into this slot. Right: the selected slot as a big
// segment letter with the four slot LEDs.
//
// Fourteen-segment letters, so every letter and digit reads. Segments:
// a top, b/c right upper/lower, d bottom, e/f left lower/upper, g/G middle left/right,
// h/j upper diagonals (left/right), i/l centre verticals (upper/lower), k/m lower diagonals (left/right)
var SEG14 = { "0": "abcdefjk", "1": "bcj", "2": "abdegG", "3": "abcdG", "4": "bcfgG", "5": "acdfgG", "6": "acdefgG", "7": "abc",
	"8": "abcdefgG", "9": "abcdfgG",
	"A": "abcefgG", "B": "abcdGil", "C": "adef", "D": "abcdil", "E": "adefg", "F": "aefg", "G": "acdefG", "H": "bcefgG",
	"I": "adil", "J": "bcde", "K": "efgjm", "L": "def", "M": "bcefhj", "N": "bcefhm", "O": "abcdef", "P": "abefgG",
	"Q": "abcdefm", "R": "abefgGm", "S": "acdfgG", "T": "ail", "U": "bcdef", "V": "efjk", "W": "bcefkm", "X": "hjkm",
	"Y": "hjl", "Z": "adjk", "-": "gG", "_": "d", "+": "gGil", "/": "jk", "'": "i", "=": "dgG", " ": "" };
var LED_RED = [1, 0.1, 0.08], LED_OFF = [0.1, 0.018, 0.022];
var SEG_W = 0.58, SEG_GAP = 0.2;                         // character width and spacing, times the height
// one character, top left (x, y), height h, in colour col; ghost: draw the unlit segments too.
// Returns the advance.
function seg14(ch, x, y, h, col, ghost) {
	var w = h * SEG_W, t = Math.max(1.6, h * 0.12), sl = 0.12, on = SEG14[String(ch).toUpperCase()];
	if (on === undefined) on = "";
	function bar(x0, y0, x1, y1) {                      // a segment with pointed ends, slanted like the Nord's
		var dx = x1 - x0, dy = y1 - y0, L = Math.sqrt(dx * dx + dy * dy), a = t / 2;
		if (L < t) return;
		var ux = dx / L * a, uy = dy / L * a, nx = -uy, ny = ux;
		var pts = [[x0, y0], [x0 + ux + nx, y0 + uy + ny], [x1 - ux + nx, y1 - uy + ny], [x1, y1], [x1 - ux - nx, y1 - uy - ny], [x0 + ux - nx, y0 + uy - ny]];
		for (var i = 0; i < 6; i++) { var px = x + pts[i][0] + (h - pts[i][1]) * sl, py = y + pts[i][1];
			if (i) layer.line_to(px, py); else layer.move_to(px, py); }
		layer.close_path(); layer.fill();
	}
	var g = Math.max(0.8, h * 0.04), m = h / 2, c = w / 2, e = t / 2, q = t * 0.9 + g, segs = {
		a: [e + g, e, w - e - g, e], d: [e + g, h - e, w - e - g, h - e],
		g: [e + g, m, c - g, m], G: [c + g, m, w - e - g, m],
		f: [e, e + g, e, m - g], b: [w - e, e + g, w - e, m - g], e: [e, m + g, e, h - e - g], c: [w - e, m + g, w - e, h - e - g],
		i: [c, e + g, c, m - g], l: [c, m + g, c, h - e - g],
		h: [q, q, c - g, m - g], j: [w - q, q, c + g, m - g], k: [q, h - q, c - g, m + g], m: [w - q, h - q, c + g, m + g] };
	for (var k in segs) {
		var lit = on.indexOf(k) >= 0;
		if (!lit && !ghost) continue;
		rgb(lit ? col : LED_OFF); bar(segs[k][0], segs[k][1], segs[k][2], segs[k][3]);
	}
	return h * (SEG_W + SEG_GAP);
}
function segText(s, x, y, h, col, ghost) { for (var i = 0; i < s.length; i++) x += seg14(s.charAt(i), x, y, h, col, ghost); return x; }
function segChars(w, h) { return Math.max(1, Math.floor((w - h * 0.15) / (h * (SEG_W + SEG_GAP)))); }   // how many fit in w

// a step button's new value, in the middle: red LED letters in a dark display
function drawToast(t) {
	var h = 24, s = String(t).toUpperCase(), tw = s.length * h * (SEG_W + SEG_GAP) - h * SEG_GAP + h * 0.15;
	var bw = tw + 40, bh = h + 30, bx = (W - bw) / 2, by = BAND_TOP + (BAND_BOT - BAND_TOP - bh) / 2;
	roundBox(bx - 3, by - 3, bw + 6, bh + 6, 14, accent);
	roundBox(bx, by, bw, bh, 11, [0.03, 0.02, 0.03]);
	segText(s, bx + 20, by + 15, h, LED_RED, false);
}
function roundBox(x, y, w, h, r, c) { rgb(c); layer.rectangle_rounded(x, y, w, h, r, r); layer.fill(); }
function drawPatchesNord() {
	knobsShown = true;
	var L = KNOB_LAYOUT, B = L.body || [183, 29, 38], F = L.frame || [30, 24, 38];
	var FC = [F[0] / 255, F[1] / 255, F[2] / 255];
	var names = typeof SKIN_PATCH_NAMES === "undefined" ? [] : SKIN_PATCH_NAMES;
	var sel = v[0] | 0, loaded = v[1], T0 = BAND_TOP + 4, T1 = BAND_BOT - 4, H = T1 - T0;
	box(0, BAND_TOP, W, BAND_BOT - BAND_TOP, [B[0] / 255, B[1] / 255, B[2] / 255]);

	// left: the logo, on its own red in a dark frame
	var GW = L.logo[0], GH = L.logo[1], GX = 9, GR = L.logo_red || B;
	roundBox(GX, T0, GW + 12, H, 16, FC);
	roundBox(GX + 3, T0 + 3, GW + 6, H - 6, 13, [GR[0] / 255, GR[1] / 255, GR[2] / 255]);
	knobDraw(KI.logo, [0, 0, GW, GH], [GX + 6, T0 + (H - GH) / 2, GW, GH]);

	// right: the slot
	var LW = 190, LX = W - 9 - LW;
	roundBox(LX, T0, LW, H, 16, FC);
	var letter = slotName || "A", lh = 62;
	seg14(letter, LX + (LW - lh * SEG_W) / 2 - 3, T0 + 10, lh, LED_RED, true);
	var SL = ["A", "B", "C", "D"];
	for (var s = 0; s < 4; s++) {
		var lx = LX + 30 + s * 43, ly = T1 - 26;
		rgb([0.05, 0.05, 0.06]); layer.arc(lx, ly, 7, 0, 2 * Math.PI); layer.fill();
		if (SL[s] === letter) knobDraw(KI.leds, [L.led, 0, L.led, L.led], [lx - 7, ly - 7, 14, 14]);
		layer.select_font_face("Arial Bold"); layer.set_font_size(12);
		rgb(SL[s] === letter ? [1, 1, 1] : [0.55, 0.55, 0.6]); layer.move_to(lx - layer.text_measure(SL[s])[0] / 2, ly + 21); layer.show_text(SL[s]);
	}

	// middle: the LED display with the patch list (its frame takes the accent while an encoder is touched)
	var MX = GX + GW + 12 + 8, MW = LX - 8 - MX;
	roundBox(MX, T0, MW, H, 14, hi >= 0 ? accent : FC);
	roundBox(MX + 4, T0 + 4, MW - 8, H - 8, 11, [0.03, 0.02, 0.03]);
	// rows: the one above, the selected one, the one below
	var ROWS = [[-1, 17, 0.55], [0, 30, 1], [1, 17, 0.55]], GAP = 11;
	var tot = -GAP; for (var r = 0; r < ROWS.length; r++) tot += ROWS[r][1] + GAP;
	var ry = T0 + (H - tot) / 2, tx = MX + 34, tw = MX + MW - 14 - tx;
	for (var r = 0; r < ROWS.length; r++) {
		var i = sel + ROWS[r][0], rh = ROWS[r][1], f = ROWS[r][2], isSel = ROWS[r][0] === 0;
		if (i >= 0 && i < names.length) {
			var txt = (i + 1) + " " + String(names[i]).toUpperCase(), n = segChars(tw, rh);
			if (isSel) while (txt.length < n) txt += " ";                // the whole row lit faintly, like a real display
			if (txt.length > n) txt = txt.slice(0, n);
			segText(txt, tx, ry, rh, [LED_RED[0] * f, LED_RED[1] * f, LED_RED[2] * f], isSel);
			if (i === loaded) { var d = Math.min(12, rh), lcy = ry + rh / 2;
				rgb([0.05, 0.05, 0.06]); layer.arc(MX + 20, lcy, d / 2, 0, 2 * Math.PI); layer.fill();
				knobDraw(KI.leds, [L.led, 0, L.led, L.led], [MX + 20 - d / 2, lcy - d / 2, d, d]); }
		}
		ry += rh + GAP;
	}
	if (!names.length) segText("NO PATCHES", tx, T0 + (H - 26) / 2, 26, LED_RED, true);
}

