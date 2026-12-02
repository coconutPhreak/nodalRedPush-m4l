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
SYNC_DIVS = ["2/1", "1/1", "1/2", "1/4", "1/8", "1/8.", "1/16"]
# shown value = raw + offset (bipolar knobs)
OFFSET = {"O2Pitch": -60, "O2PitchFine": -64, "Mix": -64, "ModEnvLevel": -64}

# banks: one panel section per bank, never mixed. A section with more than 8
# encoder controls continues in its own "… Other" bank.
# (bank name, [(gearmulator name, Live name) on encoders 1–8],
#             [(gearmulator name, Live name) on upper display buttons 2–8])
# Controls with exactly two values (off/on) go on the upper display buttons as
# Push's own bank buttons (stored with the bank like Ableton's Looplet does):
# Push shows them with a check mark and toggles them itself. Button 1 is
# Push's Back, so bank buttons start at button 2. Live names are unique.
BANKS = [
    ("Oscillators", [("O1Waveform", "Osc1 Wave"), ("O2Waveform", "Osc2 Wave"), ("O2Pitch", "Osc2 Pitch"),
                     ("O2PitchFine", "Osc2 Fine"), ("FmDepth", "FM Amount"), ("PW", "Pulse Width"),
                     ("Mix", "Osc Mix")],
                    [("Sync", "Osc Sync"), ("RingMod", "Ring Mod"), ("O2Keytrack", "Osc2 KbdTrk")]),
    ("Filter", [("Cutoff", "Cutoff"), ("Resonance", "Resonance"), ("FilterType", "Filt Type"),
                ("FilterEnvAmount", "FEnv Amount"), ("FilterKeytrack", "Key Track")],
               [("FilterVelocity", "Velocity"), ("Distortion", "Distortion")]),
    ("Filter Env", [("FilterEnvA", "FEnv Attack"), ("FilterEnvD", "FEnv Decay"), ("FilterEnvS", "FEnv Sustain"),
                    ("FilterEnvR", "FEnv Release")], []),
    ("Amp Env", [("AmpEnvA", "AEnv Attack"), ("AmpEnvD", "AEnv Decay"), ("AmpEnvS", "AEnv Sustain"),
                 ("AmpEnvR", "AEnv Release")], []),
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
    ("Keyboard", [("OctaveShift", "Octave"), ("ModWheelDest", "Wheel Dest"), ("PerfBendRange", "Bend Range")], []),
    ("Output", [("Gain", "Gain"), ("PerfMasterTune", "Master Tune")], []),
]


def load():
    meta = {p["name"]: p for p in json.loads((ROOT / "maps/n2x_params.json").read_text())["params"]}
    vidx = {}
    for line in (ROOT / "maps/vst_params_n2x.tsv").read_text().splitlines()[1:]:
        i, name = line.split("\t")[:2]
        vidx[name.strip()] = int(i)
    params, banks = [], []
    for bname, items, buttons in BANKS:
        assert len(items) <= 8 and len(buttons) <= 7, bname  # button 1 is Push's Back
        keys = []
        for gname, live in items + buttons:
            base, _, role = gname.partition("/")
            m = meta[base]
            key = base + ("_" + role if role else "")
            p = {"key": key, "live": live, "varname": "p_" + key,
                 "idx": vidx.get(VST_NAME.get(base), vidx.get("A " + base, vidx.get(base))),
                 "min": m["min"], "max": m["max"], "off": OFFSET.get(base, 0)}
            if role == "tog":  # on/off LED on the panel though the value range is wider: on = 1
                p["role"], p["items"] = role, OFF_ON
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
            assert p["idx"] is not None, gname
            params.append(p)
            keys.append(key)
        for gname, _ in buttons:
            p = next(x for x in params if x["live"] == _)
            assert len(p.get("items") or []) == 2, f"{gname}: a bank button needs exactly two values"
        banks.append({"name": bname, "keys": keys, "items": [live for _, live in items],
                      "buttons": ["-"] + [live for _, live in buttons]})
    names = [p["live"] for p in params]
    assert len(set(names)) == len(names), "Live parameter names must be unique"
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
