# Nodal Red Push Skin (M4L)

A Push 3 skin for Nodal Red 2X (gearmulator's Nord Lead 2X emulation) on the
latest Live 13 beta, Push 3 tethered. NodalRed2x runs natively on the track; this
device is a MIDI effect placed right before it.

Read `~/Projects/m4l/M4L-PUSH-NOTES.md` before changing anything Push-related.

## Layout

| Path | What |
|---|---|
| `js/push_focus.js` | Push on Live 13: find, focus (viewed + inside + device on), grab / watch, view state, screen calls |
| `js/render.js` | Renderer: the only code that talks to the Push display (bundled as `NodalRender.js`) |
| `js/nodal_m0.js` | M0 test device logic (native: MIDI effect before NodalRed2x) |
| `js/vst_host.js` | vst~ test device logic (NodalRed2x inside the device, bundled as `NodalPushVst.js`) |
| `maps/n2x_params.json` | All 158 NodalRed2x parameters (66 patch + performance / global) with CC numbers, panel regions and value lists |
| `maps/source_parameterDescriptions_n2x.json` | The gearmulator file it was made from |
| `tools/build.py` | Bundles js/, generates and checks the devices (cords, js outlet counts) |
| `device/` | **Generated**, don't edit |

```bash
python3 tools/build.py --install "$HOME/Music/Ableton/User Library/m4l devices"
```

## Design rules (from the Push notes)

- Take controls only while Push shows this device **and** you're inside it
  (`view_state.ButtonsVisible`) **and** the device is on. Never grab the jog
  wheel, display button 1 (Back) or the nudges.
- Pages are `[live.banks]` banks: Push's lower row and the jog wheel pick
  them, we follow `BankIndex`. Bank names never change; every visible
  parameter is in a bank.
- Encoders edit our own Live parameters natively (no encoder grab); the
  device passes changes on to the plugin.
- Draw only the strip y 23–141; resend the view state when shown.

## M0 test

### Setup

A MIDI track with `Nodal Red Push Skin/NodalPushM0.amxd` first, then
NodalRed2x (VST3) right after it. Open the Max Console.

### Steps

1. **Plugin seen.** Console: `after me: device 1 'NodalRed2x' (PluginDevice)`
   and `N parameters in the Live API`, then the list. How many, and do the
   names look like the Nord's (`Cutoff`, `AmpEnvA` …) or per part?
   - If only a few (or none): open NodalRed2x's **Configure** mode in Live,
     click the plugin's amp and filter envelope knobs, then **Find plugin
     again**. The `AmpEnvA -> '…'` lines should now find a match.
2. **Presets.** `presets: N …`: are these patch names? Upper display
   buttons 1 / 2 (see step 4) step through them.
3. **Banks.** Select the track, show the device on Push and press the jog
   wheel to go inside. The lower display row should list **Filter CC** and
   **Envs API** (Push's own bank list, with Back on button 1). Turning the jog
   wheel switches them; the screen shows `bank 0` / `bank 1`.
4. **Focus.** Console: `inside the device (ButtonsVisible true)` then `took
   Track_Select_Buttons`. Upper buttons 1–2 light up; they step presets. Nudge
   left or press display button 1: `outside`, `gave Push back its controls`,
   and the upper row is Push's again. Turning the jog wheel to another device
   and back works as usual (the console logs jog / lower-row events without
   taking them).
5. **CC path (bank Filter CC).** Hold a note, turn encoder 1 (Cutoff), 2
   (Resonance), 4 (Flt Type: does each step change the filter type, and which
   type is which?), 7 (Distortion). Does NodalRed2x's window follow?
6. **API path (bank Envs API).** Encoders 1–4 = amp envelope, 5–8 = filter
   envelope, set through the Live API. The screen's envelope follows encoders
   1–4 and lights up the stage of the touched encoder.
7. **Read back.** Turn knobs in NodalRed2x's own window and change patches:
   `plugin changed: …` lines appear (Live API observers). Our own parameters
   don't follow yet (M2).
8. **Screen.** Accent colour = the track colour; the screen shows only while
   Push shows this device.

Send back the console lines from each step, plus the filter type names in
order (from NodalRed2x's panel).

## vst~ test

`NodalPushVst.amxd` is an **instrument** that loads NodalRed2x (VST3) inside
its own `vst~`. Same Live 13 focus rules as M0: controls are taken only while
Push shows the device, you're inside it (jog wheel pressed in) and the device
is on; only the upper display row, the encoders and their touches. The jog
wheel, display button 1 (Back), the nudges and the lower row stay Push's.

### Setup

Empty MIDI track: drag in `Nodal Red Push Skin/NodalPushVst.amxd`. The
plugin is named in the `vst~` box, so it loads with the device (no script
reload, which would throw away the restored state). Console
(`NodalPushVst: …`): `init`, `is synth`, `outputs`, `plugin has N parameters`,
`N parameter names; first: …`, `encoders: …`, `plugin runs in 64-sample
blocks`. If it says `no plugin loaded`, click **Load plugin**.

### Results so far (2026-12-02)

- Loads, plays, 64-sample blocks; CPU fixed by the plugin's Latency ≥ 2.
- `vst~` reports **2459 parameters**, and none of the names matched
  `AmpEnvA` etc. → the names are now written to a file (step 1).
- The old state (all 2459 values in our own hidden parameter) restored every
  control to 0. Replaced: `vst~` itself is now the hidden Live parameter and
  keeps the plugin's own state. **Confirmed:** values match after saving and
  reopening the Set, and device presets restore too.
- Encoders map to slot A (amp env 13–16, filter env 9–12).
- **Confirmed:** encoders 1–4 reshape the amp envelope drawing on Push and move
  the plugin. vst~ hosting passes every check except patch names.
- Focus and nudge-out work. Program names: 0 (gearmulator exposes none to
  `vst~`; patch names need another route).

### NodalRed2x's 2459 vst~ parameters (from Dump params)

| Index | What |
|---|---|
| 1–68 | Slot A patch: `A O2Pitch` … `A Lfo2Dest` (gearmulator's names, same order as `maps/n2x_params.json`) |
| 69–136, 137–204, 205–272 | Slots B, C, D: same 68 names |
| 273–362 | Performance / global settings (MIDI channels, triggers, bend range, split …) |
| 363 | Bypass |
| 364–2443 | `MIDI CC ch|cc`: 16 channels × 130, added by the VST3 wrapper |
| 2444–2459 | `MIDI PC ch`: 16 program-change parameters, same |

The first 364 names are in `maps/vst_params_n2x.tsv`. Index 364 onward must
never be written: setting a `MIDI CC` parameter sends that CC to the plugin.
The old state restored every one of them to 0, i.e. sent CC 0 for every CC,
which is most likely why all controls jumped fully left.

### Steps

1. **Parameter names.** Click **Dump params**. Console: `wrote 2459
   parameter names to …/NodalRed2x-params.tsv` (in the device's folder).
   Tell me the path; I'll read the file and fix the encoder map.
2. **State.** Change the sound (patch or knobs in **Open editor**), click
   **Print values** (works once the encoders are mapped) and note the sound.
   Save the Set, close it, reopen. Does it sound the same, and does the
   plugin's own window show the same patch and knob positions? Then the same
   with a device preset (save from the device title bar, change the sound,
   load the preset).
3. **Screen.** After the encoder map is fixed: encoders 1–4 reshape the amp
   envelope drawing.

## vst~ CPU

Measured: NodalPushVst costs about 10 % more CPU than NodalRed2x on its own
track. Max for Live gives `vst~` 64-sample blocks (the console prints
`plugin runs in 64-sample blocks`), and gearmulator's DSP emulation pays a
fixed cost per block.

Tried and failed: `vst~` inside `[poly~ … @vs 256]` to get bigger blocks.
Max refuses (`poly~: bad fixed vector size … (256 > 64)`) and the plugin never
runs. A `poly~` can't run bigger blocks than its parent.

**Fix (confirmed):** NodalRed2x's own **Latency** setting at 2 blocks or more
removes the extra cost (about 10 % lower; 1 block brings it back). It's a
global plugin setting (`~/Documents/The Usual Suspects/NodalRed2x/config/NodalRed2x.xml`,
`latencyBlocks`), so it survives Set reloads and also applies to NodalRed2x
on a track. Use 2: about 2.7 ms of extra delay at 48 kHz.
