// Nodal Red Push Skin — vst~ test. An instrument that hosts NodalRed2x inside
// [vst~]. Checks:
//  1. NodalRed2x loads and plays inside the device; CPU and latency against
//     NodalRed2x on its own track (Max for Live runs audio in 64-sample blocks)
//  2. the plugin's whole state is kept by [vst~] itself (it's a hidden Live
//     parameter holding the plugin's own state), saved with the Set and with
//     device presets, restored on load
//  3. plugin parameters read and written by index:
//     encoders 1–4 = amp envelope, 5–8 = filter envelope, found by name
//  4. Live 13 focus rules (push_focus.js) and the screen: the amp envelope drawn
//     from the plugin's values, touched stage lit
// push_focus.js is bundled in front of this file.
autowatch = 1;
inlets = 1;
outlets = 1; // 0: -> [vst~]

var OUT_VST = 0;
var PLUGIN = "NodalRed2x";

// Taken while viewed + inside + device on. The jog wheel, display button 1
// (Back), the nudges and the lower row stay Push's; they are only watched.
var GRAB = ["Track_Select_Buttons", "Track_Controls", "Track_Control_Touches"];
var WATCH = ["Jogwheel", "Jogwheel_Press", "Jogwheel_Left_nudge", "Jogwheel_Right_nudge", "Track_State_Buttons"];

// Encoder targets, matched by name in the plugin's parameter list.
var ENC_NAMES = ["AmpEnvA", "AmpEnvD", "AmpEnvS", "AmpEnvR", "FilterEnvA", "FilterEnvD", "FilterEnvS", "FilterEnvR"];
var encIndex = [];        // plugin parameter index (1-based) per encoder, 0 = not found

// ======================= plugin =======================
// [vst~ 2 2 NodalRed2x @prefer VST3] loads the plugin itself when the device
// loads, and restores its saved state (it's a hidden Live parameter). The
// script never reloads it: that would throw the restored state away.
// values[] holds only what we've read or heard: the encoder parameters, and any
// parameter that changes.

var nParams = 0, values = [], pnameList = [];
var printNames = false;
var lastParam = 0, lastInput = "", touchedLocal = [];
var blockSize = 0, infoTask = new Task(function () { outlet(OUT_VST, "dspinfo"); }, this);

function init() {
	log("init");
	outlet(OUT_VST, "get", -7);  // synth flag
	outlet(OUT_VST, "get", -2);  // outputs
	outlet(OUT_VST, "get", -4);  // parameter count -> param(-4, n)
	outlet(OUT_VST, "get", -10); // latency in samples
	askNames();                  // names -> pnames(...), one per message
	infoTask.schedule(1000);     // block size the plugin runs at -> blocksize(n)
	setupPush();
}

// Device button, only if the plugin didn't load by itself.
function loadplugin() { log("loading " + PLUGIN + " (VST3)"); outlet(OUT_VST, "plug_vst3", PLUGIN); init(); }

// [vst~] outlet 3: get replies, and "index value" whenever a parameter changes
// (from the plugin's own editor, from us, or from a patch change).
function param() {
	var a = arrayfromargs(arguments), i = a[0] | 0;
	if (i < 0) {
		if (i === -4) {
			nParams = a[1] | 0;
			log("plugin has " + nParams + " parameters" + (nParams ? "" : ": no plugin loaded, click Load plugin"));
		} else {
			var what = { "-2": "outputs", "-3": "programs", "-7": "is synth", "-10": "latency (samples)" }[String(i)] || ("info " + i);
			log(what + ": " + a.slice(1).join(" "));
		}
		return;
	}
	if (i < 1) return;
	values[i - 1] = a[1];
	lastParam = i;
	screenDirty();
}

function readEncoders() {
	for (var k = 0; k < encIndex.length; k++) if (encIndex[k]) outlet(OUT_VST, "get", encIndex[k]);
}

// Device button: the encoder parameters' current values, to compare before
// saving and after reopening.
function printvalues() {
	readEncoders();
	var l = [];
	for (var k = 0; k < ENC_NAMES.length; k++) {
		var i = encIndex[k];
		l.push(ENC_NAMES[k] + "=" + (i && values[i - 1] !== undefined ? (+values[i - 1]).toFixed(3) : "?"));
	}
	log("values: " + l.join(", "));
}

// [vst~] outlet 2 after "params": the parameter names. Found once at init (to
// map the encoders); the Dump params button prints them all with their values.
// vst~ answers "params" with one message per parameter name ("A O2Pitch": part
// letter, then gearmulator's name), so names are collected and handled once
// they stop arriving.
var namesTask = new Task(namesDone, this);
function dumpparams() { printNames = true; askNames(); }
function askNames() { pnameList = []; outlet(OUT_VST, "params"); }
function pnames() {
	pnameList.push(arrayfromargs(arguments).join(" "));
	namesTask.cancel(); namesTask.schedule(200);
}
function namesDone() {
	log(pnameList.length + " parameter names; first: " + pnameList.slice(0, 8).join(" | "));
	mapEncoders();
	readEncoders();
	if (!printNames) return;
	printNames = false;
	writeNames();
}

// Every parameter's index, name and value, as a tab-separated file next to the
// device (the console is too small for 2000+ lines).
function writeNames() {
	for (var i = 1; i <= pnameList.length; i++) outlet(OUT_VST, "get", i);
	var fp = String(P.filepath || ""), dir = fp.lastIndexOf("/") >= 0 ? fp.substring(0, fp.lastIndexOf("/") + 1) : "/Users/Shared/";
	var path = dir + PLUGIN + "-params.tsv";
	var f = new File(path, "write", "TEXT");
	if (!f.isopen) { log("could not write " + path); return; }
	f.eof = 0;
	f.writeline("index\tname\tvalue");
	for (var j = 0; j < pnameList.length; j++)
		f.writeline((j + 1) + "\t" + pnameList[j] + "\t" + (values[j] === undefined ? "" : (+values[j]).toFixed(4)));
	f.close();
	log("wrote " + pnameList.length + " parameter names to " + path);
}

function mapEncoders() {
	// "A AmpEnvA" -> "ampenva": part letter dropped; part A is listed first
	var simple = function (s) { return String(s).replace(/^[A-D] /, "").toLowerCase().replace(/[^a-z0-9]/g, ""); };
	var found = [];
	for (var k = 0; k < ENC_NAMES.length; k++) {
		encIndex[k] = 0;
		var want = simple(ENC_NAMES[k]), i;
		for (i = 0; i < pnameList.length && !encIndex[k]; i++) if (simple(pnameList[i]) === want) encIndex[k] = i + 1;
		for (i = 0; i < pnameList.length && !encIndex[k]; i++) if (simple(pnameList[i]).indexOf(want) >= 0) encIndex[k] = i + 1;
		found.push(ENC_NAMES[k] + "=" + (encIndex[k] ? encIndex[k] + " '" + pnameList[encIndex[k] - 1] + "'" : "not found"));
	}
	log("encoders: " + found.join(", "));
}

// [dspstate~] on the plugin's output: the block size vst~ really gets
// (64 directly in Max for Live; the poly~ variants ask for 256 / 512 / 1024).
function blocksize(n) {
	blockSize = n | 0;
	log("plugin runs in " + blockSize + "-sample blocks");
	screenDirty();
}

// Device button: program (patch) names the plugin exposes through vst~.
var pgmAsked = false;
function pgmnames() {
	var a = arrayfromargs(arguments);
	if (!pgmAsked && !a.length) { pgmAsked = true; outlet(OUT_VST, "get", -3); outlet(OUT_VST, "pgmnames"); pgmAsked = false; return; }
	if (!a.length) { log("program names: none reported"); return; }
	log("program names (" + a.length + "): " + a.slice(0, 64).join(" | ") + (a.length > 64 ? " …" : ""));
}

// ======================= Push hooks (push_focus.js) =======================
function pushInput(name, v) {
	lastInput = name + " " + v.join(" ");
	if (name === "Track_Control_Touches") { touchedLocal[v[1] | 0] = v[0] > 0; return; }
	if (name !== "Track_Controls") return;
	var x = v[1] | 0, idx = encIndex[x];
	if (!idx || values[idx - 1] === undefined) return;
	var d = v[0] < 64 ? v[0] : v[0] - 128; // 1..63 clockwise, 65..127 counter-clockwise
	var nv = Math.max(0, Math.min(1, values[idx - 1] + d / 127));
	outlet(OUT_VST, idx, nv); // vst~ answers on outlet 3, which updates values[]
}
function pushActive(on) { if (on) for (var x = 0; x < 8; x++) sendLed("Track_Select_Buttons", x, 5); screenDirty(); }
function pushViewState(vs) { screenDirty(); }

function drawScreen(d) {
	var tc = viewState.TrackColor;
	if (tc) d.message("setaccent", tc.red / 255, tc.green / 255, tc.blue / 255);
	d.message("settitle", "Nodal Red · vst~ test · " + PLUGIN + " · " + nParams + " params · " + (blockSize || "?") + "-sample blocks");
	d.message("setline", 0, (active ? "controls taken: encoders 1–4 amp env, 5–8 filter env" : inside ? "inside" : "press the jog wheel to go inside") +
		" · bank " + viewState.BankIndex);
	d.message("setline", 1, "last change: " + (lastParam ? (pnameList[lastParam - 1] || ("param " + lastParam)) + " = " + (+values[lastParam - 1]).toFixed(3) : "-"));
	d.message("setline", 2, "last input: " + (lastInput || "-"));
	var ev = function (k) { var i = encIndex[k]; return i && values[i - 1] !== undefined ? values[i - 1] * 127 : 64; };
	var touched = viewState.EncodersTouched || [], hi = -1;
	for (var k = 0; k < 4; k++) if (touched[k] || touchedLocal[k]) hi = k;
	d.message("setenv", ev(0), ev(1), ev(2), ev(3), hi, "Amp Env");
	d.message("bang");
}
