// pad_sections: the top two pad rows jump to the device's sections (bundled
// after push_focus.js, before the device script).
//
// What Live 13 / Push 3 allow (read from Push3.app's own scripts, see
// M4L-PUSH-NOTES.md):
// - every pad is its own control, "<column>_Clip_<row>_Button" (row 0 = top),
//   so single pads can be grabbed and the other 48 keep playing notes;
// - a grabbed pad sends its velocity to us instead of a note to the track;
// - a device can't set Push's bank (request_view_state_change only takes the
//   three Encoders… keys), so a "jump" re-edits the bank Push is showing to
//   the chosen section's parameters (the device script does that: padJump).
// Pads are taken only while the device has Push (push_focus.js: viewed AND
// inside AND on) AND Push's pads play notes (surface "pad_layout"
// note.melodic.64_notes); in Session or a sequencer layout they're left alone.
// A grab waits while one of the 16 pads is held, so its note-off still
// reaches the track.
//
// The device script defines:
//   padJump(i)           pad i (0–15, row by row from the top left) was pressed
//   padColourOf(i)       its colour (PAD_COL values or any Push palette index)

var PAD_ROWS = 2;
var PAD_COL = { current: 122, other: 124, none: 0 }; // Push palette: light grey, dim grey, off
// Push 3's palette (Push3.app Push2/colors.pyc COLOR_TABLE): hues 1–26 at full
// brightness, and each hue's two dim shades at 64 + 2·(hue − 1) + 1 and + 2
// (determine_shaded_color_index).
// "W" = white: 122 light, 123 grey (the palette's whites have no hue shades)
function padHue(h, shade) {
	if (h === "W") return shade ? 123 : 122;
	return shade ? 64 + 2 * (h - 1) + shade : h;
}
var pads = [];          // {name, id, watch, api, armed, held, heldAt, lit}
var padsTaken = false, padLayout = null, layoutObs = null, padWaitLogged = false;
var padPaintTask = new Task(function () { padsPaint(true); }, this);

// after setupPush() found Push (called from the device script's rescan path)
function padSetup() {
	padsRelease();
	for (var k = 0; k < pads.length; k++) if (pads[k].watch) pads[k].watch.property = "";
	if (layoutObs) layoutObs.property = "";
	pads = []; layoutObs = null; padLayout = null;
	if (!surface) return;
	for (var y = 0; y < PAD_ROWS; y++) for (var x = 0; x < 8; x++) {
		var name = x + "_Clip_" + y + "_Button", id = toId(surface.call("get_control", name));
		if (!id) {
			log("pad control not found: " + name + " (pad sections off)");
			for (var w = 0; w < pads.length; w++) pads[w].watch.property = "";
			pads = [];
			return;
		}
		var p = { name: name, id: id, watch: null, api: null, armed: false, held: false, heldAt: 0, lit: -1 };
		pads.push(p);
		p.watch = new LiveAPI(padWatchHandler(pads.length - 1), "id " + id); // presses while not taken (held pads)
		p.watch.property = "value"; // (Max calls back once right here with the last value: ignored)
	}
	for (var q = 0; q < pads.length; q++) pads[q].armed = true;
	readPadLayout();
	layoutObs = new LiveAPI(onPadLayout, "id " + surface.id);
	layoutObs.property = "pad_layout";
	log("pad sections: " + pads.length + " pads found, pad layout '" + padLayout + "'");
}

function readPadLayout() {
	var r;
	try { r = surface.get("pad_layout"); } catch (e) { r = undefined; }
	var a = flatten(r);
	padLayout = a.length ? a.join(" ") : null; // null: Live didn't answer (then pads are taken anyway)
}

function onPadLayout(args) {
	var a = flatten(args);
	if (a[0] !== "pad_layout") return;
	var was = padLayout;
	padLayout = a.slice(1).join(" ");
	if (padLayout !== was) log("pad layout '" + padLayout + "'");
	defer(padsUpdate);
}

// Push's pads play notes (melodic, all 64 pads). Unknown layout: allowed.
function padLayoutOk() { return padLayout === null || padLayout === "" || /^note\.melodic\.64_notes$/.test(padLayout); }
function padsWanted() { return active && pads.length > 0 && padLayoutOk(); }
function padsHeld() {
	var now = new Date().getTime();
	for (var i = 0; i < pads.length; i++) if (pads[i].held && now - pads[i].heldAt < 5000) return true; // a lost release counts for 5 s
	return false;
}

// called from deferred code only (never inside an observer)
function padsUpdate() {
	if (padsWanted() && !padsTaken) {
		if (padsHeld()) { if (!padWaitLogged) log("pad sections wait: a top pad is held"); padWaitLogged = true; return; }
		padWaitLogged = false;
		padsGrab();
	} else if (!padsWanted() && padsTaken) padsRelease();
}

function padsGrab() {
	for (var i = 0; i < pads.length; i++) {
		var p = pads[i];
		surface.call("grab_control", "id", p.id);
		p.armed = false;
		p.api = new LiveAPI(padHandler(i), "id " + p.id);
		p.api.property = "value"; // the set-up call (last value, maybe an old velocity) is ignored
		p.armed = true;
		p.lit = -1; p.held = false;
	}
	padsTaken = true;
	log("pad sections on: took the top " + PAD_ROWS + " pad rows");
	padsPaint(true);
	padPaintTask.cancel(); padPaintTask.schedule(250); // Push resets handed-over LEDs ~200 ms after a grab
}

function padsRelease() {
	padPaintTask.cancel();
	if (!padsTaken || !surface) { padsTaken = false; return; }
	for (var i = 0; i < pads.length; i++) {
		var p = pads[i];
		if (p.api) { p.api.property = ""; p.api = null; }
		try { surface.call("release_control", "id", p.id); } catch (e) {}
		p.lit = -1;
	}
	padsTaken = false;
	log("pad sections off: gave the pads back");
}

function padsPaint(force) {
	if (!padsTaken) return;
	for (var i = 0; i < pads.length; i++) {
		var c = padColourOf(i), p = pads[i];
		if (!p.api || (!force && p.lit === c)) continue;
		p.api.call("send_value", c);
		p.lit = c;
	}
}

function padHandler(i) {
	return function (args) {
		var a = flatten(args);
		if (a[0] !== "value" || a.length < 2 || isNaN(Number(a[1])) || !pads[i] || !pads[i].armed) return;
		var v = Number(a[1]);
		if (v <= 0) return; // release
		defer(function () { if (padsTaken) { padJump(i); padsPaint(false); } });
	};
}

// not taken: only remember which pads are held (they're playing notes)
function padWatchHandler(i) {
	return function (args) {
		var a = flatten(args);
		if (a[0] !== "value" || a.length < 2 || isNaN(Number(a[1])) || padsTaken) return;
		var p = pads[i];
		if (!p || !p.armed) return;
		p.held = Number(a[1]) > 0;
		p.heldAt = new Date().getTime();
		if (!p.held) defer(padsUpdate);
	};
}
