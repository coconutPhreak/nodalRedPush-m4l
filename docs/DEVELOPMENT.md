# NodalRedPush — development notes

How the device is built, the research behind it, and the test steps used
while making it. For what it does and how to use it, see the
[README](../README.md).

`M4L-PUSH-NOTES.md`, mentioned below, is the author's own notes on Push and
Max for Live (not part of this repo).

## Layout

| Path | What |
|---|---|
| `js/push_focus.js` | Push on Live 13: find, focus (viewed + inside + device on), watch, view state, screen calls |
| `js/pad_sections.js` | Section pads: the top two pad rows (single pad controls), taken only while the device has Push and the pads play notes |
| `js/skin_main.js` | The skin: parameters ↔ plugin, banks, Morph, patches, screen scenes (bundled as `NodalRedPush.js`) |
| `js/skin_render.js` | The skin's screen renderer (bundled as `NodalSkinRender.js`) |
| `tools/skin_params.py` | Parameter table: banks, Live names, vst~ indexes, value names, user patches |
| `maps/init_patch.syx` | The Init button's patch (an N2x single dump) |
| `js/render.js`, `js/nodal_m0.js`, `js/vst_host.js` | Renderer and logic of the two test devices (M0 native, vst~ test) |
| `maps/n2x_params.json` | All 158 NodalRed2x parameters (66 patch + performance / global) with CC numbers, panel regions and value lists |
| `maps/source_parameterDescriptions_n2x.json` | The gearmulator file it was made from (gearmulator, GPL-3.0) |
| `maps/vst_params_n2x.tsv` | vst~'s parameter index for each name |
| `tools/build.py` | Bundles js/, generates and checks the devices (cords, js outlet counts, banks) |
| `device/` | **Generated** (not in git), don't edit |

User patches are read from NodalRed2x's `patchmanager/User_Bank.syx` when
building; build again after saving new patches in the plugin.

```bash
python3 tools/build.py --install "$HOME/Music/Ableton/User Library/m4l devices"
```

## Design rules (from the Push notes)

- Upper display row = `Track_State_Buttons` (button 1 is Push's Back), lower
  row = `Track_Select_Buttons` (Push's bank picker): never grab the lower row.
- Take controls only while Push shows this device **and** you're inside it
  (`view_state.ButtonsVisible`) **and** the device is on. Never grab the jog
  wheel, display button 1 (Back) or the nudges.
- Pages are `[live.banks]` banks: Push's lower row and the jog wheel pick
  them, we follow `BankIndex`. Bank names never change; every visible
  parameter is in a bank.
- Encoders edit our own Live parameters natively (no encoder grab); the
  device passes changes on to the plugin.
- Draw only the strip y 23–141; resend the view state when shown.

## Section pads (pad takeover)

Research (read from Live 13's `Push3.app/Contents/Resources/python`, 3.11
bytecode; details in M4L-PUSH-NOTES):

- Every pad is its own control for Max: `<column>_Clip_<row>_Button`, row 0 =
  top (`Push2/elements.pyc _set_element_names`; `mxdcore_client` exposes every
  named control). Grabbing one pad (`grab_control`, M4L priority) leaves the
  other pads to Push, and the grabbed pad's presses come to Max instead of
  playing a note (`suppress_script_forwarding = False` on grab).
- A device can't set Push's bank: `MaxDeviceComponent.request_view_state_change`
  reads only `EncodersShowLabel`, `EncodersValueStyle` and
  `EncodersVisualStyle`. The bank is in Push3's own `DeviceBankRegistry`,
  changed only by its bank row / jog wheel, and `restore_bank` acts only while
  Push is locked to a device.
- The surface's `pad_layout` names Push's pad mode (`note.melodic.64_notes`
  for the normal note layout, `session`, `note.melodic.sequencer`, …).

So a section pad re-edits the bank Push is showing (same name, as Morph does)
to the chosen section's encoders and buttons (`contentOf(i)` in skin_main.js).
Morph, slots and the bank check all go through `contentOf`, and a bank change
on Push, leaving the device, or the shown bank's own pad puts the bank back.
The screen, the Patches view state and the pad lights follow `shownBank()`.
The 1 s bank check after load fixes a bank a Set saved while a pad section was
shown.

Pads are grabbed only while push_focus is active (viewed, inside, on) **and**
`pad_layout` is `note.melodic.64_notes` (or unreadable); a grab waits while a
top-row pad is held (observed ungrabbed), so its note-off reaches the track.
The observers' set-up call (last value) is ignored, so a re-grab never jumps.
Pads 1–12 are sections (banks 1–12), pads 13–16 slots A–D (`pickSlot`, which
repaints the pads however the slot changes). Colours: a Push palette hue per
section, one green for all four slots (`SECTION_HUES`, `SLOT_HUES` in skin_main.js), full on the
current one, its first dim shade on the rest. Push3's `colors.pyc`: hues 1–26,
dim shades at 64 + 2·(hue − 1) + 1 and + 2; Patches uses white (122 / 123).

Push's bank row can't follow a section pad: the bank-name highlight is drawn by
Push in the screen's lower row, outside the strip a device may draw, and the
chosen section is often on the other page of the row. (Max's `send_value`
reaches a control's LED even ungrabbed, per `mxdcore_client._receive_value`,
but Push repaints that row itself.)

### Steps (`Nodal Red Push Skin/NodalRedPush.amxd`)

1. Load it on a MIDI track. Console: `pad sections: 16 pads found, pad layout
   '…'`: what does it say the layout is?
2. Step into the device (jog wheel press). Console: `pad sections on: took the
   top 2 pad rows`. The top two rows light (each section in its colour, the current
   bank's pad bright, the slot pads green), the
   rest still play notes.
3. Press pads: the encoders, upper buttons and screen switch to that section;
   the lit pad follows (`section pad: Amp Envelope in bank 2 (Oscillators)`).
   Patches pad: the patch list with Push's encoder labels hidden. Slot pads
   (row 2, pads 5–8): the slot changes, its pad turns bright green, every bank edits
   that slot.
4. Bank row / jog wheel: works as before and puts the bank back
   (`bank changed on Push: section pad overlay off`).
5. Nudge out, Session mode, sequencer layout, another device, device off:
   `pad sections off: gave the pads back` each time and every pad plays again.
6. Hold a top pad, step in: `pad sections wait: a top pad is held`, taken when
   let go, no hanging note.

## Knob skin

Every bank shows the plugin's own panel across the screen strip (y 23–141),
drawn from NodalRed2x's *nr2xAnalogFace* skin. Push's own encoder names and
values are hidden on every bank (`viewWantHook` → `VIEW_PATCHES`), so the
device draws them.

- **Pictures.** `tools/knob_assets.py` reads the skin from
  `~/Documents/The Usual Suspects/NodalRed2x/skins/nr2xAnalogFace` and writes
  `device/nrk_beds.png` (each knob's printed scale ring, cut from
  `background.png`), `nrk_knobs.png` (the 128 knob frames), `nrk_leds.png`
  and `nrk_logo.png`. Half-size copies go to `assets/src/` (not in git: they're
  the plugin's artwork). Without the skin the build leaves the pictures out
  and the device keeps the bank pictures. Pure Python plus `sips` (no PIL).
- **No clip.** Max's JS MGraphics has no `clip`, so the round edges are in the
  PNGs' alpha. The renderer may use only methods in Max's
  `jit.mgraphics.maxref.xml`.
- **Loading** (`js/knob_skin.js`, bundled into `NodalSkinRender.js` after
  `skin_render.js`): next to the device first, then the install folder from
  the build (`KNOB_DIR_BUILT`, left out of release builds). Each file tries
  `new Image(path)`, the `Macintosh HD:` path, then `jit.matrix importmovie`;
  the Max console logs `NodalKnobs: <file>: <how>` or why it failed.
- **Banks.** `skin_main.js` sends `knobs` (per encoder: a knob frame 0–127 on
  its ring, or LEDs for lists of up to 6 values and switches) and `ktext`
  (names, values, list items). A touched encoder's knob and label take the
  track colour.
- **Patches page.** The NodalRed2x logo (left), a red LED display with the
  patch list in slanted 14-segment letters (middle; the selected patch large,
  a lit LED at the patch loaded into the slot) and the slot letter with
  A–D LEDs (right). All eight encoders turn the patch: hidden parameters
  *Patch 2*–*Patch 8* (role `patchalt`) follow *Patch*. Turning is slowed:
  one patch per `PATCH_TICKS` (10) of encoder movement, counted from the
  value the device last set, because Push sweeps the 1–512 range at one
  speed. Upper buttons: 2 Save, 3 Init, 4 Load, 5–8 slots A–D.
- **Step buttons.** Filter Key Track has four values but sits on upper button
  4: role `step` (`skin_params.STEP_VALUE`). Each press, whichever way Push
  toggles it, steps the menu *KeyTrk Val* (Off → 1/3 → 2/3 → Full → Off) and
  sets the button lit unless Off; the screen shows the new value for 1.5 s
  (`toast`).

### Steps

1. Build and install; load *NodalRedPush* and focus it on Push. The Max
   console says `NodalKnobs: knob skin on`.
2. Turn each encoder on Oscillators and Filter: the knob turns with Push,
   the value above it changes, a touched knob lights in the track colour.
   Filt Type shows its six choices with the selected one lit.
3. Press Key Track (Filter, button 4) five times: the screen shows 1/3,
   2/3, Full, Off, 1/3; the button is lit unless Off.
4. On Patches, turn any encoder slowly: one patch per few clicks; the
   selected patch is large in the middle, Load loads it (lit LED).
5. Rename `nrk_knobs.png` in the install folder and reload: the bank
   pictures come back and the console says which file failed.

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
on a track. Use 2: about 2.7 ms of extra delay at 48 kHz. Live doesn't compensate a
plugin's delay inside a Max device: the console logs the plugin's reported
delay (`vst~ get -10`) when audio starts, e.g. `plugin delay: 128 samples =
2.67 ms at 48000 Hz`; set the track's Track Delay to minus that many samples
so clips play on the grid (notes played live stay that much late).

## M1: slot A editor (`NodalRedPush.amxd`)

NodalRed2x inside `vst~` (state kept by `vst~`, plugin Latency 2). Slot A's
43 main parameters plus 5 performance settings (shown as 7 controls) are Live parameters in ten banks: one panel section per
bank, never mixed; a section with more than 8 encoder controls would continue
in an "… Other" bank. Controls with exactly two values (off/on) are the
bank's **display buttons** (upper row, buttons 2–8, stored with the bank the
way Ableton's Looplet does it): Push shows them with a check mark above the
button and toggles them itself; nothing is grabbed. Button 1 stays Push's
Back.

| Bank | Encoders | Upper buttons 2–4 |
|---|---|---|
| Oscillators | Osc1 Wave, Osc2 Wave, Osc2 Pitch, Osc2 Fine, FM Amount, Pulse Width, Osc Mix | Osc Sync, Ring Mod, Osc2 KbdTrk |
| Filter | Cutoff, Resonance, Filt Type, F Amount, F Attack, F Decay, F Sustain, F Release | Velocity, Distortion, Key Track (a step button, below) |
| Amp Envelope | A Attack, A Decay, A Sustain, A Release | |
| Mod Env | Attack, Decay, Amount, Dest | |
| LFO 1 | Rate, Clock, Amount, Wave, Dest | LFO1 Sync |
| LFO 2 / Arp | Rate, Clock, Dest, Arp Range | LFO2 Sync |
| Voice | Voice Mode, Glide, Unison Detune | Auto Glide (over Glide), Unison (over Unison Detune) |
| Keyboard | Octave, Wheel Dest, Bend Range, Split Point | Split (over Split Point) |
| Pressure / Pedal | Prs Amount, Prs Dest, Pedal Amount, Pedal Dest | |
| Triggers | –, F Trg Ch, F Trg Note, A Trg Ch, A Trg Note, Morph Trg Ch, Morph Trg Note | F Trig, A Trig, Morph Trig (each over its channel) |
| Output | Gain, Master Tune | |

**Knob skin.** When the knob pictures load, every bank shows the NodalRed2x
panel instead of the pictures below; see "Knob skin" further down. Without
them the screen draws no text (Push's own rows show the bank, names and values),
only a picture per bank in the track colour (M2, `js/skin_render.js`, bundled
as `NodalSkinRender.js`). Touching an encoder lights its part:

| Bank | Picture |
|---|---|
| Oscillators | Osc 1 wave (left) and Osc 2 wave (right): Osc 2 at its pitch ratio, reset each Osc 1 cycle with Osc Sync, pulse width on pulse waves, FM bends Osc 1, brightness = Osc Mix level |
| Filter | response curve for Filt Type (amplitude over 6 octaves, faint octave lines, so 12 and 24 dB/oct slopes look different), cutoff line, resonance peak |
| Amp Envelope | the amp env with exponential segments (attack eases into the peak, decay and release fall fast then slowly) |
| Mod Env | attack/decay up or down from the centre by Amount |
| LFO 1 | the wave (S&H, Saw, Triangle, Square, Smooth), cycles from Rate, or per bar from Clock with a beat grid when LFO1 Sync is on; height = Amount |
| LFO 2 / Arp | an arp mode: the note pattern over Arp Range (1–4 octaves); Amp, Osc 1+2, Filter: a triangle LFO |
| Voice, Keyboard, Output | nothing |

The pictures are illustrations from the parameter values, not measured from
the plugin. The only text ever drawn is "NodalRed2x not loaded" if the plugin
fails.

The encoders edit the Live parameters, Push shows names
and values, the device passes changes to the plugin. Changes made in the
plugin's own window set the Live parameters (no feedback loop). Menu value
names come from the plugin panel's labels; `Dest 4/5`, `Arp 9` are values the panel
doesn't label. LFO2 Dest lists the arp modes first (Down, Up, Up/Dn, Random,
Echo, 9: the panel's ARP section), then Amp, Osc 1+2, Filter. LFO1/LFO2 Sync
(button) and Clock (2/1 … 1/16) together set the plugin's one LFO sync value
(performance, slot A): Sync off sends Off, on sends the Clock division.
**Patches (M3).** Bank 1 "Patches": encoder 1 **Patch** (a number, matching the list on the screen) picks one of your
user patches (the plugin's `patchmanager/User_Bank.syx`, names from
`User_Bank.syx.json`; unnamed ones are "Patch N"), upper button 4 **Load**
loads it into slot A, upper button 3 **Init** loads the device's own init
patch (`maps/init_patch.syx`, a copy of user patch 5 "init", built into the
device, so it works whatever is in the user bank). The device sends the stored single dump with bytes 4–5
set to `00 00` (edit buffer, slot A; gearmulator `n2xstate.cpp` accepts single
dumps only for the edit buffer) as a `vst~` `sysexevent`, then reads the
plugin's values back. The screen lists the names around the selected one in large
text over the whole strip (Push hides its own encoder labels and values on
this bank only); a square marks the patch last loaded. The device reads the list itself
(`js/user_patches.js`: the `.syx` file, names matched by the MD5 of each dump's
data) when it loads and each time Push goes to the Patches bank, so patches
you save in the plugin show up without rebuilding the device; the console
logs `user patches: N from …` when the list changes. The patch manager folder
is found from the device's own path (`/Users/<name>/…`), else the building
machine's; if neither can be read, the list built into the device is used.
Patch's range is 1–512 and the device holds it at the list's last patch.

**Save.** Upper button 2 on Patches saves the selected slot as a new patch,
"Push 001", "Push 002", … (one `.syx` single dump per file, so you can rename
them in Finder) in `~/Documents/The Usual Suspects/NodalRed2x/NodalRedPush
Patches/`. `tools/build.py --install` creates that folder (Max can't create
folders). The list shows them after the user bank's patches, and the new one
is selected and marked as the slot's patch. To see them in the plugin too, add
the folder to the plugin's patch manager. The device builds the dump itself
from the plugin's values (it reads them back first): the byte layout is
gearmulator's `singledump` description (`dump_layout()` in
`tools/skin_params.py`; Sync and Ring Mod share a byte, morph amounts are
two's complement). Every user bank patch decodes in range and re-encodes byte
for byte. It never writes to the plugin's own User Bank, which the plugin
keeps in memory and rewrites itself.
Factory patches (ROM) aren't included.

**Morph.** The 25 morph amounts (gearmulator's `…Sens`, −128…+127: how far
each knob moves when the morph source, e.g. the mod wheel with Wheel Dest =
Morph or the Morph trigger, is fully on) are Live parameters named
"M " + a short knob name ("M Cutoff", "M F Rel": Push cuts longer names). Upper button 8 is a **Morph** bank button in every bank that
has them: while it's on, the device re-edits those banks so each encoder edits
its own knob's morph amount (slots without one are empty); off restores the
knobs. Bank names never change. The MIDI controls (pressure, pedal, triggers,
split) are slot A / global performance settings.
Auto Glide (the plugin's `Auto`, range 0–4) is an on/off LED on the panel:
On sends 1, any value above 0 shows On.
Names on Push's icon list (see M4L-PUSH-NOTES) are avoided: `Filt Type`,
`Osc Sync`. Filt Type's sixth value has no panel LED and is shown as
`Off`. Unison Detune, Bend Range and Master Tune are performance settings
(one value for all four slots, saved with the performance, not the patch).

**Slots B–D (M4).** Every slot parameter and every per-slot performance
setting has a Live parameter per slot (356 in all). Push shows the short
name, which is the same in every slot ("Cutoff"; the slot is the letter on
the screen). Long names must be unique, so B–D's are "B Cutoff", "C M F Rel",
… (shortened to 12 characters, e.g. "B PulseWidth", "B Mor Trg Nt"); Live's
automation lanes and the banks use those. Global settings stay single: Unison Detune,
Bend Range, Master Tune, Split, Split Point, and Patch, Load, Init, Morph.
On the **Patches** bank, upper buttons 5–8 are **Slot A**–**Slot D** (also
A B C D on the device, right column): one is lit at a time. Every other bank
has the selected slot's button on upper button 7 ("Slot B", lit, next to
Morph): pressing it moves to the next slot (A → B → C → D → A), so you can
change slots without leaving the bank. Pressing the lit button on Patches
does the same. Picking a slot re-edits every bank in place
(encoders and buttons, `live.banks edit … @buttons …`) to that slot's
parameters, with Morph on or off as it is; the device panel shows only that
slot's boxes (all four sets are stacked, the others hidden) and its title
says the slot; the screen shows the slot letter in the strip's right margin
on every bank; Load and Init load into it (single dump prog byte = slot,
0–3), and the patch list's square marks the patch last loaded into it.
Upper button 2 on **Keyboard** (next to Split) is the selected slot's **Play** (B–D; empty for A):
on sets the slot's MIDI channel (performance "MIDI Ch B/C/D") to 1, the
channel A and the device play on, so the slot layers with A, or splits with
Keyboard **Split** / **Split Point**; off sets it back to its own channel
(B 2, C 3, D 4). Play shows On whenever the slot's channel is 1.

### Steps

1. **Load.** Empty MIDI track, drag in `NodalRedPush.amxd`. Console:
   `init: 357 parameters in 12 banks`, `plugin has 2459 parameters`,
   `banks set: Oscillators, …`, `plugin runs in 64-sample blocks`. The
   device's boxes show the plugin's current patch (compare with
   **Open editor**).
2. **Banks.** Show the device on Push and press the jog wheel to go in. The
   lower row lists the ten banks; the jog wheel turns through them. Any extra
   bank (e.g. one named after the device, or "Parameters")?
3. **Encoders.** On each bank turn every encoder: the sound changes, the
   plugin's window follows, Push shows the right name and value (menus as
   words). Without the knob pictures, Amp Envelope draws the envelope,
   the touched stage lit.
4. **Plugin → Push.** Turn knobs and press buttons in the plugin's window,
   and load a patch there: the device boxes and Push's values follow.
5. **Menus.** Check the names against the plugin panel: Osc waves, Filter
   Type, Key Track, LFO 1 wave and destination, Mod env destination, Wheel
   destination, Voice Mode, LFO 2 destination, Octave. Note any that are off
   by one or wrong.
6. **Automation.** Record a Cutoff move in a clip or in arrangement; play it
   back: the plugin follows.
7. **State.** Change the sound, save, close, reopen: same sound, same
   values on the device and on Push. Same with a device preset.

8. **Upper display buttons** (the row under the knobs). On Oscillators,
   Filter and Voice, buttons 2–4 show the on/off controls with a check mark
   (Sync, Ring Mod, Osc2 KbdTrk / Velocity, Distortion / Unison); pressing
   one toggles it, the plugin follows. Button 1 stays Back; the lower row
   still picks banks. Console once: `live.banks reply for bank 1: …` (shows
   how Live reports buttons; send it to me).
9. **Slots.** On Patches press Slot B: it lights, Slot A goes out, the screen
   shows "B" on every bank, each bank's names start with "B " (buttons too:
   "B Osc Sync"), and the device panel and title switch to slot B. Turn
   Cutoff: the plugin's slot B changes. Load a patch: it goes into B. Press
   Play: B sounds together with A (A must be on channel 1, the plugin's
   default); off: only A. Morph on in slot B edits "B M …". Save, reopen: the
   same slot is picked.

Banks are stored in the device file (like Live's own devices), so Live loads
them with the device. About 1 s after load the console shows `Live has 10
banks, the device defines 10` and `bank N <name> ok` for each, or `WRONG: …;
fixing` if a Set brought back an old list.

Send back the console lines and anything wrong, especially menu names.
