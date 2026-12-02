// Nodal Red Push Skin — M0 test. A MIDI effect placed right BEFORE NodalRed2x
// on the same track. Checks:
//  1. the Live API sees NodalRed2x: how many parameters, their names, presets
//  2. writes reach the plugin by CC (bank "Filter CC") and by the Live API
//     (bank "Envs API")
//  3. Push's bank list shows our two banks, BankIndex follows, encoders edit
//     our parameters natively (no encoder grab)
//  4. Live 13 focus: we only take controls while viewed AND inside the device
//     (ButtonsVisible) AND the device is on; the jog wheel, display button 1
//     and the nudges stay Push's
//  5. the custom screen: an envelope drawn from the live values, touched
//     encoder highlighted, track colour accent
// push_focus.js, the n2x map (N2X) and TEST_PARAMS / TEST_BANKS are bundled in front.
autowatch = 1;
inlets = 1;
outlets = 1; // 0: raw MIDI [status, data1, data2] -> [pipe] -> [pack] -> [iter] -> [midiout]

// Controls taken while active: only the upper display row, as a test (the
// lower row is Push's bank list and Back). Watched without grabbing: the jog
// wheel and the lower row, to log Push's own navigation.
var GRAB = ["Track_Select_Buttons"];
var WATCH = ["Jogwheel", "Jogwheel_Press", "Jogwheel_Left_nudge", "Jogwheel_Right_nudge", "Track_State_Buttons"];

var values = {};          // key -> value as our parameter shows it
var plug = null, plugPath = "", apiParams = [], apiByKey = {}, presetNames = [], presetIdx = -1, presetObs = null;
var lastSent = "", lastApi = "", lastInput = "", upper = -1;
var ready = false;

function init() {
	log("init");
	findPlugin();
	setupPush();
	ensureBanks();
	ready = true;
}

// ---------- our parameters (Push edits them through the banks) ----------
// [live.numbox / live.menu] -> [prepend pv <key>] -> here
function pv(key, v) {
	values[key] = v;
	var t = paramByKey(key);
	if (!t || !ready) return;
	if (t.path === "cc") sendCC(t, v);
	else sendApi(t, v);
	screenDirty();
}

function paramByKey(k) { for (var i = 0; i < TEST_PARAMS.length; i++) if (TEST_PARAMS[i].key === k) return TEST_PARAMS[i]; return null; }

function sendCC(t, v) {
	v = Math.max(0, Math.min(127, Math.round(v)));
	outlet(0, [176, t.cc, v]); // channel 1
	lastSent = "CC " + t.cc + " " + t.nord + " = " + v;
}

function sendApi(t, v) {
	var p = apiByKey[t.key];
	if (!p) { lastSent = t.nord + ": no matching plugin parameter in the Live API"; return; }
	var x = p.min + (p.max - p.min) * v / 127;
	p.api.set("value", x);
	lastSent = "API " + p.name + " = " + x.toFixed(3);
}

// ---------- the plugin, through the Live API ----------
function findPlugin() {
	for (var i = 0; i < apiParams.length; i++) if (apiParams[i].obs) apiParams[i].obs.property = "";
	if (presetObs) presetObs.property = "";
	apiParams = []; apiByKey = {}; plug = null; presetObs = null;
	var mine = String(new LiveAPI("this_device").unquotedpath);
	var parentPath = mine.replace(/ devices \d+$/, "");
	var myIndex = Number(mine.match(/ devices (\d+)$/)[1]);
	var parent = new LiveAPI(parentPath), n = parent.getcount("devices");
	for (var k = myIndex + 1; k < n; k++) {
		var d = new LiveAPI(parentPath + " devices " + k);
		var cls = String(d.get("class_name")), name = String(d.get("name"));
		log("after me: device " + k + " '" + name + "' (" + cls + ")");
		if (!plug && /Plugin/i.test(cls)) { plug = d; plugPath = parentPath + " devices " + k; }
	}
	if (!plug) { log("no plugin after this device: put NodalRed2x right after it"); return; }
	var pc = plug.getcount("parameters"), list = [];
	for (var j = 0; j < pc; j++) {
		var p = new LiveAPI(plugPath + " parameters " + j);
		var e = { i: j, name: String(p.get("name")), min: +p.get("min"), max: +p.get("max"), value: +p.get("value"), api: p, obs: null };
		e.obs = new LiveAPI(makeApiObserver(e), plugPath + " parameters " + j);
		e.obs.property = "value";
		apiParams.push(e);
		list.push(j + ":" + e.name);
	}
	log("plugin '" + plug.get("name") + "': " + pc + " parameters in the Live API (index 0 is Device On)");
	log("parameters: " + list.join(" | "));
	// match our API-path test parameters by name ("AmpEnvA" etc., ignoring case and punctuation)
	var simple = function (s) { return String(s).toLowerCase().replace(/[^a-z0-9]/g, ""); };
	for (var t = 0; t < TEST_PARAMS.length; t++) {
		var tp = TEST_PARAMS[t];
		if (tp.path !== "api") continue;
		for (var q = 1; q < apiParams.length && !apiByKey[tp.key]; q++)
			if (simple(apiParams[q].name).indexOf(simple(tp.nord)) >= 0) apiByKey[tp.key] = apiParams[q];
		log(tp.nord + " -> " + (apiByKey[tp.key] ? "'" + apiByKey[tp.key].name + "'" : "not found (configure it in Live's Configure mode, then Find plugin again)"));
	}
	presetNames = names(plug.get("presets"));
	presetIdx = +plug.get("selected_preset_index");
	log("presets: " + presetNames.length + ", selected " + presetIdx + "; first: " + presetNames.slice(0, 24).join(" | "));
	presetObs = new LiveAPI(onPreset, plugPath);
	presetObs.property = "selected_preset_index";
}
function report() { findPlugin(); }

var apiLog = 30;
function makeApiObserver(e) {
	return function (args) {
		var a = flatten(args);
		if (a[0] !== "value") return;
		e.value = +a[1];
		lastApi = e.name + " = " + e.value.toFixed(3);
		if (apiLog-- > 0) log("plugin changed: " + lastApi);
		screenDirty();
	};
}

function onPreset(args) {
	var a = flatten(args);
	if (a[0] !== "selected_preset_index") return;
	presetIdx = +a[1];
	log("selected preset " + presetIdx + (presetNames[presetIdx] !== undefined ? " '" + presetNames[presetIdx] + "'" : ""));
	screenDirty();
}

function stepPreset(d) {
	if (!plug) return;
	presetNames = names(plug.get("presets"));
	if (!presetNames.length) { log("plugin reports no presets"); return; }
	var i = Math.max(0, Math.min(presetNames.length - 1, presetIdx + d));
	plug.set("selected_preset_index", i);
}

// ---------- banks: one per page, Push's lower row and jog wheel pick them ----------
// Names never change (renaming the shown bank sends Push to an empty bank).
// A second count 1 s later deletes banks a saved Set may bring back.
var banksVerify = false;
var verifyTask = new Task(function () { banksVerify = true; P.getnamed("banks").message("getcount"); }, this);
function ensureBanks() { banksVerify = false; P.getnamed("banks").message("getcount"); }
function banks() {
	var a = arrayfromargs(arguments), b = P.getnamed("banks");
	if (a[0] === "parameters") { checkBank(a[1] | 0, a.slice(2).map(String)); return; }
	if (a[0] !== "count") return;
	var n = Number(a[1]) || 0;
	for (var x = n - 1; x >= TEST_BANKS.length; x--) b.message("delete", x);
	if (banksVerify) {
		banksVerify = false;
		if (n > TEST_BANKS.length) log("deleted " + (n - TEST_BANKS.length) + " extra banks");
		for (var k = 0; k < TEST_BANKS.length; k++) b.message("getparameters", k); // -> checkBank
		return;
	}
	// new: a list of 8 names ("-" = empty slot). edit: slot/name PAIRS
	// ("edit 0 name 0 foo 1 bar"), a plain list would be read as pairs.
	for (var m = 0; m < TEST_BANKS.length; m++) {
		var bk = TEST_BANKS[m], names = [];
		for (var s8 = 0; s8 < 8; s8++) names.push(bk.items[s8] === undefined ? "-" : bk.items[s8]);
		if (m < n) {
			var msg = ["edit", m, bk.name];
			for (var s = 0; s < 8; s++) msg.push(s, names[s]);
			b.message.apply(b, msg);
		} else b.message.apply(b, ["new", m, bk.name].concat(names));
	}
	log("banks set: " + TEST_BANKS.map(function (k) { return k.name; }).join(", "));
	verifyTask.schedule(1000);
}

// live.banks "parameters i p0 …" (after getparameters): compare with what we set.
function checkBank(i, got) {
	var bk = TEST_BANKS[i];
	if (!bk) return;
	var bad = [];
	for (var s = 0; s < 8; s++) {
		var want = bk.items[s] === undefined ? "-" : bk.items[s], have = got[s] === undefined ? "-" : got[s];
		if (want !== have && !(want === "-" && (have === "" || have === "-"))) bad.push((s + 1) + ": '" + have + "' not '" + want + "'");
	}
	log("bank " + (i + 1) + " " + bk.name + (bad.length ? " WRONG: " + bad.join(", ") : " ok"));
}

// ---------- Push hooks (push_focus.js) ----------
function pushActive(on) {
	if (on) for (var x = 0; x < 8; x++) sendLed("Track_Select_Buttons", x, x < 2 ? 5 : 0);
	screenDirty();
}
function pushViewState(vs) { screenDirty(); }
function pushInput(name, v) {
	lastInput = name + " " + v.join(" ");
	if (name === "Track_Select_Buttons" && v[0] > 0) {
		upper = v[1];
		if (v[1] === 0) stepPreset(-1);
		if (v[1] === 1) stepPreset(1);
	}
}

// ---------- screen ----------
function drawScreen(d) {
	var bi = viewState.BankIndex === undefined ? -1 : viewState.BankIndex;
	var bank = TEST_BANKS[bi] || null;
	var tc = viewState.TrackColor;
	if (tc) d.message("setaccent", tc.red / 255, tc.green / 255, tc.blue / 255);
	d.message("settitle", "Nodal Red · M0 · " + (plug ? plug.get("name") : "no plugin found") +
		" · preset " + presetIdx + ": " + (presetNames[presetIdx] !== undefined ? presetNames[presetIdx] : "?"));
	d.message("setline", 0, "bank " + bi + (bank ? " " + bank.name : "") + " · " + (active ? "controls taken" : inside ? "inside" : "not inside") +
		" · API params " + apiParams.length + " · upper 1/2: prev / next preset");
	d.message("setline", 1, "sent: " + (lastSent || "-"));
	d.message("setline", 2, "plugin: " + (lastApi || "-") + "   in: " + (lastInput || "-"));
	// envelope of the shown bank's first four parameters when they are A D S R
	var env = bank && bank.env ? bank.env : TEST_BANKS[1].env;
	var touched = viewState.EncodersTouched || [];
	var hi = -1;
	for (var k = 0; k < 4; k++) if (bank && bank.env === env && touched[env.offset + k]) hi = k;
	d.message("setenv", val(env.keys[0]), val(env.keys[1]), val(env.keys[2]), val(env.keys[3]), hi, env.label);
	d.message("bang");
}
function val(k) { return values[k] === undefined ? 64 : values[k]; }
