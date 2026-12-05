// push_focus: Push 3 on Live 13 (bundled in front of the device script by tools/build.py).
// Rules from ~/Projects/m4l/M4L-PUSH-NOTES.md:
// - find Push by type /^push\s*[23]?$/, never a "hack" surface
// - Push moves between devices with the jog wheel: turn = onto a device
//   (view_device), press = inside (view_state.ButtonsVisible), nudge left or
//   display button 1 = out. So the jog wheel, display button 1 and the nudges
//   are never grabbed, and we only take controls while
//   viewed AND inside AND the device is on
// - grab / release / send_value only from a deferred Task, never inside an
//   observer callback; release at once, grab after a short delay
// - draw on the screen while Push shows this device; resend the view state
//   each time it is shown (Push resets it), and only when it differs (our own
//   request comes back through the view_state observer)
// The device script defines:
//   GRAB                    control names to take while active
//   WATCH                   control names to observe without grabbing (logging)
//   pushActive(on)          we took / gave back the controls
//   pushViewState(vs)       parsed view_state changed (BankIndex, EncodersTouched, TrackColor…)
//   pushInput(name, v)      a grabbed or watched control moved
//   drawScreen(d)           send setters to the renderer d, then d.message("bang")
// pad_sections.js (optional, bundled after this file) adds padSetup(), called
// once Push is found.

var P = this.patcher; // callbacks run with another `this`
function log(m) { post(DEVICE_NAME + ": " + m + "\n"); }

var deferQueue = [];
var deferTask = new Task(function () { var q = deferQueue; deferQueue = []; for (var i = 0; i < q.length; i++) q[i](); }, this);
function defer(fn) { deferQueue.push(fn); deferTask.schedule(0); }

var surface = null, myId = 0, controls = [], watched = [];
var viewObs = null, stateObs = null, onObs = null;
var viewed = false, inside = false, deviceOn = true, active = false;
var viewState = {}, logLeft = {};
var grabTask = new Task(function () { if (wantActive() && !active) grabAll(); }, this);

function wantActive() { return viewed && inside && deviceOn; }

function rescan() { setupPush(); }

function setupPush() {
	releaseAll();
	var obs = [viewObs, stateObs, onObs].concat(watched.map(function (w) { return w.api; }));
	for (var o = 0; o < obs.length; o++) if (obs[o]) obs[o].property = "";
	viewObs = stateObs = onObs = null; watched = []; surface = null;
	viewed = inside = false;
	var loose = null;
	for (var i = 0; i < 8; i++) {
		var api = new LiveAPI("control_surfaces " + i);
		if (!api || Number(api.id) === 0) continue;
		var type = String(api.type);
		log("control_surfaces " + i + ": '" + type + "'");
		if (!surface && /^push\s*[23]?$/i.test(type)) surface = api;
		else if (!loose && /push/i.test(type) && !/hack/i.test(type)) loose = api;
	}
	if (!surface) surface = loose;
	if (!surface) { log("no Push control surface found"); return; }
	myId = Number(new LiveAPI("this_device").id);
	log("using Push surface id " + surface.id + ", this device id " + myId);
	controls = resolve(GRAB);
	var w = resolve(WATCH);
	for (var k = 0; k < w.length; k++) {
		w[k].api = new LiveAPI(makeHandler(w[k].name), "id " + w[k].id);
		w[k].api.property = "value";
		watched.push(w[k]);
	}
	var vs = P.getnamed("vs_obj");
	if (vs) vs.message("id", Number(surface.id));
	viewObs = new LiveAPI(onViewDevice, "id " + surface.id);
	viewObs.property = "view_device";
	stateObs = new LiveAPI(onViewStateChange, "id " + surface.id);
	stateObs.property = "view_state";
	onObs = new LiveAPI(onDeviceOn, "this_device parameters 0");
	onObs.property = "value";
	if (typeof padSetup === "function") padSetup(); // pad_sections.js, when bundled
}

function resolve(names) {
	var out = [];
	for (var i = 0; i < names.length; i++) {
		var id = toId(surface.call("get_control", names[i]));
		if (id) out.push({ name: names[i], id: id, api: null });
		else log("control not found: " + names[i]);
	}
	return out;
}

function onViewDevice(args) {
	var a = flatten(args);
	if (a[0] !== "view_device") return;
	var shown = myId !== 0 && Number(a[a.length - 1]) === myId;
	if (shown === viewed) return;
	viewed = shown;
	log("Push " + (shown ? "shows" : "left") + " this device");
	defer(function () {
		if (viewed) { viewSentAt = 0; readViewState(); sendViewState(); screenNow(); }
		updateActive();
	});
}

function onViewStateChange(args) {
	if (flatten(args)[0] !== "view_state") return;
	defer(function () {
		readViewState();
		if (viewed) sendViewState(); // only sends if Push reset it
		updateActive();
		screenDirty();
	});
}

function readViewState() {
	if (!surface) return;
	var s = [].concat(surface.get("view_state")).join(" "), i = s.indexOf("{");
	if (i < 0) return; // <empty>
	try { viewState = JSON.parse(s.slice(i)); } catch (e) { log("view_state not parsed: " + e); return; }
	var was = inside;
	inside = !!viewState.ButtonsVisible;
	if (inside !== was) log((inside ? "inside" : "outside") + " the device (ButtonsVisible " + viewState.ButtonsVisible + "), BankIndex " + viewState.BankIndex);
	pushViewState(viewState);
}

function onDeviceOn(args) {
	var a = flatten(args);
	if (a[0] !== "value") return;
	deviceOn = Number(a[1]) !== 0;
	defer(updateActive);
}

function updateActive() {
	if (wantActive() && !active) { grabTask.cancel(); grabTask.schedule(100); }
	else if (!wantActive() && active) releaseAll();
}

function grabAll() {
	for (var i = 0; i < controls.length; i++) {
		var c = controls[i];
		surface.call("grab_control", "id", c.id);
		c.api = new LiveAPI(makeHandler(c.name), "id " + c.id);
		c.api.property = "value";
	}
	active = true;
	log("took " + controls.map(function (c) { return c.name; }).join(", "));
	pushActive(true);
}

function releaseAll() {
	grabTask.cancel();
	if (!active || !surface) { active = false; return; }
	for (var i = 0; i < controls.length; i++) {
		var c = controls[i];
		if (c.api) { c.api.property = ""; c.api = null; }
		try { surface.call("release_control", "id", c.id); } catch (e) {}
	}
	active = false;
	log("gave Push back its controls");
	pushActive(false);
}

function sendLed(name, x, colour) {
	for (var i = 0; i < controls.length; i++)
		if (controls[i].name === name && controls[i].api) controls[i].api.call("send_value", x, 0, colour);
}

function makeHandler(name) {
	return function (args) {
		var a = flatten(args);
		if (a[0] !== "value") return;
		var v = [];
		for (var i = 1; i < a.length; i++) v.push(Number(a[i]));
		if (!v.length || isNaN(v[0])) return; // the call an observer makes when it is set up
		if ((logLeft[name] = (logLeft[name] === undefined ? 8 : logLeft[name]) - 1) >= 0)
			log("in " + name + " " + v.join(" ") + "   (viewed " + viewed + ", inside " + inside + ")");
		defer(function () { pushInput(name, v); screenDirty(); });
	};
}

// ---- view state: small values, no dials, labels on, so the strip is free ----
var VIEW_WANT = {
	EncodersValueStyle: ["Small", "Small", "Small", "Small", "Small", "Small", "Small", "Small"],
	EncodersVisualStyle: ["None", "None", "None", "None", "None", "None", "None", "None"],
	EncodersShowLabel: [1, 1, 1, 1, 1, 1, 1, 1]
};
var VIEW_DICT = DEVICE_NAME + "View";
var viewDict = new Dict(VIEW_DICT);
var viewSentAt = 0;
// a device script can define viewWantHook() to change the wanted view per bank
var viewRetry = new Task(function () { sendViewState(); }, this);
function norm(a) { return String([].concat(a).map(function (x) { return x === true ? 1 : x === false ? 0 : x; })); }
function sendViewState() {
	var want = typeof viewWantHook === "function" ? viewWantHook() : VIEW_WANT;
	var differs = false;
	for (var k in want) if (norm(viewState[k]) !== norm(want[k])) differs = true;
	if (!differs) return;
	var now = new Date().getTime();
	if (now - viewSentAt < 1000) { // our request echoes back; never loop, but try again when the second is up
		viewRetry.cancel();
		viewRetry.schedule(1000 - (now - viewSentAt) + 50);
		return;
	}
	viewSentAt = now;
	var vs = P.getnamed("vs_obj");
	if (!vs) return;
	viewDict.clear();
	for (var key in want) viewDict.set(key, want[key]);
	vs.message("call", "request_view_state_change", "dictionary", VIEW_DICT);
	log("view state sent");
}

// ---- screen: redraws coalesced to at most ~60 per second ----
var screenTask = new Task(function () { screenPending = false; screenNow(); }, this);
var screenPending = false;
function screenDirty() {
	if (!viewed || screenPending) return;
	screenPending = true;
	screenTask.schedule(16);
}
function screenNow() {
	if (!viewed) return;
	var d = P.getnamed("draw");
	if (d) drawScreen(d);
}

// ---- helpers ----
function flatten(x) {
	if (x === undefined || x === null) return [];
	if (!(x instanceof Array)) { var s = String(x); return s.indexOf(" ") >= 0 ? s.split(" ") : [x]; }
	var out = [];
	for (var i = 0; i < x.length; i++) out = out.concat(flatten(x[i]));
	return out;
}
function toId(res) {
	var a = flatten(res);
	for (var i = 0; i < a.length; i++) if (a[i] === "id" && i + 1 < a.length) return Number(a[i + 1]);
	var n = Number(a[a.length - 1]);
	return isNaN(n) ? 0 : n;
}
// A StringVector from the Live API, names kept whole.
function names(r) { return r === undefined || r === null ? [] : r instanceof Array ? r.map(String) : [String(r)]; }

function notifydeleted() { releaseAll(); }
