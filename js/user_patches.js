// Nodal Red Push Skin — the user patch list, read from the plugin's patch
// manager files while the device runs (so newly saved patches show up without
// rebuilding the device). Bundled in front of skin_main.js.
//   <home>/Documents/The Usual Suspects/NodalRed2x/patchmanager/
//     User_Bank.syx       single dumps F0 33 dev 04 bank prog <132 nibbles> F7, 139 bytes each
//     User_Bank.syx.json  names, keyed "prog|<position>|hash|<md5 of the bytes between header and F7>"
// <home> comes from the device's own path (/Users/<name>/…), else from the
// machine that built the device (PATCH_DIR_BUILT). If neither can be read the
// list built into the device (SKIN_PATCHES) stays.
// readUserPatches() -> [{name, bytes}] or null if User_Bank.syx can't be read.
// Saved patches (Save button): "Push NNN.syx" files in SAVE_SUBDIR next to the
// patch manager folder, one single dump each; readSavedPatches() lists them,
// savePatch(bytes) writes the next one.

var PATCH_SUBDIR = "/Documents/The Usual Suspects/NodalRed2x/patchmanager/";

function homeDirs() {
	var dirs = [], fp = String((this.patcher && this.patcher.filepath) || (typeof P !== "undefined" && P.filepath) || "");
	var m = fp.match(/(\/Users\/[^\/:]+)/);
	if (m) dirs.push(m[1]);
	if (typeof PATCH_DIR_BUILT !== "undefined" && PATCH_DIR_BUILT) { // "" in a release build
		var b = PATCH_DIR_BUILT.slice(0, PATCH_DIR_BUILT.length - PATCH_SUBDIR.length);
		if (dirs.indexOf(b) < 0) dirs.push(b);
	}
	return dirs;
}
function patchDirs() { return homeDirs().map(function (h) { return h + PATCH_SUBDIR; }); }
function saveDir() { return userPatchPath.replace(/patchmanager\/$/, "") + SAVE_SUBDIR + "/"; }

// whole file as bytes, or null
function readBytes(path) {
	var f = new File(path, "read");
	if (!f.isopen) return null;
	var out = [], n = f.eof;
	f.position = 0;
	while (f.position < n) {
		var chunk = f.readbytes(Math.min(1024, n - f.position));
		if (!chunk || !chunk.length) break;
		for (var i = 0; i < chunk.length; i++) out.push(chunk[i] & 255);
	}
	f.close();
	return out;
}

function utf8(bytes) {
	var s = "", i = 0;
	while (i < bytes.length) {
		var c = bytes[i++];
		if (c < 0x80) s += String.fromCharCode(c);
		else if (c < 0xE0) s += String.fromCharCode(((c & 31) << 6) | (bytes[i++] & 63));
		else if (c < 0xF0) { s += String.fromCharCode(((c & 15) << 12) | ((bytes[i] & 63) << 6) | (bytes[i + 1] & 63)); i += 2; }
		else { i += 3; s += "?"; }
	}
	return s;
}

// an N2x single dump: 139 bytes, F0 33 dev 04 … F7
function isSingle(m) { return m && m.length === 139 && m[0] === 0xF0 && m[1] === 0x33 && m[3] === 0x04 && m[138] === 0xF7; }

// the slot's patch as a single dump, from the plugin's raw values (raw(vstIndex)):
// SKIN_DUMP (tools/skin_params.py dump_layout) gives each data byte's parts
function encodeDump(slot, raw) {
	var out = [0xF0, 0x33, 0x0F, 0x04, 0x01, 0x00]; // header as in the plugin's user bank
	for (var b = 0; b < SKIN_DUMP.length; b++) {
		var v = 0, parts = SKIN_DUMP[b];
		for (var k = 0; k < parts.length; k++) {
			var x = raw(parts[k][0] + 68 * slot) & 255, part = parts[k][1]; // signed: two's complement
			if (part === "lo") v |= x & 15;
			else if (part === "hi") v |= (x >> 4) & 15;
			else v |= (x & part[0]) << part[1];
		}
		out.push(v);
	}
	out.push(0xF7);
	return out;
}

// saved patches: [{name, bytes}] sorted by name
function readSavedPatches() {
	var dir = saveDir(), out = [], f = new Folder(dir);
	f.typelist = [];
	var files = [];
	while (!f.end) {
		var n = String(f.filename || "");
		if (/\.syx$/i.test(n)) files.push(n);
		f.next();
	}
	f.close();
	files.sort();
	for (var i = 0; i < files.length; i++) {
		var b = readBytes(dir + files[i]);
		if (isSingle(b)) out.push({ name: files[i].replace(/\.syx$/i, ""), bytes: b, saved: true });
	}
	return out;
}

// writes "Push NNN.syx" (the next free number); returns its name, or null
function savePatch(bytes, existing) {
	var top = 0;
	for (var i = 0; i < existing.length; i++) {
		var m = /^Push (\d+)$/.exec(existing[i].name);
		if (m) top = Math.max(top, +m[1]);
	}
	var name = "Push " + ("00" + (top + 1)).slice(-3), path = saveDir() + name + ".syx";
	var f = new File(path, "write");
	if (!f.isopen) return null;
	f.writebytes(bytes);
	f.eof = bytes.length;
	f.close();
	var back = readBytes(path);
	return back && back.join() === bytes.join() ? name : null;
}

// MD5 of a byte array -> 32 hex digits (RFC 1321)
function md5(bytes) {
	var K = [], S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21], i;
	for (i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) | 0;
	var len = bytes.length, msg = bytes.slice(0);
	msg.push(0x80);
	while (msg.length % 64 !== 56) msg.push(0);
	var bits = len * 8;
	for (i = 0; i < 8; i++) { msg.push(i < 4 ? (bits >>> (8 * i)) & 255 : i === 4 ? Math.floor(len / 536870912) & 255 : 0); }
	var a0 = 0x67452301, b0 = 0xefcdab89 | 0, c0 = 0x98badcfe | 0, d0 = 0x10325476;
	for (var off = 0; off < msg.length; off += 64) {
		var M = [];
		for (i = 0; i < 16; i++) M[i] = msg[off + 4 * i] | (msg[off + 4 * i + 1] << 8) | (msg[off + 4 * i + 2] << 16) | (msg[off + 4 * i + 3] << 24);
		var A = a0, B = b0, C = c0, D = d0;
		for (i = 0; i < 64; i++) {
			var F, g;
			if (i < 16) { F = (B & C) | (~B & D); g = i; }
			else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) % 16; }
			else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) % 16; }
			else { F = C ^ (B | ~D); g = (7 * i) % 16; }
			var t = D; D = C; C = B;
			var x = (A + F + K[i] + M[g]) | 0, r = S[(i >> 4) * 4 + (i % 4)];
			B = (B + ((x << r) | (x >>> (32 - r)))) | 0;
			A = t;
		}
		a0 = (a0 + A) | 0; b0 = (b0 + B) | 0; c0 = (c0 + C) | 0; d0 = (d0 + D) | 0;
	}
	var hex = "", w = [a0, b0, c0, d0];
	for (i = 0; i < 4; i++) for (var k = 0; k < 4; k++) hex += ("0" + ((w[i] >>> (8 * k)) & 255).toString(16)).slice(-2);
	return hex;
}

var userPatchPath = "";
function readUserPatches() {
	var dirs = patchDirs();
	for (var d = 0; d < dirs.length; d++) {
		var syx = readBytes(dirs[d] + "User_Bank.syx");
		if (!syx) continue;
		userPatchPath = dirs[d];
		var names = {}, js = readBytes(dirs[d] + "User_Bank.syx.json");
		if (js) {
			try {
				var pj = JSON.parse(utf8(js)).patches || {};
				for (var key in pj) names[key.split("|")[3]] = pj[key].name || "";
			} catch (e) { log("User_Bank.syx.json: " + e); }
		}
		var out = [], seen = {}, start = -1;
		for (var i = 0; i < syx.length; i++) {
			if (syx[i] === 0xF0) start = i;
			else if (syx[i] === 0xF7 && start >= 0) {
				var m = syx.slice(start, i + 1);
				start = -1;
				if (!isSingle(m)) continue; // not an N2x single dump
				var n = out.length + 1, name = names[md5(m.slice(6, -1))] || "Patch " + n;
				if (seen[name]) name += " " + n;
				seen[name] = true;
				out.push({ name: name, bytes: m });
			}
		}
		return out;
	}
	return null;
}
