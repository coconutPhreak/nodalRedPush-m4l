#!/usr/bin/env python3
"""Builds the Nodal Red Push Skin devices into device/ (+ .maxpat copies for reading).

  NodalPushM0.amxd   M0 test: MIDI effect placed right before NodalRed2x (native hosting)
  NodalPushVst.amxd  vst~ test: instrument hosting NodalRed2x inside the device
  NodalRedPush.amxd  the skin (M1): NodalRed2x in vst~, slot A as Live parameters in Push banks

Scripts are bundled from js/ into one file per [js] object, with unique names
(Max finds scripts by file name across the search path).

    python3 tools/build.py
    python3 tools/build.py --install "$HOME/Music/Ableton/User Library/m4l devices"
"""
import argparse
import json
import sys
import re
import shutil
import struct
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
JS = ROOT / "js"
OUT = ROOT / "device"
MIDI_EFFECT, INSTRUMENT = b"mmmm", b"iiii"
INSTALL_SUBDIR = "Nodal Red Push Skin"
# where --install usually puts it: the knob pictures are looked for here too (not in release builds)
INSTALL_DIR_BUILT = str(Path.home() / "Music/Ableton/User Library/m4l devices")

# ---- M0 test parameters: our own Live parameters, shown in two Push banks ----
# path "cc": sent to the plugin as MIDI CC (channel 1); path "api": set on the
# plugin's matching parameter through the Live API.
FILTER_TYPES = ["Type 1", "Type 2", "Type 3", "Type 4", "Type 5", "Type 6"]  # real names in M1
OFF_ON = ["Off", "On"]
TEST_PARAMS = [
    # key, longname, Nord name, path, cc, enum items (None = 0–127 / range)
    ("cutoff", "Cutoff", "Cutoff", "cc", 74, None),
    ("reso", "Resonance", "Resonance", "cc", 42, None),
    ("fenvamt", "Flt Env Amt", "FilterEnvAmount", "cc", 43, None),
    ("ftype", "Flt Type", "FilterType", "cc", 44, FILTER_TYPES),
    ("fvelo", "Flt Velo", "FilterVelocity", "cc", 45, OFF_ON),
    ("fkey", "Flt Keytrk", "FilterKeytrack", "cc", 46, ["0", "1", "2", "3"]),
    ("dist", "Distortion", "Distortion", "cc", 80, OFF_ON),
    ("gain", "Gain", "Gain", "cc", 7, None),
    ("aa", "Amp A", "AmpEnvA", "api", None, None),
    ("ad", "Amp D", "AmpEnvD", "api", None, None),
    ("as", "Amp S", "AmpEnvS", "api", None, None),
    ("ar", "Amp R", "AmpEnvR", "api", None, None),
    ("fa", "Flt Env A", "FilterEnvA", "api", None, None),
    ("fd", "Flt Env D", "FilterEnvD", "api", None, None),
    ("fs", "Flt Env S", "FilterEnvS", "api", None, None),
    ("fr", "Flt Env R", "FilterEnvR", "api", None, None),
]
TEST_BANKS = [
    {"name": "Filter CC", "items": [p[1] for p in TEST_PARAMS[0:8]]},
    {"name": "Envs API", "items": [p[1] for p in TEST_PARAMS[8:16]],
     "env": {"keys": ["aa", "ad", "as", "ar"], "offset": 0, "label": "Amp Env"}},
]


class Patch:
    def __init__(self, title, kind, size):
        self.title, self.kind, self.size = title, kind, size
        self.boxes, self.lines, self.params, self.deps = [], [], {}, []
        self.banks = []  # [{"name", "items": [long names]}]: stored Push banks
        self.js_boxes = {}  # box id -> script file, for the outlet check

    def box(self, id_, maxclass, rect, pres=None, **kw):
        b = {"id": id_, "maxclass": maxclass, "patching_rect": rect}
        if pres:
            b["presentation"] = 1
            b["presentation_rect"] = pres
        b.update(kw)
        self.boxes.append({"box": b})

    def obj(self, id_, text, rect, ins, outs, outtypes=None, **kw):
        self.box(id_, "newobj", rect, text=text, numinlets=ins, numoutlets=outs,
                 outlettype=outtypes if outtypes is not None else [""] * outs, **kw)

    def js(self, id_, script, rect, outs, **kw):
        self.obj(id_, f"js {script}", rect, 1, outs, **kw)
        self.js_boxes[id_] = script

    def message(self, id_, text, rect, pres=None):
        self.box(id_, "message", rect, pres, text=text, numinlets=2, numoutlets=1, outlettype=[""])

    def comment(self, id_, text, rect, pres=None, **kw):
        self.box(id_, "comment", rect, pres, text=text, numinlets=1, numoutlets=0, **kw)

    def wire(self, src, so, dst, di):
        self.lines.append({"patchline": {"source": [src, so], "destination": [dst, di]}})

    def live_toggle(self, id_, longname, text, rect, pres, initial=None, short=None, **kw):
        """An Off/On Live parameter as a [live.text] toggle showing `text`."""
        v = {"parameter_longname": longname, "parameter_shortname": short or longname, "parameter_type": 2,
             "parameter_enum": ["off", "on"], "parameter_mmax": 1, "parameter_invisible": 0,
             "parameter_initial_enable": 0 if initial is None else 1}
        if initial is not None:
            v["parameter_initial"] = [initial]
        self.box(id_, "live.text", rect, pres, numinlets=1, numoutlets=2, outlettype=["", ""], mode=1,
                 text=text, texton=text, parameter_enable=1, varname=id_,
                 saved_attribute_attributes={"valueof": v}, **kw)
        self.params[id_] = [longname, short or longname, 0]

    def live_param(self, id_, longname, rect, pres, items=None, lo=0, hi=127, initial=64, short=None, **kw):
        """An automatable Live parameter: live.menu for a list, else live.numbox (int).
        initial=None: no initial value, so a new device outputs nothing at load
        (a saved Set still restores and outputs its stored value)."""
        v = {"parameter_longname": longname, "parameter_shortname": short or longname,
             "parameter_initial_enable": 0 if initial is None else 1, "parameter_invisible": 0}
        if items:
            v.update(parameter_type=2, parameter_enum=items, parameter_mmax=len(items) - 1)
            if initial is not None:
                v["parameter_initial"] = [0]
            self.box(id_, "live.menu", rect, pres, numinlets=1, numoutlets=3, outlettype=["", "", "float"],
                     parameter_enable=1, varname=id_, saved_attribute_attributes={"valueof": v}, **kw)
        else:
            v.update(parameter_type=1, parameter_mmin=lo, parameter_mmax=hi, parameter_unitstyle=0)
            if initial is not None:
                v["parameter_initial"] = [initial]
            self.box(id_, "live.numbox", rect, pres, numinlets=1, numoutlets=2, outlettype=["", "float"],
                     parameter_enable=1, varname=id_, saved_attribute_attributes={"valueof": v}, **kw)
        self.params[id_] = [longname, short or longname, 0]

    def blob_pattr(self, id_, name, rect):
        """[pattr] as a hidden, stored-only Live blob parameter: saved with the Set
        and with device presets. parameter_enable must sit in
        saved_object_attributes for an object box, or the pattr is no parameter."""
        self.obj(id_, f"pattr {name}", rect, 1, 3, ["", "", ""], varname=name,
                 saved_object_attributes={"parameter_enable": 1, "parameter_mappable": 0},
                 saved_attribute_attributes={"valueof": {
                     "parameter_longname": name, "parameter_shortname": name,
                     "parameter_type": 3,        # blob
                     "parameter_invisible": 1,   # stored only, not automatable
                     "parameter_initial_enable": 0}})
        self.params[id_] = [name, name, 0]

    def buttons(self, items, x0, y0):
        for n, (bid, msg, dst, label) in enumerate(items):
            self.message(bid, msg, [900 + n * 90, 400, 80, 22], [x0, y0 + n * 24, 110, 20])
            self.wire(bid, 0, dst, 0)
            self.comment(bid + "_c", label, [900 + n * 90, 425, 80, 20])

    def patcher(self):
        p = {
            "fileversion": 1,
            "appversion": {"major": 9, "minor": 2, "revision": 1, "architecture": "x64", "modernui": 1},
            "classnamespace": "box",
            "rect": [100, 100, 1300, 700],
            "openrect": [0, 0, self.size[0], self.size[1]],
            "openinpresentation": 1,
            "default_fontsize": 10.0,
            "default_fontname": "Arial Bold",
            "gridsize": [8, 8],
            "boxes": self.boxes,
            "lines": self.lines,
            "dependency_cache": [{"name": d, "bootpath": ".", "type": "JSON" if d.endswith(".maxpat") else "TEXT",
                                  "implicit": 1} for d in self.deps],
            "autosave": 0,
        }
        if self.params:
            p["parameters"] = dict(self.params, inherited_shortname=1)
        if self.banks:
            # same layout Live's own devices save (e.g. Granulator II): parameter LONG names, "-" = empty slot
            longnames = {v[0] for v in self.params.values()}
            pb = {}
            for i, b in enumerate(self.banks):
                items = (list(b["items"]) + ["-"] * 8)[:8]
                buttons = (list(b.get("buttons", [])) + ["-"] * 8)[:8]  # button 1 = Push's Back: always "-"
                assert buttons[0] == "-", f"{self.title}: bank {b['name']}: button 1 is Push's Back"
                for n in items + buttons:
                    assert n == "-" or n in longnames, f"{self.title}: bank {b['name']}: no parameter '{n}'"
                pb[str(i)] = {"index": i, "name": b["name"], "parameters": items, "buttons": buttons}
            p["parameters"]["parameterbanks"] = pb
        p["project"] = {
            "version": 1, "creationdate": 3590052493, "modificationdate": 3590052493,
            "viewrect": [0.0, 0.0, 300.0, 500.0], "autoorganize": 1,
            "hideprojectwindow": 1, "showdependencies": 1, "autolocalize": 0,
            "contents": {"patchers": {d: {"kind": "patcher", "local": 1} for d in self.deps if d.endswith(".maxpat")},
                         "code": {d: {"kind": "javascript", "local": 1} for d in self.deps if d.endswith(".js")}},
            "layout": {}, "searchpath": {}, "detailsvisible": 0,
            "amxdtype": int.from_bytes(self.kind, "big"), "readonly": 0, "devpathtype": 0, "devpath": ".",
            "sortmode": 0, "viewmode": 0, "includepackages": 0,
        }
        return {"patcher": p}

    def check(self):
        """Wires point at existing boxes, and every [js] box has as many outlets
        as its script declares (outlets = N): a mismatch deletes patch cords on load."""
        ids = {b["box"]["id"]: b["box"] for b in self.boxes}
        for l in self.lines:
            s, d = l["patchline"]["source"], l["patchline"]["destination"]
            assert s[0] in ids and d[0] in ids, f"{self.title}: cord {s} -> {d} to a missing box"
            assert s[1] < ids[s[0]]["numoutlets"], f"{self.title}: cord from {s} past the box's outlets"
        for bid, script in self.js_boxes.items():
            m = re.search(r"^outlets\s*=\s*(\d+)", (OUT / script).read_text(), re.M)
            assert m, f"{script}: no outlets = N"
            assert int(m.group(1)) == ids[bid]["numoutlets"], \
                f"{self.title}: box {bid} has {ids[bid]['numoutlets']} outlets, {script} declares {m.group(1)}"

    def write_plain(self):
        """A plain .maxpat (no device), e.g. a patch loaded by poly~."""
        self.check()
        p = self.patcher()["patcher"]
        for k in ("project", "openinpresentation", "openrect", "dependency_cache"):
            p.pop(k, None)
        (OUT / f"{self.title}.maxpat").write_text(json.dumps({"patcher": p}, indent=1))
        print("wrote", OUT / f"{self.title}.maxpat")

    def write(self):
        self.check()
        pj = json.dumps(self.patcher(), indent=1)
        body = pj.encode("utf-8") + b"\n\x00"
        amxd = (b"ampf" + struct.pack("<I", 4) + self.kind
                + b"meta" + struct.pack("<I", 4) + struct.pack("<I", 0)
                + b"ptch" + struct.pack("<I", len(body)) + body)
        (OUT / f"{self.title}.amxd").write_bytes(amxd)
        (OUT / f"{self.title}.maxpat").write_text(pj)
        print("wrote", OUT / f"{self.title}.amxd")


def bundle(out_name, files, prelude=""):
    parts = ["// GENERATED by tools/build.py from js/ — do not edit.\n", prelude]
    for f in files:
        parts.append(f"\n// ===== js/{f} =====\n" + (JS / f).read_text())
    (OUT / out_name).write_text("".join(parts))


def build_m0():
    name, script, render = "NodalPushM0", "NodalPushM0.js", "NodalRender.js"
    bundle(script, ["push_focus.js", "nodal_m0.js"],
           f"var DEVICE_NAME = {json.dumps(name)};\n"
           f"var TEST_PARAMS = {json.dumps([dict(key=k, longname=ln, nord=nn, path=pa, cc=cc) for k, ln, nn, pa, cc, _ in TEST_PARAMS])};\n"
           f"var TEST_BANKS = {json.dumps(TEST_BANKS)};\n")
    bundle(render, ["render.js"])

    p = Patch(name, MIDI_EFFECT, (640, 169))
    # Push notes pass straight through; the script's MIDI is moved into the
    # high-priority thread by [pipe] (items on separate outlets) -> [pack] ->
    # [iter], so its bytes never interleave with notes.
    p.obj("midiin", "midiin", [30, 20, 45, 22], 1, 1, ["int"])
    p.obj("midiout", "midiout", [30, 300, 55, 22], 1, 0)
    p.wire("midiin", 0, "midiout", 0)
    p.js("js", script, [450, 160, 130, 22], 1, varname="main")
    p.obj("pipe", "pipe 0 0 0 0", [450, 200, 80, 22], 4, 3, ["int", "int", "int"])
    p.obj("pack", "pack 0 0 0", [450, 230, 70, 22], 3, 1, [""])
    p.obj("iter", "iter", [450, 260, 35, 22], 1, 1, [""])
    p.wire("js", 0, "pipe", 0)
    for k in range(3):
        p.wire("pipe", k, "pack", k)
    p.wire("pack", 0, "iter", 0)
    p.wire("iter", 0, "midiout", 0)

    p.obj("thisdevice", "live.thisdevice", [450, 20, 85, 22], 1, 3, ["bang", "int", "int"])
    p.message("m_init", "init", [450, 50, 35, 22])
    p.wire("thisdevice", 0, "m_init", 0)
    p.wire("m_init", 0, "js", 0)

    p.obj("banks", "live.banks", [650, 160, 70, 22], 1, 1, varname="banks")
    p.obj("pre_banks", "prepend banks", [650, 190, 85, 22], 1, 1)
    p.wire("banks", 0, "pre_banks", 0)
    p.wire("pre_banks", 0, "js", 0)

    p.js("draw", render, [800, 160, 110, 22], 1, varname="draw")
    p.obj("lpush", "live.push", [800, 200, 60, 22], 1, 0)
    p.wire("draw", 0, "lpush", 0)
    p.obj("vs_obj", "live.object", [800, 240, 70, 22], 2, 1, varname="vs_obj")

    # the 16 test parameters, two rows of 8 (row = bank)
    p.comment("title", "Nodal Red Push Skin · M0 · put right before NodalRed2x", [30, 400, 300, 20],
              [8, 4, 400, 18], fontsize=11.0)
    for n, (key, longname, nord, path, cc, items) in enumerate(TEST_PARAMS):
        row, col = divmod(n, 8)
        x, y = 8 + col * 62, 30 + row * 46
        bid = "pv_" + key
        p.comment(bid + "_c", longname, [30 + n * 60, 450, 58, 18], [x, y, 60, 16], fontsize=9.0)
        p.live_param(bid, longname, [30 + n * 60, 470, 56, 18], [x, y + 16, 56, 18], items=items,
                     hi=(3 if key == "fkey" else 127))
        pre = "pre_" + key
        p.obj(pre, f"prepend pv {key}", [30 + n * 60, 500, 58, 22], 1, 1)
        p.wire(bid, 0, pre, 0)
        p.wire(pre, 0, "js", 0)
    p.buttons([("b_find", "findPlugin", "js", "Find plugin again"), ("b_rescan", "rescan", "js", "Rescan Push"),
               ("b_banks", "ensureBanks", "js", "Reset banks")], 515, 30)
    p.deps = [script, render]
    return p


def build_vst():
    # vst~ runs in Max for Live's fixed 64-sample blocks. [poly~ … @vs N] can't
    # raise that: "poly~: bad fixed vector size and/or sample-rate (256 > 64)".
    name = "NodalPushVst"
    script, render = name + ".js", "NodalRender.js"
    bundle(script, ["push_focus.js", "vst_host.js"], f"var DEVICE_NAME = {json.dumps(name)};\n")
    bundle(render, ["render.js"])
    p = Patch(name, INSTRUMENT, (420, 169))

    # Push MIDI rebuilt in Max's high-priority thread from notes, CC, channel
    # pressure and pitch bend (poly pressure and program change dropped; channel
    # inlet unwired, so everything is on channel 1), then midiparse's rightmost
    # outlet gives "midievent …" for vst~.
    p.obj("midiin", "midiin", [30, 20, 45, 22], 1, 1, ["int"])
    p.obj("mparse", "midiparse @hires 2", [30, 50, 120, 22], 1, 8)
    p.obj("mformat", "midiformat @hires 2", [30, 80, 120, 22], 7, 1, ["int"])
    p.obj("mevent", "midiparse @hires 2", [30, 110, 120, 22], 1, 8)
    p.wire("midiin", 0, "mparse", 0)
    for o in (0, 2, 4, 5):
        p.wire("mparse", o, "mformat", o)
    p.wire("mformat", 0, "mevent", 0)

    # NodalRed2x is loaded by the script at init ("plug_vst3 NodalRed2x"), so the
    # order is known: plug, count parameters, then restore the stored state.
    # Everything for the plugin goes in at "to_vst"; "dspinfo" asks for the
    # block size the plugin really runs at (-> blocksize in the script).
    p.obj("plugout", "plugout~", [30, 260, 55, 22], 2, 0)
    p.js("js", script, [450, 160, 130, 22], 1, varname="main")
    p.obj("to_vst", "route dspinfo", [30, 170, 85, 22], 2, 2)
    # The plugin is named in the box, so vst~ loads it with the device and then
    # restores its saved state. parameter_enable makes vst~ a hidden Live
    # parameter holding the plugin's own state (saved with the Set and with
    # device presets); autosave keeps a snapshot in the patch as well.
    p.obj("vst", "vst~ 2 2 NodalRed2x @prefer VST3 @autosave 1", [30, 200, 260, 22], 2, 8,
          ["signal", "signal", "", "", "", "", "", ""], varname="nrPlugin",
          saved_object_attributes={"parameter_enable": 1, "parameter_mappable": 0},
          saved_attribute_attributes={"valueof": {
              "parameter_longname": "nrPlugin", "parameter_shortname": "nrPlugin",
              "parameter_invisible": 1, "parameter_initial_enable": 0}})
    p.params["vst"] = ["nrPlugin", "nrPlugin", 0]
    p.wire("to_vst", 1, "vst", 0)
    for k, out, txt in (("pre_pnames", 2, "pnames"), ("pre_param", 3, "param"), ("pre_pgm", 5, "pgmnames")):
        p.obj(k, f"prepend {txt}", [120 + out * 50, 240, 90, 22], 1, 1)
        p.wire("vst", out, k, 0)
        p.wire(k, 0, "js", 0)
    p.wire("vst", 7, "pre_pgm", 0)  # docs also name the right outlet for program names
    p.obj("dsp", "dspstate~", [300, 230, 70, 22], 1, 4, ["int", "float", "int", "int"])
    p.wire("vst", 0, "dsp", 0)
    p.wire("to_vst", 0, "dsp", 0)
    p.obj("pre_bs", "prepend blocksize", [300, 260, 100, 22], 1, 1)
    p.wire("dsp", 2, "pre_bs", 0)
    p.wire("pre_bs", 0, "js", 0)
    p.wire("mevent", 7, "to_vst", 0)
    p.wire("vst", 0, "plugout", 0)
    p.wire("vst", 1, "plugout", 1)
    p.wire("js", 0, "to_vst", 0)
    p.obj("thisdevice", "live.thisdevice", [450, 20, 85, 22], 1, 3, ["bang", "int", "int"])
    p.message("m_init", "init", [450, 80, 35, 22])
    p.wire("thisdevice", 0, "m_init", 0)
    p.wire("m_init", 0, "js", 0)

    p.js("draw", render, [800, 160, 110, 22], 1, varname="draw")
    p.obj("lpush", "live.push", [800, 200, 60, 22], 1, 0)
    p.wire("draw", 0, "lpush", 0)
    p.obj("vs_obj", "live.object", [800, 240, 70, 22], 2, 1, varname="vs_obj")

    p.comment("title", "Nodal Red Push Skin · vst~ test", [450, 300, 200, 20], [8, 4, 300, 18], fontsize=11.0)
    p.buttons([("b_open", "open", "to_vst", "Open editor"), ("b_dump", "dumpparams", "js", "Dump params"),
               ("b_pgm", "pgmnames", "js", "Program names"), ("b_values", "printvalues", "js", "Print values"),
               ("b_load", "loadplugin", "js", "Load plugin"),
               ("b_rescan", "rescan", "js", "Rescan Push")], 8, 28)
    p.deps = [script, render] + p.deps
    return p


def build_skin():
    """M1: NodalRed2x inside vst~ (state kept by vst~), slot A's main parameters plus 3 performance settings (46)
    parameters as Live parameters in six Push banks. The encoders edit those
    parameters natively; the script passes changes to the plugin and sets the
    parameters (without output) when the plugin changes."""
    import skin_params
    from skin_params import load, patches, PATCH_DIR, SAVE_SUBDIR, dump_layout
    params, banks = load()
    pats = patches()
    import knob_assets
    import skin_params
    knob_layout = knob_assets.build()  # None without the NodalRed2x skin: the bank pictures stay
    name, script, render = "NodalRedPush", "NodalRedPush.js", "NodalSkinRender.js"
    bundle(script, ["push_focus.js", "pad_sections.js", "user_patches.js", "skin_main.js"],
           f"var DEVICE_NAME = {json.dumps(name)};\n"
           f"var SKIN_PARAMS = {json.dumps(params)};\n"
           f"var SKIN_BANKS = {json.dumps(banks)};\n"
           f"var SKIN_PATCHES = {json.dumps(pats)};\n"
           f"var PATCH_DIR_BUILT = {json.dumps('' if skin_params.RELEASE else str(PATCH_DIR) + '/')};\n"
           f"var SAVE_SUBDIR = {json.dumps(SAVE_SUBDIR)};\n"
           f"var SKIN_DUMP = {json.dumps(dump_layout())};\n"
           # which scale picture each knob uses (skin_main.js knobArgs); the rest of the layout is the renderer's
           + (f"var KNOB_LAYOUT = {json.dumps({'beds': knob_layout['beds']})};\n" if knob_layout else ""))
    knob_pre = ""
    if knob_layout:
        knob_pre = f"var KNOB_LAYOUT = {json.dumps(knob_layout)};\n"
        if not skin_params.RELEASE:
            knob_pre += f"var KNOB_DIR_BUILT = {json.dumps(str(Path(INSTALL_DIR_BUILT) / INSTALL_SUBDIR) + '/')};\n"
    bundle(render, ["skin_render.js", "knob_skin.js"], f"var SKIN_PATCH_NAMES = {json.dumps([x['name'] for x in pats])};\n" + knob_pre)
    p = Patch(name, INSTRUMENT, (1290, 169))
    p.banks = banks  # stored in the device file: Live loads them with the device

    # MIDI in -> vst~, as in the vst~ test (channel 1, no poly pressure / program change)
    p.obj("midiin", "midiin", [30, 20, 45, 22], 1, 1, ["int"])
    p.obj("mparse", "midiparse @hires 2", [30, 50, 120, 22], 1, 8)
    p.obj("mformat", "midiformat @hires 2", [30, 80, 120, 22], 7, 1, ["int"])
    p.obj("mevent", "midiparse @hires 2", [30, 110, 120, 22], 1, 8)
    p.wire("midiin", 0, "mparse", 0)
    for o in (0, 2, 4, 5):
        p.wire("mparse", o, "mformat", o)
    p.wire("mformat", 0, "mevent", 0)

    p.js("js", script, [450, 160, 130, 22], 1, varname="main")
    p.obj("to_vst", "route dspinfo", [30, 170, 85, 22], 2, 2)
    p.obj("vst", "vst~ 2 2 NodalRed2x @prefer VST3 @autosave 1", [30, 200, 260, 22], 2, 8,
          ["signal", "signal", "", "", "", "", "", ""], varname="nrPlugin",
          saved_object_attributes={"parameter_enable": 1, "parameter_mappable": 0},
          saved_attribute_attributes={"valueof": {
              "parameter_longname": "nrPlugin", "parameter_shortname": "nrPlugin",
              "parameter_invisible": 1, "parameter_initial_enable": 0}})
    p.params["vst"] = ["nrPlugin", "nrPlugin", 0]
    p.wire("mevent", 7, "to_vst", 0)
    p.wire("js", 0, "to_vst", 0)
    p.wire("to_vst", 1, "vst", 0)
    p.obj("plugout", "plugout~", [30, 260, 55, 22], 2, 0)
    p.wire("vst", 0, "plugout", 0)
    p.wire("vst", 1, "plugout", 1)
    p.obj("pre_param", "prepend param", [270, 240, 90, 22], 1, 1)
    p.wire("vst", 3, "pre_param", 0)
    p.wire("pre_param", 0, "js", 0)
    p.obj("dsp", "dspstate~", [380, 230, 70, 22], 1, 4, ["int", "float", "int", "int"])
    p.wire("vst", 0, "dsp", 0)
    p.wire("to_vst", 0, "dsp", 0)
    p.obj("pre_bs", "prepend blocksize", [380, 260, 100, 22], 1, 1)
    p.wire("dsp", 2, "pre_bs", 0)
    p.wire("pre_bs", 0, "js", 0)
    p.obj("pre_sr", "prepend samplerate", [490, 260, 110, 22], 1, 1)
    p.wire("dsp", 1, "pre_sr", 0)
    p.wire("pre_sr", 0, "js", 0)

    p.obj("thisdevice", "live.thisdevice", [450, 20, 85, 22], 1, 3, ["bang", "int", "int"])
    p.message("m_init", "init", [450, 50, 35, 22])
    p.wire("thisdevice", 0, "m_init", 0)
    p.wire("m_init", 0, "js", 0)
    p.obj("banks", "live.banks", [650, 160, 70, 22], 1, 1, varname="banks")
    p.obj("pre_banks", "prepend banks", [650, 190, 85, 22], 1, 1)
    p.wire("banks", 0, "pre_banks", 0)
    p.wire("pre_banks", 0, "js", 0)
    p.js("draw", render, [800, 160, 110, 22], 1, varname="draw")
    p.obj("lpush", "live.push", [800, 200, 60, 22], 1, 0)
    p.wire("draw", 0, "lpush", 0)
    p.obj("vs_obj", "live.object", [800, 240, 70, 22], 2, 1, varname="vs_obj")

    # name label + value box, in bank order, 12 per row (slot A's 94 in 8 rows). Slots B–D
    # have their own boxes at the same places, hidden: the script shows the selected slot's.
    p.comment("title", "Nodal Red Push Skin · slot A", [30, 330, 200, 20], [8, 2, 300, 16], fontsize=10.0,
              varname="title")
    by = {q["key"]: q for q in params}
    akeys = [k for b in banks for k in b["keys"]]
    order = akeys[:2] + ["MorphEdit"] + akeys[2:]
    n = 0  # patching position (every box); m below: panel position (slot A's)

    def box(q, x, y, px, py, hidden):
        vid, key = q["varname"], q["key"]
        p.live_param(vid, q["live"], [px, py + 18, 60, 18], [x + 56, y, 38, 16], items=q.get("items"),
                     lo=q["min"] + q["off"], hi=q["max"] + q["off"], initial=None, hidden=hidden, short=q.get("short"))
        pre = "pre_" + key
        p.obj(pre, f"prepend pv {key}", [px, py + 40, 62, 22], 1, 1)
        p.wire(vid, 0, pre, 0)
        p.wire(pre, 0, "js", 0)
    for m, key in enumerate(order):
        q = by[key]
        r, c = divmod(m, 12)
        x, y = 8 + c * 96, 20 + r * 18
        px, py = 30 + (n % 40) * 64, 400 + (n // 40) * 200 + (n % 2) * 60
        p.comment(q["varname"] + "_c", q["live"], [px, py, 62, 18], [x, y + 1, 56, 16], fontsize=8.0)
        box(q, x, y, px, py, 0)
        assert r < 8, "the panel has 8 rows"
        for sk in q.get("sib", [])[1:]:
            n += 1
            box(by[sk], x, y, 30 + (n % 40) * 64, 400 + (n // 40) * 200 + (n % 2) * 60, 1)
        n += 1
    # knob skin: the hidden Patch 2..8 (encoders 2-8 of the Patches bank), at Patch's place
    for k in [f"Patch{n}" for n in range(2, 9)]:
        box(by[k], 8 + 56, 20, 30 + (n % 40) * 64, 400 + (n // 40) * 200 + (n % 2) * 60, 1)
        n += 1
    # right column, below the device buttons: slot picker A–D (one lit) and the
    # selected slot's Play (B–D; none for A)
    for s, L in enumerate("ABCD"):
        q = by["Slot_" + L]
        p.live_toggle(q["varname"], q["live"], L, [1200 + s * 40, 330, 30, 18], [1170 + s * 28, 120, 26, 18],
                      initial=1 if s == 0 else 0)
        p.obj("pre_" + q["key"], f"prepend pv {q['key']}", [1200 + s * 40, 360, 30, 22], 1, 1)
        p.wire(q["varname"], 0, "pre_" + q["key"], 0)
        p.wire("pre_" + q["key"], 0, "js", 0)
    for L in "BCD":
        q = by["Play_" + L]
        p.live_toggle(q["varname"], q["live"], L + " Play", [1360 + "BCD".index(L) * 60, 330, 50, 18],
                      [1170, 144, 110, 18], hidden=1, short=q["short"])
        p.obj("pre_" + q["key"], f"prepend pv {q['key']}", [1360 + "BCD".index(L) * 60, 360, 50, 22], 1, 1)
        p.wire(q["varname"], 0, "pre_" + q["key"], 0)
        p.wire("pre_" + q["key"], 0, "js", 0)
    p.message("b_open", "open", [900, 400, 40, 22], [1170, 20, 110, 20])
    p.wire("b_open", 0, "to_vst", 0)
    p.comment("b_open_c", "Open editor", [900, 425, 80, 20])
    for n, (bid, msg, label) in enumerate([("b_read", "readall", "Read plugin"), ("b_banks", "ensureBanks", "Reset banks"),
                                           ("b_rescan", "rescan", "Rescan Push")]):
        p.message(bid, msg, [950 + n * 90, 400, 80, 22], [1170, 44 + n * 24, 110, 20])
        p.wire(bid, 0, "js", 0)
        p.comment(bid + "_c", label, [950 + n * 90, 425, 80, 20])
    p.images = knob_layout["files"] if knob_layout else []
    p.deps = [script, render]
    return p


def build_release(version):
    """dist/NodalRedPush-<version>.zip: a "Nodal Red Push Skin" folder with the
    device and its two scripts, for the GitHub release. Built without the
    builder's user patches and patch folder path; the device finds the user's
    own patch manager from its path while it runs."""
    import zipfile
    import skin_params
    skin_params.RELEASE = True
    p = build_skin()
    p.write()
    files = [f"{p.title}.amxd"] + p.deps + p.images
    home = str(Path.home())
    for f in [f"{p.title}.amxd"] + p.deps:
        assert home.encode() not in (OUT / f).read_bytes(), f"{f} contains {home}"
    assert p.images, "release without the knob pictures: the NodalRed2x skin wasn't found"
    dist = ROOT / "dist"
    dist.mkdir(exist_ok=True)
    z = dist / f"NodalRedPush-{version}.zip"
    with zipfile.ZipFile(z, "w", zipfile.ZIP_DEFLATED) as zf:
        for f in files:
            zf.write(OUT / f, f"{INSTALL_SUBDIR}/{f}")
    print("release:", z)
    return z


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--install", metavar="DIR", help=f"also copy devices and scripts into DIR/{INSTALL_SUBDIR}")
    ap.add_argument("--release", metavar="VERSION",
                    help="build the skin for sharing (no user patches or local paths built in) into "
                         "dist/NodalRedPush-VERSION.zip")
    a = ap.parse_args()
    if a.release:
        build_release(a.release)
        return
    OUT.mkdir(exist_ok=True)
    patches = [build_m0(), build_vst(), build_skin()]
    for p in patches:
        p.write()
    if a.install:
        from skin_params import SAVE_DIR
        if SAVE_DIR.parent.exists():
            SAVE_DIR.mkdir(exist_ok=True)  # the device saves patches here and can't create folders
            print("saved patches go to", SAVE_DIR)
        dst = Path(a.install).expanduser() / INSTALL_SUBDIR
        dst.mkdir(parents=True, exist_ok=True)
        for p in patches:
            for f in [f"{p.title}.amxd"] + p.deps + getattr(p, "images", []):
                shutil.copy(OUT / f, dst / f)
        print("installed into", dst)


if __name__ == "__main__":
    main()
