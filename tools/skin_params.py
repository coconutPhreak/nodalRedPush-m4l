"""Slot A parameters of the real skin: one Live parameter per NodalRed2x patch
parameter, grouped into Push banks.

Sources:
- maps/n2x_params.json: gearmulator's names and ranges
- maps/vst_params_n2x.tsv: the vst~ index of each name ("A Cutoff" -> 4)
- value names: read off the plugin skin's panel labels next to each LED
  (skins/nr2xAnalogFace: AnalogFace.rml valueOn + background.png). Values the
  panel doesn't label are placeholders ("Dest 4").
Plugin value <-> raw value: normalized = (raw - min) / (max - min), checked
against a dump of all 68 slot A values.
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OFF_ON = ["Off", "On"]

# gearmulator name -> menu items (index = raw value)
LISTS = {
    "O1Waveform": ["Pulse", "Saw", "Triangle", "Sine"],
    "O2Waveform": ["Pulse", "Saw", "Triangle", "Noise"],
    "Sync": OFF_ON, "RingMod": OFF_ON, "Distortion": OFF_ON, "O2Keytrack": OFF_ON,
    "FilterVelocity": OFF_ON, "Unison": OFF_ON,
    "FilterType": ["LP12", "LP24", "HP24", "Band", "N+LP", "Off"],
    "FilterKeytrack": ["Off", "1/3", "2/3", "Full"],
    "Lfo1Waveform": ["S&H", "Saw", "Triangle", "Square", "Smooth"],
    "Lfo1Dest": ["PW", "Filter", "Osc 2", "Osc 1+2", "FM"],
    "VoiceMode": ["Mono", "Legato", "Poly"],
    "ModWheelDest": ["Filter", "FM", "Osc 2", "LFO 1", "Morph"],
    "ModEnvDest": ["Osc 2", "FM", "PW", "Dest 4", "Dest 5"],
    "OctaveShift": ["-2", "-1", "0", "+1", "+2"],
    "Lfo2Dest": ["Arp Down", "Arp Up", "Arp Up/Dn", "Amp", "Osc 1+2", "Arp Random", "Arp Echo", "Filter", "Arp 9"],
}
# MIDI controls (performance settings for slot A)
_SRC = (ROOT / "maps/source_parameterDescriptions_n2x.json").read_text()
import re as _re
NOTES = _re.findall(r'"([A-G]#?-?\d)"', _SRC[_SRC.index('"noteNumber":'):])[:128]
assert len(NOTES) == 128 and NOTES[0] == "C-2" and NOTES[127] == "G8", NOTES[:3]
CHANNELS = [str(c) for c in range(1, 17)]
AMOUNT_7 = ["Off", "1", "2", "3", "4", "5", "6", "7"]
CTL_DEST = ["LFO1 Amt", "LFO2 Amt", "Cutoff", "FM Amount", "Osc2 Pitch"]  # gearmulator's channelPressureDest
LISTS.update({
    "PerfChannelPressureAmountA": AMOUNT_7, "PerfExpressionPedalAmountA": AMOUNT_7,
    "PerfChannelPressureDestA": CTL_DEST, "PerfExpressionPedalDestA": CTL_DEST,
    "PerfFilterEnvTriggerA": OFF_ON, "PerfAmpEnvTriggerA": OFF_ON, "PerfMorfTriggerA": OFF_ON,
    "PerfKeyboardSplit": OFF_ON,
    "PerfFilterEnvTriggerMidiChannelA": CHANNELS, "PerfAmpEnvTriggerMidiChannelA": CHANNELS,
    "PerfMorfTriggerMidiChannelA": CHANNELS,
    # menu index i = raw min + i (trigger notes start at 23)
    "PerfFilterEnvTriggerNoteNumberA": NOTES[23:], "PerfAmpEnvTriggerNoteNumberA": NOTES[23:],
    "PerfMorfTriggerNoteNumberA": NOTES[23:], "PerfSplitPoint": NOTES,
})

# Morph: each knob with a morph amount (gearmulator "<name>Sens", -128..127)
# gets a Live parameter named in MORPH_NAME. Every bank with any of them has a
# "Morph" bank button on upper button 8; while it's on, the device re-edits
# the banks so each encoder edits its knob's morph amount ("-" if none).
MORPH_BUTTON = "Morph"
# Push cuts long names: morph amounts are "M " + a short knob name, at most 12
# characters (names of up to 12 characters show in full)
MORPH_NAME = {
    "O2Pitch": "M Osc2 Pitch", "O2PitchFine": "M Osc2 Fine", "FmDepth": "M FM Amount", "PW": "M PulseWidth",
    "Mix": "M Osc Mix", "Cutoff": "M Cutoff", "Resonance": "M Resonance", "FilterEnvAmount": "M F Amt",
    "FilterEnvA": "M F Att", "FilterEnvD": "M F Dec", "FilterEnvS": "M F Sus", "FilterEnvR": "M F Rel",
    "AmpEnvA": "M A Att", "AmpEnvD": "M A Dec", "AmpEnvS": "M A Sus", "AmpEnvR": "M A Rel",
    "ModEnvA": "M MEnv Att", "ModEnvD": "M MEnv Dec", "ModEnvLevel": "M MEnv Amt",
    "Lfo1Rate": "M LFO1 Rate", "Lfo1Level": "M LFO1 Amt", "Lfo2Rate": "M LFO2 Rate", "ArpRange": "M Arp Range",
    "Portamento": "M Glide", "Gain": "M Gain",
}
assert all(len(n) <= 12 for n in MORPH_NAME.values())

# menu order differs from the plugin's value order: menu entry i = raw value ORDER[i]
# (LFO 2 dest: the arp modes first, then the LFO destinations; 6 Echo and 8 are
# in the panel's ARP section)
ORDER = {"Lfo2Dest": [0, 1, 2, 5, 6, 8, 3, 4, 7]}
# vst~ names that aren't "A <name>" or the gearmulator name
VST_NAME = {"PerfLfo1SyncA": "LFO 1 Sync A", "PerfLfo2SyncA": "LFO 2 Sync A"}
# LFO clock sync: one plugin value (0 Off, 1..7 a division) shown as two Live
# parameters: "<name>/on" an Off/On bank button, "<name>/div" a division menu.
# Sync on sends 1 + division, off sends 0.
# "<name>/tog": a value the plugin's panel shows as one on/off LED (Auto, range
# 0–4): a bank button, On sends 1, any value above 0 shows On.
# "<name>/step": a menu with more than two values on a bank button (Filter Key
# Track): each press steps to the next value (round to the first), the button
# is lit while the value isn't the first. The menu itself stays a Live
# parameter (STEP_VALUE names it) on the device panel, in no bank.
STEP_VALUE = {"FilterKeytrack": "KeyTrk Val"}
SYNC_DIVS = ["2/1", "1/1", "1/2", "1/4", "1/8", "1/8.", "1/16"]
# shown value = raw + offset (bipolar knobs)
OFFSET = {"O2Pitch": -60, "O2PitchFine": -64, "Mix": -64, "ModEnvLevel": -64}

# ---------- slots B–D (M4) ----------
# Every slot parameter (vst~ 1–68 for A, +68 per slot) and every performance
# setting with an A–D variant (consecutive indexes) gets a Live parameter per
# slot. Slot A keeps its names; B–D long names are "<letter> <name>" (keys
# "<A key>_<letter>"; long names must be unique), with SLOT_SHORT so they stay
# within Push's 12 characters. Their short names are slot A's name without the
# letter (short names needn't be unique): Push may show those (test). Only the selected
# slot's parameters are in the banks (the device re-edits them on a slot change).
SLOTS = "ABCD"
SLOT_SHORT = {
    "M Osc2 Pitch": "M O2 Pitch", "M Osc2 Fine": "M O2 Fine", "M FM Amount": "M FM Amt",
    "Pulse Width": "PulseWidth", "M PulseWidth": "M PlsWidth", "Osc2 KbdTrk": "O2 KbdTrk",
    "M Resonance": "M Reso", "MEnv Attack": "MEnv Att", "MEnv Amount": "MEnv Amt",
    "M LFO1 Rate": "M L1 Rate", "LFO1 Amount": "LFO1 Amt", "M LFO2 Rate": "M L2 Rate",
    "M Arp Range": "M ArpRange", "Pedal Amount": "Pedal Amt", "Morph Trg Ch": "Mor Trg Ch",
    "Morph Trg Note": "Mor Trg Nt",
}
# Patches bank buttons 5–8 pick the slot ("Slot A"…"Slot D", one lit at a time);
# button 4 is the selected slot's "Play" (B–D): on sets the slot's MIDI channel
# to 1 so it plays along with A (layer, or split with Keyboard Split); off sets
# it back to its own channel (B 2, C 3, D 4).
SLOT_BUTTON = "Slot "
# Upper button 7 on every other bank is the selected slot's Slot button ("Slot B",
# lit): pressing it moves to the next slot (A → B → C → D → A). In the banks'
# button lists it's SLOT_CURRENT, which stands for the selected slot's button.
SLOT_CURRENT = "SlotCur"
PLAY_NAME = "Play"

# banks: one panel section per bank, never mixed. A section with more than 8
# encoder controls continues in its own "… Other" bank.
# (bank name, [(gearmulator name, Live name) on encoders 1–8, None = empty],
#             [(gearmulator name, Live name) on upper display buttons 2–7, None = empty])
# Upper button 8 is the Morph button in banks that have morph amounts.
# Controls with exactly two values (off/on) go on the upper display buttons as
# Push's own bank buttons (stored with the bank like Ableton's Looplet does):
# Push shows them with a check mark and toggles them itself. Button 1 is
# Push's Back, so bank buttons start at button 2. Live names are unique.
BANKS = [
    ("Oscillators", [("O1Waveform", "Osc1 Wave"), ("O2Waveform", "Osc2 Wave"), ("O2Pitch", "Osc2 Pitch"),
                     ("O2PitchFine", "Osc2 Fine"), ("FmDepth", "FM Amount"), ("PW", "Pulse Width"),
                     ("Mix", "Osc Mix")],
                    [("Sync", "Osc Sync"), ("RingMod", "Ring Mod"), ("O2Keytrack", "Osc2 KbdTrk")]),
    # the filter with its envelope on 5–8; Key Track (4 values) steps on button 4
    ("Filter", [("Cutoff", "Cutoff"), ("Resonance", "Resonance"), ("FilterType", "Filt Type"),
                ("FilterEnvAmount", "F Amount"), ("FilterEnvA", "F Attack"), ("FilterEnvD", "F Decay"),
                ("FilterEnvS", "F Sustain"), ("FilterEnvR", "F Release")],
               [("FilterVelocity", "Velocity"), ("Distortion", "Distortion"), ("FilterKeytrack/step", "Key Track")]),
    ("Amp Envelope", [("AmpEnvA", "A Attack"), ("AmpEnvD", "A Decay"), ("AmpEnvS", "A Sustain"),
                      ("AmpEnvR", "A Release")], []),
    ("Mod Env", [("ModEnvA", "MEnv Attack"), ("ModEnvD", "MEnv Decay"), ("ModEnvLevel", "MEnv Amount"),
                 ("ModEnvDest", "MEnv Dest")], []),
    ("LFO 1", [("Lfo1Rate", "LFO1 Rate"), ("PerfLfo1SyncA/div", "LFO1 Clock"), ("Lfo1Level", "LFO1 Amount"),
               ("Lfo1Waveform", "LFO1 Wave"), ("Lfo1Dest", "LFO1 Dest")],
              [("PerfLfo1SyncA/on", "LFO1 Sync")]),
    ("LFO 2 / Arp", [("Lfo2Rate", "LFO2 Rate"), ("PerfLfo2SyncA/div", "LFO2 Clock"), ("Lfo2Dest", "LFO2 Dest"),
                     ("ArpRange", "Arp Range")],
                    [("PerfLfo2SyncA/on", "LFO2 Sync")]),
    # buttons sit above encoders: button 2 Auto over Glide, button 3 Unison over Unison Detune
    ("Voice", [("VoiceMode", "Voice Mode"), ("Portamento", "Glide"), ("PerfUnisonDetune", "Unison Detune")],
              [("Auto/tog", "Auto Glide"), ("Unison", "Unison")]),
    ("Keyboard", [("OctaveShift", "Octave"), ("ModWheelDest", "Wheel Dest"), ("PerfBendRange", "Bend Range"),
                  ("PerfSplitPoint", "Split Point")],
                 [None, None, ("PerfKeyboardSplit", "Split")]),
    ("Pressure / Pedal", [("PerfChannelPressureAmountA", "Prs Amount"), ("PerfChannelPressureDestA", "Prs Dest"),
                          ("PerfExpressionPedalAmountA", "Pedal Amount"), ("PerfExpressionPedalDestA", "Pedal Dest")], []),
    # each trigger's on/off sits above its MIDI channel; encoder 1 stays empty (button 1 is Back)
    ("Triggers", [None, ("PerfFilterEnvTriggerMidiChannelA", "F Trg Ch"),
                  ("PerfFilterEnvTriggerNoteNumberA", "F Trg Note"),
                  ("PerfAmpEnvTriggerMidiChannelA", "A Trg Ch"), ("PerfAmpEnvTriggerNoteNumberA", "A Trg Note"),
                  ("PerfMorfTriggerMidiChannelA", "Morph Trg Ch"), ("PerfMorfTriggerNoteNumberA", "Morph Trg Note")],
                 [("PerfFilterEnvTriggerA", "F Trig"), None, ("PerfAmpEnvTriggerA", "A Trig"), None,
                  ("PerfMorfTriggerA", "Morph Trig")]),
    ("Output", [("Gain", "Gain"), ("PerfMasterTune", "Master Tune")], []),
]


# ---------- patches (M3) ----------
# The plugin's patch manager keeps user patches as single dumps in
# User_Bank.syx (F0 33 dev 04 bank prog <132 nibbles> F7, 139 bytes) and their
# names in User_Bank.syx.json, keyed "prog|<position>|hash|<md5 of the data
# between header and F7>". Read at build time.
PATCH_DIR = Path.home() / "Documents/The Usual Suspects/NodalRed2x/patchmanager"
PATCH_MAX = 512  # the Patch number's range; the device clamps it to the list


# The Patches bank's Init button loads this patch, kept in the project (a copy
# of the user bank's "init", patch 5, made 2026-12-03), so it doesn't depend on
# the user bank.
INIT_PATCH_FILE = ROOT / "maps/init_patch.syx"


# Saved patches (Save button): one single dump per file, "Push NNN.syx", in
# this folder next to the plugin's patch manager (created by build.py
# --install; the device can't create folders). Add it to the plugin's patch
# manager as a folder to see them there too.
SAVE_SUBDIR = "NodalRedPush Patches"
SAVE_DIR = PATCH_DIR.parent / SAVE_SUBDIR


def dump_layout():
    """The single dump's 132 data bytes (after F0 33 dev 04 bank prog) from
    gearmulator's description: per byte a list of [slot A vst~ index, part]:
    "lo" (low nibble), "hi" (bits 4–7 as the low nibble), or [mask, shift] (a
    bit field; Sync bit 0 and RingMod bit 1 share one byte). Signed values
    (morph amounts) are bytes in two's complement. Checked: all user bank
    patches decode in range and re-encode byte for byte."""
    import re
    t = (ROOT / "maps/source_parameterDescriptions_n2x.json").read_text()
    i = t.index('"singledump"'); j = t.index("]", i)
    ents = [dict(re.findall(r'"(\w+)"\s*:\s*"?(\w+)"?', e)) for e in re.findall(r"\{([^{}]*)\}", t[i:j])][6:-1]
    vidx = {}
    for line in (ROOT / "maps/vst_params_n2x.tsv").read_text().splitlines()[1:]:
        a, name = line.split("\t")[:2]
        vidx[name.strip()] = int(a)
    out = []
    for e in ents:
        part = "lo" if e.get("mask") == "f" else "hi" if "shiftL" in e else [int(e["mask"]), int(e["shift"])]
        item = [vidx["A " + e["name"]], part]
        if isinstance(part, list) and part[1] > 0:
            out[-1].append(item)
        else:
            out.append([item])
    assert len(out) == 132, len(out)
    return out


def init_patch():
    d = INIT_PATCH_FILE.read_bytes()
    assert len(d) == 139 and d[0] == 0xF0 and d[1] == 0x33 and d[3] == 0x04 and d[-1] == 0xF7, "init_patch.syx: not an N2x single dump"
    return d.hex()


# A release build (build.py --release) has no user patches built in: the
# device reads them from the user's own patch manager while it runs.
RELEASE = False


def patches():
    """[{"name", "hex"}] in file order; [] without a user bank or in a release build."""
    import hashlib
    if RELEASE:
        return []
    syx = PATCH_DIR / "User_Bank.syx"
    if not syx.exists():
        return []
    d = syx.read_bytes()
    msgs, start = [], None
    for i, b in enumerate(d):
        if b == 0xF0:
            start = i
        elif b == 0xF7 and start is not None:
            msgs.append(d[start:i + 1]); start = None
    names = {}
    meta = PATCH_DIR / "User_Bank.syx.json"
    if meta.exists():
        for k, v in json.loads(meta.read_text())["patches"].items():
            names[k.split("|")[3]] = v.get("name", "")
    out, seen = [], set()
    for n, m in enumerate(msgs):
        assert len(m) == 139 and m[1] == 0x33 and m[3] == 0x04, f"patch {n + 1}: not an N2x single dump"
        name = names.get(hashlib.md5(m[6:-1]).hexdigest()) or f"Patch {n + 1}"
        if name in seen:
            name = f"{name} {n + 1}"
        seen.add(name)
        out.append({"name": name, "hex": m.hex()})
    return out


def load():
    meta = {p["name"]: p for p in json.loads((ROOT / "maps/n2x_params.json").read_text())["params"]}
    vidx, vname = {}, {}
    for line in (ROOT / "maps/vst_params_n2x.tsv").read_text().splitlines()[1:]:
        i, name = line.split("\t")[:2]
        vidx[name.strip()] = int(i)
        vname[int(i)] = name.strip()

    def vst_index(base):
        if "A " + base in vidx:
            return vidx["A " + base]
        if base in vidx:
            return vidx[base]
        # performance settings: vst~ index = gearmulator index + 9 (checked against VST_NAME)
        i = meta[base]["index"] + 9
        assert meta[base]["index"] >= 268, base
        if base in VST_NAME:
            assert vname[i] == VST_NAME[base], (base, vname[i])
        return i

    params, banks, byname = [], [], {}

    def add(gname, live):
        base, _, role = gname.partition("/")
        m = meta[base]
        key = base + ("_" + role if role else "")
        p = {"key": key, "live": live, "varname": "p_" + key, "idx": vst_index(base),
             "min": m["min"], "max": m["max"], "off": OFFSET.get(base, 0)}
        if role == "tog":  # on/off LED on the panel though the value range is wider: on = 1
            p["role"], p["items"] = role, OFF_ON
        elif role == "step":  # a bank button stepping through the menu `mate` (see STEP_VALUE)
            p["role"], p["items"], p["mate"] = role, OFF_ON, base
        elif role:  # LFO clock sync, see SYNC_DIVS
            assert m["max"] - m["min"] == len(SYNC_DIVS), base
            p["role"], p["mate"] = role, base + ("_div" if role == "on" else "_on")
            p["items"] = OFF_ON if role == "on" else SYNC_DIVS
        elif base in LISTS:
            order = ORDER.get(base, list(range(len(LISTS[base]))))
            assert sorted(order) == list(range(m["max"] - m["min"] + 1)), base
            p["items"] = [LISTS[base][r] for r in order]
            if base in ORDER:
                p["order"] = order
        params.append(p)
        byname[live] = p
        return p

    # Patches bank (first): encoder 1 picks a patch, upper button 4 "Load" loads it into the selected slot
    pats = patches()
    if True:  # always: the device reads the user bank while it runs, even if the build machine has none
        # a number 1..N, not a menu: Push draws a menu's names as a horizontal list, which
        # doubled the screen's own vertical list (seen on Push)
        # range 1..PATCH_MAX: the device reads the user bank while it runs, so the list can grow
        params.append({"key": "Patch", "live": "Patch", "varname": "p_Patch", "idx": None, "min": 0,
                       "max": max(PATCH_MAX, len(pats)) - 1, "off": 1, "role": "patch"})
        # knob skin: encoders 2-8 turn the patch too. A Push bank maps each
        # encoder to its own parameter, so "Patch 2".."Patch 8" follow Patch (skin_main.js)
        for n in range(2, 9):
            params.append({"key": f"Patch{n}", "live": f"Patch {n}", "varname": f"p_Patch{n}", "idx": None, "min": 0,
                           "max": max(PATCH_MAX, len(pats)) - 1, "off": 1, "role": "patchalt"})
        params.append({"key": "Load", "live": "Load", "varname": "p_Load", "idx": None, "min": 0, "max": 1,
                       "off": 0, "items": OFF_ON, "role": "load"})
        # upper button 3 "Init" loads the device's own copy of an init patch (INIT_PATCH_FILE)
        params.append({"key": "Init", "live": "Init", "varname": "p_Init", "idx": None, "min": 0, "max": 1,
                       "off": 0, "items": OFF_ON, "role": "init", "hex": init_patch()})
        # upper button 2 "Save" saves the selected slot as a new patch (SAVE_DIR)
        params.append({"key": "Save", "live": "Save", "varname": "p_Save", "idx": None, "min": 0, "max": 1,
                       "off": 0, "items": OFF_ON, "role": "save"})
        banks.append({"name": "Patches", "keys": ["Patch", "Load", "Init", "Save"], "items": ["Patch"] + [f"Patch{n}" for n in range(2, 9)],
                      "buttons": ["-", "Save", "Init", "Load"] + ["Slot_" + L for L in SLOTS], "morph": None})
    for s, L in enumerate(SLOTS):
        params.append({"key": "Slot_" + L, "live": SLOT_BUTTON + L, "varname": "p_Slot_" + L, "idx": None,
                       "min": 0, "max": 1, "off": 0, "items": OFF_ON, "role": "slot", "slot": s})
    morph_button = {"key": "MorphEdit", "live": MORPH_BUTTON, "varname": "p_MorphEdit", "idx": None,
                    "min": 0, "max": 1, "off": 0, "items": OFF_ON, "role": "morph"}
    params.append(morph_button)
    for bname, items, buttons in BANKS:
        assert len(items) <= 8 and len(buttons) <= 6, bname  # button 1 is Back, button 8 Morph
        keys, enc, morph = [], [], []
        for it in items:
            if it is None:
                enc.append("-"); morph.append("-")
                continue
            p = add(*it)
            keys.append(p["key"]); enc.append(p["key"])
            base = it[0].partition("/")[0]
            if base + "Sens" in meta and not it[0].count("/"):
                q = add(base + "Sens", MORPH_NAME[base])
                keys.append(q["key"]); morph.append(q["key"])
            else:
                morph.append("-")
        btn = ["-"]
        for it in buttons:
            if it is None:
                btn.append("-")
                continue
            p = add(*it)
            assert len(p.get("items") or []) == 2, f"{it[0]}: a bank button needs exactly two values"
            keys.append(p["key"]); btn.append(p["key"])
            if p.get("role") == "step":  # its menu: on the device panel, in no bank
                keys.append(add(p["mate"], STEP_VALUE[p["mate"]])["key"])
        has_morph = any(n != "-" for n in morph)
        btn = (btn + ["-"] * 8)[:8]
        assert btn[6] == "-", f"{bname}: upper button 7 is the slot button"
        btn[6] = SLOT_CURRENT
        if has_morph:
            btn[7] = "MorphEdit"
        banks.append({"name": bname, "keys": keys, "items": enc, "buttons": btn,
                      "morph": morph if has_morph else None})

    # slots B–D: a copy of every per-slot parameter
    for p in list(params):
        if p["idx"] is None:
            continue
        base = p["key"].partition("_")[0]
        if 1 <= p["idx"] <= 68:
            step = 68                                   # "B <name>" = "A <name>" + 68
            assert vname[p["idx"]] == "A " + base, base
        elif base.endswith("A") and base[:-1] + "B" in meta:
            step = 1                                    # PerfXxxA, PerfXxxB, … consecutive
        else:
            continue                                    # global performance setting
        p["slot"], p["sib"] = 0, [p["key"]] + [p["key"] + "_" + L for L in SLOTS[1:]]
        for s in range(1, 4):
            L = SLOTS[s]
            q = dict(p, key=p["sib"][s], varname="p_" + p["sib"][s], idx=p["idx"] + step * s, slot=s,
                     live=L + " " + SLOT_SHORT.get(p["live"], p["live"]), short=p["live"])
            if step == 68:
                assert vname[q["idx"]] == L + " " + base, (base, L)
            else:
                assert meta[base[:-1] + L]["index"] == meta[base]["index"] + s, (base, L)
            if "mate" in p:
                q["mate"] = p["mate"] + "_" + L
            params.append(q)
    play = ["Play_" + L if s else None for s, L in enumerate(SLOTS)]
    kb = next(b for b in banks if b["name"] == "Keyboard")
    assert kb["buttons"][1] == "-"
    kb["buttons"][1] = play[1]  # Keyboard upper button 2: the selected slot's Play, next to Split
    for s in range(1, 4):
        base = "PerfMidiChannel" + SLOTS[s]
        m = meta[base]
        params.append({"key": play[s], "live": SLOTS[s] + " " + PLAY_NAME, "short": PLAY_NAME, "varname": "p_" + play[s],
                       "idx": m["index"] + 9, "min": m["min"], "max": m["max"], "off": 0, "items": OFF_ON,
                       "role": "play", "own": s, "slot": s, "sib": play})
        assert vname[m["index"] + 9] == "MIDI Ch " + SLOTS[s]

    # bank slots as keys per slot: name(key, slot) -> Live name, "-" if the slot has none
    by = {p["key"]: p for p in params}

    def name(k, s):
        if k in (None, "-"):
            return "-"
        if k == SLOT_CURRENT:
            return SLOT_BUTTON + SLOTS[s]
        p = by[k]
        if "sib" in p:
            return by[p["sib"][s]]["live"] if p["sib"][s] else "-"
        return p["live"]
    for b in banks:
        b["encKeys"] = [None if k == "-" else k for k in (b["items"] + ["-"] * 8)[:8]]
        b["btnKeys"] = [None if k == "-" else k for k in (b["buttons"] + ["-"] * 8)[:8]]
        b["morphKeys"] = [None if k == "-" else k for k in (b["morph"] + ["-"] * 8)[:8]] if b["morph"] else None
        # stored with the device: slot A, morph off
        b["items"] = [name(k, 0) for k in b["encKeys"]]
        b["buttons"] = [name(k, 0) for k in b["btnKeys"]]
        b["morph"] = [name(k, 0) for k in b["morphKeys"]] if b["morphKeys"] else None
        for s in range(4):
            for k in b["encKeys"] + b["btnKeys"] + (b["morphKeys"] or []):
                assert s == 0 or k in (None, SLOT_CURRENT) or "sib" not in by[k] or len(name(k, s)) <= 12, name(k, s)
    names = [p["live"] for p in params]
    assert len(set(names)) == len(names), "Live parameter names must be unique"
    sens = [p for p in params if p["key"].endswith("Sens")]
    assert len(sens) == len([n for n in meta if n.endswith("Sens")]), "every morph amount is on Push"
    return params, banks


if __name__ == "__main__":
    ps, bs = load()
    print(len(ps), "parameters in", len(bs), "banks")
    for p in ps:
        print(p["idx"], p["key"], p["live"], p.get("items") or (p["min"] + p["off"], p["max"] + p["off"]))


# ---------- panel pictures for the Push screen ----------
# The plugin's own skin (installed with NodalRed2x, not copied into this repo):
# background.png has the panel with knob bodies, scales, LEDs and labels;
# knob.png is 128 knob frames (120 px, 14 per row); button_round.png is the
# LED (off on top, lit below, 31 px). AnalogFace.rml gives every control's
# position on the panel.
SKIN_DIR = Path.home() / "Documents/The Usual Suspects/NodalRed2x/skins/nr2xAnalogFace"

# per-parameter crop overrides [x, y, w, h] in panel pixels, when the generic one cuts labels
PANEL_RECT = {
    "OctaveShift": [170, 1005, 300, 75],   # LEDs in a row, label below
    "Lfo2Dest": [612, 300, 230, 215],      # arp modes left of the LEDs, LFO 2 destinations right
    "Sync": [1295, 630, 210, 58],          # Sync and Ring Mod sit right above each other
    "RingMod": [1295, 591, 210, 58],
}


def panel(params):
    """key -> {"rect": crop, "knob": [x, y] | None, "leds": [[value, x, y], ...]}.
    Single-LED switches get value 1 (lit when on). Empty if the skin isn't installed."""
    import re
    rml = SKIN_DIR / "AnalogFace.rml"
    if not rml.exists():
        return {}
    # absolute positions: controls inside a <div> are placed relative to it
    found = {}  # param -> [(tag, attrs, x, y)]
    stack = []
    for m in re.finditer(r'<(/?)(\w+)((?:[^>"]|"[^"]*")*?)(/?)>', rml.read_text()):
        close, tag, attrs, selfclose = m.groups()
        if close:
            if tag == "div" and stack:
                stack.pop()
            continue
        st = re.search(r"left: (-?\d+)dp; top: (-?\d+)dp", attrs)
        ox = sum(o[0] for o in stack); oy = sum(o[1] for o in stack)
        pm = re.search(r'param="(\w+)"', attrs)
        if pm and st:
            found.setdefault(pm.group(1), []).append((tag, attrs, ox + int(st.group(1)), oy + int(st.group(2))))
        if tag == "div" and not selfclose:
            stack.append((int(st.group(1)), int(st.group(2))) if st else (0, 0))
    out = {}
    for p in params:
        knob, leds = None, []
        for tag, at, x, y in found.get(p["key"], []):
            if tag == "button" and "button_round" not in at:
                continue
            if tag == "knob":
                knob = [x, y]
            elif tag == "button":
                vo = re.search(r'valueOn="(\d+)"', at)
                leds.append([int(vo.group(1)) if vo else 1, x, y])
        if knob:
            rect = [knob[0] - 25, knob[1] - 22, 170, 190]          # scale above, label below
        elif len(leds) == 1:
            rect = [leds[0][1] - 12, leds[0][2] - 30, 210, 90]     # label to the right
        elif leds:
            xs = [l[1] for l in leds]; ys = [l[2] for l in leds]
            rect = [min(xs) - 14, min(ys) - 42, max(xs) - min(xs) + 31 + 190, max(ys) - min(ys) + 31 + 56]
        else:
            continue
        out[p["key"]] = {"rect": PANEL_RECT.get(p["key"], rect), "knob": knob, "leds": leds,
                         "min": p["min"], "max": p["max"]}
    return out
