// Nodal Red Push Skin — M1: slot A editor.
// NodalRed2x runs inside [vst~], which also keeps the plugin's whole state
// (it's a hidden Live parameter). Slot A's main parameters plus Unison Detune, Bend Range, Master Tune
// and the two LFO syncs (50 Live parameters) are in ten [live.banks] banks: Push's lower row and jog wheel pick
// the bank, the encoders edit the parameters natively (nothing is grabbed),
// and Push shows names and values itself.
//   Live parameter -> pv(key, value) -> plugin (normalized 0..1)
//   plugin change  -> param(index, n) -> Live parameter "set" (no output, no loop)
// push_focus.js is bundled in front; SKIN_PARAMS / SKIN_BANKS come from
// tools/skin_params.py.
autowatch = 1;
inlets = 1;
outlets = 1; // 0: -> [vst~]

var OUT_VST = 0;
var PLUGIN = "NodalRed2x";

// Nothing is grabbed. The encoders edit our Live parameters through the
// banks; two-value controls are the banks' display buttons (upper row,
// buttons 2–8), which Push shows with a check mark and toggles itself.
// Navigation is only watched (logged).
var GRAB = [];
var WATCH = ["Jogwheel_Press", "Jogwheel_Left_nudge", "Track_State_Button0"];

var byKey = {}, byIdx = {}; // byIdx: plugin index -> [Live parameters] (an LFO sync is two)
for (var i = 0; i < SKIN_PARAMS.length; i++) {
	var sp = SKIN_PARAMS[i];
	byKey[sp.key] = sp;
	if (sp.idx !== null) (byIdx[sp.idx] = byIdx[sp.idx] || []).push(sp); // the Morph button isn't a plugin value
}
var values = {};       // key -> shown value (menu index, or raw + offset)
var rawByIdx = {};     // plugin index -> raw value (as the plugin has it; Save builds the patch from these)
var nParams = 0, blockSize = 0;
var infoTask = new Task(function () { outlet(OUT_VST, "dspinfo"); }, this);

function init() {
	log("init: " + SKIN_PARAMS.length + " parameters in " + SKIN_BANKS.length + " banks");
	outlet(OUT_VST, "get", -4);
	readall();
	rescanPatches();
	ensureBanks();
	infoTask.schedule(1000);
	setupPush();
}

// ---------- values: plugin <-> Live parameters ----------
// normalized = (raw - min) / (max - min). Live value -> raw:
//   plain: raw = value - off; reordered menu: raw = order[value];
//   on/off LED (tog): raw = on ? 1 : 0;
//   LFO sync pair: raw = on ? 1 + division : 0 (division alone sends nothing while off)
function toNorm(p, raw) { return Math.max(0, Math.min(1, (raw - p.min) / (p.max - p.min))); }
function rawOf(p, n) { return Math.round(n * (p.max - p.min)) + p.min; }
function liveToRaw(p) {
	var v = values[p.key];
	if (p.role === "tog") return v ? 1 : 0;
	if (p.role === "step") return null;   // pv steps its menu instead
	if (p.role === "play") return v ? 0 : p.own;  // on: MIDI channel 1 (raw 0), off: the slot's own (B 2, C 3, D 4)
	if (p.role === "on") return v ? 1 + (values[p.mate] || 0) : 0;
	if (p.role === "div") return values[p.mate] ? 1 + v : null;
	if (p.order) return p.order[v];
	if (p.items) return v + p.min;        // menu index 0 = the lowest raw value (trigger notes start at 23)
	return v - p.off;
}
function rawToLive(p, raw) {
	if (p.role === "on" || p.role === "tog" || p.role === "step") return raw > 0 ? 1 : 0;
	if (p.role === "play") return raw === 0 ? 1 : 0;
	if (p.role === "div") return raw > 0 ? raw - 1 : null; // off: keep the division
	if (p.order) { var k = p.order.indexOf(raw); return k < 0 ? null : k; }
	if (p.items) return raw - p.min;
	return raw + p.off;
}

// Device button too: read every slot A value from the plugin into the parameters.
function readall() { for (var i = 0; i < SKIN_PARAMS.length; i++) if (SKIN_PARAMS[i].idx !== null) outlet(OUT_VST, "get", SKIN_PARAMS[i].idx); }

// [live.numbox] / [live.menu] -> [prepend pv key]: Push, automation, a Set or
// preset load, or a click on the device.
function pv(key, v) {
	var p = byKey[key];
	if (!p) return;
	v = Math.round(v);
	if (values[key] === v) return;
	var old = values[key];
	values[key] = v;
	if (p.role === "morph") { setMorph(v > 0); return; }
	if (p.role === "patch" || p.role === "patchalt") {            // picks; Load loads (any encoder on the Patches bank)
		v = patchTurn(old, v);
		if (v > PATCHES.length && PATCHES.length) v = PATCHES.length; // the range is wider than the list
		setParam("Patch", v);                                       // and Patch 2..8 with it
		screenDirty(); return;
	}
	if (p.role === "load") { if (v > 0) loadPatch(patchIndex()); return; }
	if (p.role === "init") { if (v > 0) loadInit(p); return; }
	if (p.role === "save") { if (v > 0) startSave(); return; }
	if (p.role === "slot") { pickSlot(p.slot, v > 0); return; }
	if (p.role === "step") { stepPress(p, v); return; }
	var raw = liveToRaw(p);
	if (raw !== null && raw !== undefined) { rawByIdx[p.idx] = raw; outlet(OUT_VST, p.idx, toNorm(p, raw)); }
	screenDirty();
}

// The patch encoders, slowed down: the Patch range is 1..512 (the list can grow
// while the device runs) and Push sweeps a whole range at one speed, so a small
// turn jumped several patches. The move since the value the device last set is
// added up and one patch goes by per PATCH_TICKS of it; all eight Patch
// parameters are then set to the patch picked, so the next move counts from
// there. A first value (the Set loading) is taken as it is.
var PATCH_TICKS = 10, patchAcc = 0;  // 4 was still too fast on Push
function patchTurn(old, v) {
	if (old === undefined) { patchAcc = 0; return v; }
	patchAcc += v - old;
	var steps = patchAcc > 0 ? Math.floor(patchAcc / PATCH_TICKS) : Math.ceil(patchAcc / PATCH_TICKS);
	patchAcc -= steps * PATCH_TICKS;
	var n = old + steps;
	if (PATCHES.length && n > PATCHES.length) { n = PATCHES.length; patchAcc = 0; }
	if (n < 1) { n = 1; patchAcc = 0; }
	return n;
}

// A step button (Key Track): Push toggles it on each press, either way means
// "next value". Its menu (p.mate) moves on and goes to the plugin; the button
// is set back to lit-unless-first, and the screen shows the new value briefly.
var toast = "", toastTask = new Task(function () { toast = ""; screenDirty(); }, this);
function stepPress(p, v) {
	var m = byKey[p.mate], n = ((values[p.mate] || 0) + 1) % m.items.length;
	setParam(p.mate, n);
	var raw = liveToRaw(m);
	rawByIdx[m.idx] = raw; outlet(OUT_VST, m.idx, toNorm(m, raw));
	var on = n > 0 ? 1 : 0;
	if (on !== v) setParam(p.key, on);
	toast = (p.short || p.live) + " " + m.items[n];
	toastTask.cancel(); toastTask.schedule(1500);
	screenDirty();
}

// [vst~] outlet 3: get replies, and "index value" whenever a plugin parameter
// changes (its own editor, a patch change, or our own pv echoed back).
function param() {
	var a = arrayfromargs(arguments), i = a[0] | 0;
	if (i < 0) {
		if (i === -4) { nParams = a[1] | 0; log("plugin has " + nParams + " parameters" + (nParams ? "" : ": NodalRed2x didn't load")); }
		if (i === -10) logDelay(a[1] | 0);
		return;
	}
	var ps = byIdx[i];
	if (!ps) return;
	var raw = rawOf(ps[0], a[1]);
	rawByIdx[i] = raw;
	for (var k = 0; k < ps.length; k++) {
		var p = ps[k], v = rawToLive(p, raw);
		if (v === null || values[p.key] === v) continue; // our own change echoed back
		values[p.key] = v;
		var o = P.getnamed(p.varname);
		if (o) o.message("set", v);
	}
	screenDirty();
}

function blocksize(n) { blockSize = n | 0; log("plugin runs in " + blockSize + "-sample blocks"); askDelay(); screenDirty(); }

// The plugin's own delay (its Latency setting): vst~ "get -10" answers in samples. Live
// doesn't compensate it for a plugin inside a Max device, so the console says what to set
// the track's Track Delay to. Asked when DSP starts and whenever the sample rate changes.
var sampleRate = 0, lastDelay = null;
function samplerate(sr) { sr = +sr; if (sr && sr !== sampleRate) { sampleRate = sr; lastDelay = null; askDelay(); } }
function askDelay() { outlet(OUT_VST, "get", -10); }
function logDelay(n) {
	if (n === lastDelay) return;
	lastDelay = n;
	if (!n) { log("plugin delay: 0 samples (nothing to compensate)"); return; }
	var ms = sampleRate ? " = " + (n * 1000 / sampleRate).toFixed(2) + " ms at " + sampleRate + " Hz" : "";
	log("plugin delay: " + n + " samples" + ms + ". Live doesn't compensate it: set this track's Track Delay to -" + n + " samples");
}

// ---------- banks: one per page, Push's lower row and jog wheel pick them ----------
// The six banks are stored in the device file (tools/build.py), so Live loads
// them with the device. About 1 s after load the script reads them back
// ("getparameters"), logs ok / WRONG per bank, and fixes a wrong bank once
// (a saved Set can bring back an older list). live.banks "edit" takes
// slot/name PAIRS; "new" takes a plain list.
var bankFixed = {};
var verifyTask = new Task(function () { P.getnamed("banks").message("getcount"); }, this);
function ensureBanks() { bankFixed = {}; verifyTask.schedule(1000); }
// bank slots are parameter keys (slot A's); nameOf gives the selected slot's Live name
function nameOf(k) {
	if (k === "SlotCur") return byKey["Slot_" + SLOTS[slot]].live; // upper button 7: the selected slot's button
	var p = k && byKey[k];
	if (!p) return "-";
	if (p.sib) return p.sib[slot] ? byKey[p.sib[slot]].live : "-";
	return p.live;
}
function bankNames(bk) {
	var src = morphOn && bk.morphKeys ? bk.morphKeys : bk.encKeys, a = [];
	for (var s = 0; s < 8; s++) a.push(nameOf(src[s]));
	return a;
}
function bankButtons(bk) { var a = []; for (var s = 0; s < 8; s++) a.push(nameOf(bk.btnKeys[s])); return a; }
// live.banks: "edit i name slot param … @buttons slot param …" (pairs; "-" = empty)
// (bank i keeps its name; a section pad can put another section's parameters in it: contentOf)
function editBank(i) {
	var bk = contentOf(i), b = P.getnamed("banks"), e = bankNames(bk), u = bankButtons(bk), msg = ["edit", i, SKIN_BANKS[i].name], t;
	for (t = 0; t < 8; t++) msg.push(t, e[t]);
	msg.push("@buttons");
	for (t = 0; t < 8; t++) msg.push(t, u[t]);
	b.message.apply(b, msg);
}
function recheckBanks() {
	var b = P.getnamed("banks");
	bankFixed = {};
	for (var k = 0; k < SKIN_BANKS.length; k++) b.message("getparameters", k); // -> checkBank
}

// ---------- slots (M4): Patches bank buttons 5–8 pick A–D ----------
// Every bank shows the selected slot's parameters (re-edited in place, like
// Morph), the device panel shows its boxes, Load/Init load into it, and the
// screen shows its letter. One Slot button is lit at a time. Turning the lit
// one off moves to the next slot (A → B → C → D → A): every other bank has the
// selected slot's button on upper button 7, so pressing it steps through.
var SLOTS = "ABCD", slot = 0;
function setParam(key, v) {
	values[key] = v;
	var o = P.getnamed(byKey[key].varname);
	if (o) o.message("set", v);
	if (key === "Patch") for (var n = 2; n <= 8; n++) if (byKey["Patch" + n] && values["Patch" + n] !== v) setParam("Patch" + n, v);
}
function pickSlot(s, on) {
	if (!on) { if (s === slot) pickSlot((s + 1) % 4, true); return; }
	for (var k = 0; k < 4; k++) if (k !== s && values["Slot_" + SLOTS[k]]) setParam("Slot_" + SLOTS[k], 0);
	if (!values["Slot_" + SLOTS[s]]) setParam("Slot_" + SLOTS[s], 1);
	if (s === slot) return;
	slot = s;
	showSlot();
	for (var i = 0; i < SKIN_BANKS.length; i++) editBank(i);
	recheckBanks();
	log("slot " + SLOTS[slot] + ": banks and panel edit slot " + SLOTS[slot]);
	padsPaint(false);
	screenDirty();
}
// device panel: only the selected slot's boxes (all are stacked, built hidden except A's)
function showSlot() {
	for (var i = 0; i < SKIN_PARAMS.length; i++) {
		var p = SKIN_PARAMS[i];
		if (p.slot === undefined || p.role === "slot") continue;
		var o = P.getnamed(p.varname);
		if (o) o.hidden = p.slot === slot ? 0 : 1;
	}
	var t = P.getnamed("title");
	if (t) t.message("set", "Nodal Red Push Skin · slot " + SLOTS[slot]);
}
// the selected slot's key for a slot A key (globals: the key itself)
function sk(key) { var p = byKey[key]; return p && p.sib && p.sib[slot] ? p.sib[slot] : key; }

// ---------- patches (M3): Patches bank, encoder 1 picks (a number 1..N), upper button 4 loads ----------
// A user patch (from the plugin's User_Bank.syx) is a single dump
// F0 33 dev 04 <bank> <prog> … F7. Bytes 4–5 become 00 <slot> (edit buffer of
// the selected slot) and it goes to the plugin as a sysexevent. Its parameters
// then report back; a full read follows to be sure.
// The list is read from the patch manager's files (user_patches.js) when the
// device loads and each time Push goes to the Patches bank, so newly saved
// patches show up; the list built into the device (SKIN_PATCHES) is the
// fallback when the files can't be read.
function hexBytes(hex) { var b = []; for (var k = 0; k < hex.length; k += 2) b.push(parseInt(hex.substr(k, 2), 16)); return b; }
var PATCHES = SKIN_PATCHES.map(function (p) { return { name: p.name, bytes: hexBytes(p.hex) }; });
var patchesRead = false, savedCount = -1;
// Save (Patches upper button 2): read the slot back from the plugin, then
// write it as the next "Push NNN" (user_patches.js) and select it in the list
var saveTask = new Task(function () {
	var bytes = encodeDump(slot, function (i) { return rawByIdx[i] === undefined ? 0 : rawByIdx[i]; });
	var name = savePatch(bytes, PATCHES);
	if (!name) { log("SAVE FAILED: can't write in " + saveDir() + " (does the folder exist? build.py --install makes it)"); return; }
	log("saved slot " + SLOTS[slot] + " as " + name + " in " + saveDir());
	rescanPatches();
	for (var i = 0; i < PATCHES.length; i++) if (PATCHES[i].name === name) { setParam("Patch", i + 1); loadedPatch[slot] = i; }
	screenDirty();
}, this);
function startSave() {
	if (!nParams) { log("save: NodalRed2x isn't loaded"); loadResetTask.schedule(150); return; }
	readall();                 // fresh values first (they come back within a few ms)
	saveTask.schedule(400);
	loadResetTask.schedule(150);
}
function rescanPatches() {
	var r = readUserPatches();
	if (r !== null) {
		var sv = readSavedPatches();
		if (sv.length !== savedCount) log("saved patches: " + sv.length + " in " + saveDir());
		savedCount = sv.length;
		r = r.concat(sv);
	}
	if (r === null) {
		if (!patchesRead) log("user patches: can't read User_Bank.syx (" + patchDirs().join(", ") + "); using the " + PATCHES.length + " built in");
	} else {
		var changed = !patchesRead || r.length !== PATCHES.length;
		for (var i = 0; !changed && i < r.length; i++) changed = r[i].name !== PATCHES[i].name || r[i].bytes.join() !== PATCHES[i].bytes.join();
		PATCHES = r;
		if (changed) log("user patches: " + r.length + " from " + userPatchPath);
	}
	patchesRead = true;
	var d = P.getnamed("draw");
	if (d) d.message.apply(d, ["patchnames"].concat(PATCHES.map(function (p) { return p.name; })));
	if (values.Patch > PATCHES.length && PATCHES.length) setParam("Patch", PATCHES.length);
	screenDirty();
}
var loadedPatch = [-1, -1, -1, -1]; // per slot
var readTask = new Task(function () { readall(); }, this);
var loadResetTask = new Task(function () {
	var names = ["Load", "Init", "Save"];
	for (var n = 0; n < names.length; n++) {
		if (!values[names[n]]) continue;
		values[names[n]] = 0;
		var o = P.getnamed("p_" + names[n]);
		if (o) o.message("set", 0); // the buttons are one-shots: back to unchecked
	}
}, this);
// Init button: load the device's own init patch (built in from maps/init_patch.syx)
function loadInit(p) { sendPatch(hexBytes(p.hex), "init (built in)"); loadedPatch[slot] = -1; screenDirty(); }
// On the Patches bank the screen's list is the picker: Push hides its own
// encoder labels and values there (request_view_state_change), so the list
// can use the whole strip. Other banks: push_focus.js's VIEW_WANT.
var VIEW_PATCHES = {
	EncodersValueStyle: ["None", "None", "None", "None", "None", "None", "None", "None"],
	EncodersVisualStyle: ["None", "None", "None", "None", "None", "None", "None", "None"],
	EncodersShowLabel: [0, 0, 0, 0, 0, 0, 0, 0]
};
function onPatchesBank() { var bk = SKIN_BANKS[shownBank()]; return !!bk && bk.name === "Patches"; }
// knob skin: Push's encoder names and values are hidden on every
// bank; the screen draws them on the knob panel (js/knob_skin.js)
function viewWantHook() { return VIEW_PATCHES; }
function patchIndex() { return values.Patch === undefined ? 0 : values.Patch - 1; } // Patch shows 1..N
function loadPatch(i) {
	var pt = PATCHES[i];
	if (!pt) return;
	sendPatch(pt.bytes, "patch " + (i + 1) + " " + pt.name);
	loadedPatch[slot] = i;
	screenDirty();
}
function sendPatch(src, what) {
	var bytes = src.slice(0);
	bytes[4] = 0x00; // single dump to the edit buffer…
	bytes[5] = slot; // …of the selected slot (0–3 = A–D)
	outlet(OUT_VST, ["sysexevent"].concat(bytes));
	log("loaded " + what + " into slot " + SLOTS[slot] + " (" + bytes.length + " bytes sysex)");
	readTask.schedule(300);
	loadResetTask.schedule(150);
}

// ---------- Morph: upper button 8 switches the encoders to the morph amounts ----------
// Same bank names, only the encoder slots change (re-edited in place); the
// bank buttons stay. Banks without morph amounts are left alone.
var morphOn = false;
function setMorph(on) {
	if (on === morphOn) return;
	morphOn = on;
	for (var i = 0; i < SKIN_BANKS.length; i++) if (contentOf(i).morphKeys) editBank(i);
	log("morph " + (on ? "on: encoders edit the morph amounts" : "off"));
	recheckBanks();
	screenDirty();
}
function banks() {
	var a = arrayfromargs(arguments), b = P.getnamed("banks");
	if (a[0] === "parameters") { checkBank(a[1] | 0, a.slice(2).map(String)); return; }
	if (a[0] !== "count") return;
	var n = Number(a[1]) || 0;
	log("Live has " + n + " banks, the device defines " + SKIN_BANKS.length);
	for (var x = n - 1; x >= SKIN_BANKS.length; x--) { b.message("delete", x); log("deleted extra bank " + (x + 1)); }
	for (var m = n; m < SKIN_BANKS.length; m++) {
		b.message.apply(b, ["new", m, SKIN_BANKS[m].name].concat(bankNames(contentOf(m)), "@buttons", bankButtons(contentOf(m))));
		log("created missing bank " + (m + 1) + " " + SKIN_BANKS[m].name);
	}
	for (var k = 0; k < SKIN_BANKS.length; k++) b.message("getparameters", k); // -> checkBank
}

var rawLogged = false;
function checkBank(i, got) {
	var bk = SKIN_BANKS[i];
	if (!bk) return;
	if (!rawLogged) { rawLogged = true; log("live.banks reply for bank 1: " + got.join(" | ")); }
	// encoder slots, then the buttons if the reply has them (after "@buttons", or slots 9–16)
	var at = got.indexOf("@buttons"), btns = at >= 0 ? got.slice(at + 1, at + 9) : got.length >= 16 ? got.slice(8, 16) : null;
	var want = bankNames(contentOf(i)), wantB = bankButtons(contentOf(i)), bad = [], s, have;
	for (s = 0; s < 8; s++) {
		have = got[s] === undefined || got[s] === "" ? "-" : got[s];
		if (have !== want[s]) bad.push((s + 1) + ": '" + have + "' not '" + want[s] + "'");
	}
	for (s = 1; btns && s < 8; s++) { // button 1 is Push's Back
		have = btns[s] === undefined || btns[s] === "" ? "-" : btns[s];
		if (have !== wantB[s]) bad.push("button " + (s + 1) + ": '" + have + "' not '" + wantB[s] + "'");
	}
	if (!bad.length) { log("bank " + (i + 1) + " " + bk.name + " ok"); return; }
	if (bankFixed[i]) { log("bank " + (i + 1) + " " + bk.name + " STILL WRONG after fixing: " + bad.join(", ")); return; }
	bankFixed[i] = true;
	log("bank " + (i + 1) + " " + bk.name + " WRONG: " + bad.join(", ") + "; fixing");
	editBank(i);
	P.getnamed("banks").message("getparameters", i); // check again
}

// ---------- section pads (pad_sections.js): the top two pad rows ----------
// Pads 1–12 jump to sections (banks) 1–12: row 1 = banks 1–8 (the first page of
// Push's bank row), row 2 = Keyboard, Pressure / Pedal, Triggers, Output. The
// last four pads of row 2 pick slot A–D. A device can't set Push's bank, so a
// section pad
// re-edits the bank Push is showing (same name, like Morph) to the chosen
// section's encoders and buttons; the screen, the Patches view and the pads
// follow the section. Push's own bank row and jog wheel work as before: a
// bank change there (or leaving the device) puts the bank back. The pad of the
// bank Push is showing also puts it back.
var PAD_SECTIONS = 12, PAD_SLOT0 = 12; // pads 0–11 sections, 12–15 slots A–D
// A colour per section, round the colour wheel in bank order, and per slot:
// full brightness on the current one, its dim shade on the others (Push palette hues)
var SECTION_HUES = ["W", 1, 3, 7, 9, 13, 15, 16, 17, 22, 23, 26]; // Patches white, then red, orange, yellow, lime, mint, teal, sky, blue, violet, purple, pink
var SLOT_HUES = [10, 10, 10, 10];                                // all green (no section uses it)
function padColourOf(i) {
	if (i >= PAD_SLOT0) return padHue(SLOT_HUES[i - PAD_SLOT0], i - PAD_SLOT0 === slot ? 0 : 1);
	if (i >= PAD_SECTIONS || i >= SKIN_BANKS.length) return PAD_COL.none;
	return padHue(SECTION_HUES[i], i === shownBank() ? 0 : 1);
}
var overlay = -1, overlayOn = -1; // section `overlay` is shown in bank `overlayOn`
function shownBank() {
	var b = viewState.BankIndex;
	if (b === undefined || b === null) return -1;
	return overlay >= 0 && b === overlayOn ? overlay : b;
}
function contentOf(i) { return overlay >= 0 && i === overlayOn ? SKIN_BANKS[overlay] : SKIN_BANKS[i]; }
function padJump(s) {
	if (s >= PAD_SLOT0) { pickSlot(s - PAD_SLOT0, true); return; }
	if (s >= PAD_SECTIONS) return;
	var b = viewState.BankIndex;
	if (b === undefined || b === null || !SKIN_BANKS[b] || !SKIN_BANKS[s]) return;
	if (s === shownBank()) return;
	if (overlayOn >= 0 && overlayOn !== b) dropOverlay(); // stale (shouldn't happen: pushViewState drops it)
	if (s === b) { dropOverlay(); log("section pad: bank " + (b + 1) + " " + SKIN_BANKS[b].name + " back"); }
	else {
		overlay = s; overlayOn = b;
		editBank(b);
		checkAgain(b);
		log("section pad: " + SKIN_BANKS[s].name + " in bank " + (b + 1) + " (" + SKIN_BANKS[b].name + ")");
	}
	sectionChanged();
}
function dropOverlay() {
	if (overlayOn < 0) return;
	var b = overlayOn;
	overlay = overlayOn = -1;
	editBank(b);
	checkAgain(b);
}
function checkAgain(i) { bankFixed[i] = false; P.getnamed("banks").message("getparameters", i); }
function sectionChanged() {
	lastBank = shownBank();
	if (onPatchesBank()) rescanPatches();
	if (viewed) sendViewState(); // the Patches bank hides Push's encoder labels
	padsPaint(false);
	screenDirty();
}

// ---------- Push hooks (push_focus.js) ----------
function pushInput(name, v) {}
function pushActive(on) {
	if (!on && overlayOn >= 0) { dropOverlay(); log("left the device: section pad overlay off"); sectionChanged(); }
	padsUpdate();
	screenDirty();
}
var lastBank = -1;
function pushViewState(vs) {
	if (overlayOn >= 0 && viewState.BankIndex !== overlayOn) { dropOverlay(); log("bank changed on Push: section pad overlay off"); }
	var sb = shownBank();
	if (sb !== lastBank) { lastBank = sb; if (onPatchesBank()) rescanPatches(); padsPaint(false); }
	screenDirty();
}  // push_focus.js also calls sendViewState() on each change

// ---------- screen ----------
// One picture per bank (js/skin_render.js), no text. Values go as plugin raw
// values from 0; d = default before the plugin has answered.
function rv(key, d) {
	key = sk(key);
	var p = byKey[key], v = values[key];
	if (!p || v === undefined) return d;
	if (p.role) return v;                 // sync on (0/1), clock division (0–6), toggle
	if (p.order) return p.order[v] - p.min;
	if (p.items) return v;
	return v - p.off - p.min;
}
function val(key) { return rv(key, 64); }

var SCENES = {
	"Oscillators": ["osc", [["O1Waveform", 1], ["O2Waveform", 1], ["O2Pitch", 60], ["O2PitchFine", 64], ["FmDepth", 0],
		["PW", 0], ["Mix", 64], ["Sync", 0]]],
	"Filter": ["filter", [["Cutoff", 80], ["Resonance", 30], ["FilterType", 1]]],
	"Amp Envelope": ["adsr", [["AmpEnvA", 0], ["AmpEnvD", 60], ["AmpEnvS", 100], ["AmpEnvR", 40]]],
	"Mod Env": ["modenv", [["ModEnvA", 0], ["ModEnvD", 60], ["ModEnvLevel", 96]]],
	"LFO 1": ["lfo", [["Lfo1Rate", 60], ["PerfLfo1SyncA_div", 3], ["Lfo1Level", 80], ["Lfo1Waveform", 2], ["PerfLfo1SyncA_on", 0]]],
	"LFO 2 / Arp": ["lfo2", [["Lfo2Rate", 60], ["PerfLfo2SyncA_div", 3], ["Lfo2Dest", 3], ["ArpRange", 0], ["PerfLfo2SyncA_on", 0]]]
};

// knob skin: per encoder "t a b" (see js/knob_skin.js). Lists of up
// to 6 values and switches as LEDs, everything else as a knob frame 0–127 on
// the parameter's own scale ring from the skin (0: the plain ring).
var LED_MAX = 6;
function knobArgs(bk, hi) {
	var out = [hi];
	var src = bk && bk.name !== "Patches" ? (morphOn && bk.morphKeys ? bk.morphKeys : bk.encKeys) : [];
	for (var s = 0; s < 8; s++) {
		var key = src[s], k2 = key && byKey[key] ? sk(key) : null, p = k2 && byKey[k2], v = p ? values[k2] : undefined;
		if (!p) { out.push(0, 0, 0); continue; }
		var ring = typeof KNOB_LAYOUT !== "undefined" && KNOB_LAYOUT.beds[key] ? KNOB_LAYOUT.beds[key] : 0;
		if (p.role === "tog" || p.role === "on" || p.role === "play") { out.push(2, 1, v ? 1 : 0); continue; }
		if (p.items && p.items.length <= LED_MAX) { out.push(2, p.items.length, v === undefined ? -1 : v | 0); continue; }
		var n = v === undefined ? 0.5 : p.items ? v / Math.max(1, p.items.length - 1) : toNorm(p, v - p.off);
		out.push(1, Math.round(Math.max(0, Math.min(1, n)) * 127), ring);
	}
	return out;
}
// names, values and list items per encoder, for the knob panel:
// columns joined by "|", each "name^value^item~item…" (separators taken out of the texts)
function clean(t) { return String(t === undefined || t === null ? "" : t).replace(/[|^~]/g, "/"); }
function shownValue(p, v) {
	if (v === undefined) return "";
	if (p.role === "tog" || p.role === "on" || p.role === "play") return v ? "On" : "Off";
	if (p.items) return p.items[v] === undefined ? "" : p.items[v];
	var n = Math.round(v * 100) / 100;
	return p.off < 0 && n > 0 ? "+" + n : String(n);
}
function knobText(bk) {
	var src = bk && bk.name !== "Patches" ? (morphOn && bk.morphKeys ? bk.morphKeys : bk.encKeys) : [], cols = [];
	for (var s = 0; s < 8; s++) {
		var key = src[s], k2 = key && byKey[key] ? sk(key) : null, p = k2 && byKey[k2];
		if (!p) { cols.push(""); continue; }
		var v = values[k2], items = p.items && p.items.length <= LED_MAX && !(p.role === "tog" || p.role === "on" || p.role === "play") ? p.items.map(clean).join("~") : "";
		cols.push(clean(p.live) + "^" + clean(shownValue(p, v)) + "^" + items);
	}
	return cols.join("|");
}
function drawScreen(d) {
	var bank = SKIN_BANKS[shownBank()] || null;
	var tc = viewState.TrackColor;
	if (tc) d.message("setaccent", tc.red / 255, tc.green / 255, tc.blue / 255);
	d.message("warn", nParams ? "" : "NodalRed2x not loaded"); // the only text ever drawn
	var sc = bank && SCENES[bank.name], touched = viewState.EncodersTouched || [], hi = -1;
	for (var k = 0; k < 8; k++) if (touched[k]) hi = k;
	d.message("slot", SLOTS[slot]); // the slot letter in a corner of every bank
	if (bank && bank.name === "Patches") d.message("scene", ["patches", hi, patchIndex(), loadedPatch[slot]].join(" "));
	else if (sc) {
		var args = [sc[0], hi];
		for (var i = 0; i < sc[1].length; i++) args.push(rv(sc[1][i][0], sc[1][i][1]));
		d.message("scene", args.join(" ")); // one string: the renderer splits it
	} else d.message("scene", "none -1");
	d.message("knobs", knobArgs(bank, hi).join(" "));
	d.message("ktext", knobText(bank));
	d.message("toast", toast);
	d.message("bang");
}
