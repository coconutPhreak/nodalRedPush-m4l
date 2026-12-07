# NodalRedPush

**Play and program Nodal Red 2X from Push 3, without touching the mouse.**

NodalRedPush is a Max for Live instrument for Ableton Live 13 and Push 3. It
runs [gearmulator](https://github.com/dsp56300/gearmulator)'s Nodal Red 2X, an
emulation of the Nord Lead 2X, and lays the whole synth out on Push: every
knob on an encoder, every switch on a button, the plugin's own knobs on the
screen, all four slots, and your patches.

## Features

- **The whole panel on Push.** 12 banks follow the synth's own sections:
  Oscillators, Filter (with its envelope), Amp Envelope, Mod Env, both LFOs and the arpeggiator,
  Voice, Keyboard, Pressure / Pedal, Triggers and Output. Switches such as Osc
  Sync, Ring Mod, Distortion and Unison sit on the buttons above the screen.
  Push's own bank row and jog wheel move between banks.
- **Section pads.** The top two rows of pads jump straight to a section, one
  pad each, with the current section lit, and the last four pick the slot. The
  other six rows keep playing notes.
- **The plugin's own knobs on Push.** Each bank shows the Nodal Red 2X
  panel across the screen: every encoder as the plugin's knob, turning with
  its value on its own printed scale, its value above and its name on a blue
  label. Choices like Filt Type show all their options with the selected one
  lit, and switches show an LED. Touch an encoder and it lights up in your
  track's colour. (Built from the plugin's *nr2xAnalogFace* skin; without the
  pictures, each bank draws what you're shaping instead: the oscillator
  waves, the filter curve, the envelopes and the LFO wave.)
- **Four slots.** Edit slots A to D, each with its own settings. Button 7 on
  any bank steps through the slots, and a letter on the screen shows which one
  you're editing. Turn on **Play** for B, C or D to layer it with A, or split
  the keyboard between them.
- **Morph.** One button turns every encoder into its knob's morph amount, the
  Nord Lead's way of moving many knobs at once from the mod wheel or a
  trigger.
- **Patches.** Browse your user patches on a red LED display, Nord style,
  with any encoder, and load one into any slot. **Init** gives you a clean starting sound. **Save** keeps
  what you've made as a new patch, and patches you save in the plugin show up
  on their own.
- **Everything is a Live parameter.** Automate any control, map it, and save
  it with your Set or as a device preset.

## Requirements

- Ableton Live 13 (beta), with Max for Live
- Push 3, connected to the computer
- The Nodal Red 2X plugin (VST3) from
  [gearmulator](https://github.com/dsp56300/gearmulator), with its ROM
- macOS

## Install

1. Download **NodalRedPush-<version>.zip** from the
   [latest release](https://github.com/coconutPhreak/nodalRedPush-m4l/releases/latest).
2. Unzip it and move the **Nodal Red Push Skin** folder into your User
   Library, for example `~/Music/Ableton/User Library/m4l devices`.
3. Create the folder your saved patches go to (Max can't create folders
   itself):

   ```bash
   mkdir -p "$HOME/Documents/The Usual Suspects/NodalRed2x/NodalRedPush Patches"
   ```
4. In Live, drag **NodalRedPush** from the *Nodal Red Push Skin* folder onto an
   empty MIDI track.
5. Open the plugin once (the device's **Open editor** button) and set its
   **Latency** to **2 blocks**. This makes the synth run about 10 % lighter on
   the CPU. You only need to do it once.

### Build from source

With Python 3, you can build the device yourself and install it in one step
(this also creates the patch folder):

```bash
python3 tools/build.py --install "$HOME/Music/Ableton/User Library/m4l devices"
```

`python3 tools/build.py --release <version>` makes the zip for a release,
without your patches or your home folder in it.

## Using it

Select the track, show NodalRedPush on Push and press the jog wheel to step
into it. The row under the screen lists the banks.

| Bank | Encoders | Buttons |
|---|---|---|
| Patches | Patch (scroll the list) | Load, Init, Save, Slot A–D |
| Oscillators | Osc1 Wave, Osc2 Wave, Osc2 Pitch, Osc2 Fine, FM Amount, Pulse Width, Osc Mix | Osc Sync, Ring Mod, Osc2 KbdTrk |
| Filter | Cutoff, Resonance, Filt Type, F Amount, filter env Attack, Decay, Sustain, Release | Velocity, Distortion, Key Track (each press steps Off → 1/3 → 2/3 → Full; the screen shows the new setting) |
| Amp Envelope | Attack, Decay, Sustain, Release | |
| Mod Env | Attack, Decay, Amount, Dest | |
| LFO 1 | Rate, Clock, Amount, Wave, Dest | LFO1 Sync |
| LFO 2 / Arp | Rate, Clock, Dest, Arp Range | LFO2 Sync |
| Voice | Voice Mode, Glide, Unison Detune | Auto Glide, Unison |
| Keyboard | Octave, Wheel Dest, Bend Range, Split Point | Play, Split |
| Pressure / Pedal | Pressure Amount and Dest, Pedal Amount and Dest | |
| Triggers | MIDI channel and note for the filter env, amp env and morph triggers | F Trig, A Trig, Morph Trig |
| Output | Gain, Master Tune | |

On every bank but Patches, button 7 is the **slot** button and button 8 is
**Morph** (on banks that have morph amounts).

### Section pads

While you're inside NodalRedPush on Push and the pads are in their normal
note layout, the **top two pad rows** become section buttons. Each section has
its own colour: bright on the section you're editing, dim on the others
(Patches is white). The last four pads of row 2 pick the slot you edit, in the
same way, all in green: the selected slot bright, the others dim. The six
rows below keep playing notes as usual.

The section pads follow the bank order, so row 1 matches the first page of
Push's bank row.

| Pad | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 |
|---|---|---|---|---|---|---|---|---|
| **Row 1** (top) | Patches | Oscillators | Filter | Amp Envelope | Mod Env | LFO 1 | LFO 2 / Arp | Voice |
| **Row 2** | Keyboard | Pressure / Pedal | Triggers | Output | Slot A | Slot B | Slot C | Slot D |

A pad puts its section's encoders, buttons and screen picture into the bank
Push is showing. A Max device can't move Push's own bank selection, so the bank
row keeps its highlight on the bank you came from (the highlight is Push's own
drawing, which a device can't change). Press that bank's pad, pick
any bank on the bank row or turn the jog wheel to go back to normal. Leaving
the device does the same. The bank row, jog wheel, encoders and display buttons
work exactly as before.

The pads go back to normal (playing notes) whenever you leave the device, show
another device, switch NodalRedPush off, or switch Push's pads to Session or a
sequencer layout. If you're holding a top-row pad when you go in, the device
waits for you to let go, so the note doesn't hang.

**Patches.** Turn any encoder to pick a patch, then press **Load** (upper
button 4) to load it into the current slot. **Init** (button 3) loads a plain
starting patch. **Save** (button 2) stores
the current slot as a new patch named *Push 001*, *Push 002* and so on, in
`~/Documents/The Usual Suspects/NodalRed2x/NodalRedPush Patches`. Rename them
in Finder if you like. To see them in the plugin too, add that folder to the
plugin's patch manager.

**Slots.** Press **Slot A–D** on the Patches bank, or button 7 on any other
bank, to choose the slot every bank edits. Turn on **Play** (Keyboard bank)
for slot B, C or D and it plays together with A. Turn on **Split** and set
**Split Point** to divide the keyboard instead.

**Morph.** Press **Morph** and the encoders set how far each knob moves when
the morph source is fully on. Set Wheel Dest to Morph to sweep them with the
mod wheel. Press it again to go back to the knobs.

## Good to know

- With Latency at 2 blocks the synth sounds about 3 ms late, and Live can't
  correct that for a plugin inside a Max device. If you need sample-accurate
  timing, set the track's **Track Delay** to the value the Max console prints
  (`plugin delay: 128 samples …`, so −128 samples).
- Only user patches are listed. The plugin's factory patches aren't.
- NodalRedPush is made for Live 13 and Push 3 connected to a computer. It
  hasn't been tried on Live 12 or on Push 3 in standalone mode.

## Credits

Nodal Red 2X is part of [gearmulator](https://github.com/dsp56300/gearmulator)
by dsp56300 and contributors. This project includes its parameter
description file (`maps/source_parameterDescriptions_n2x.json`, GPL-3.0).
NodalRedPush is not affiliated with gearmulator, Ableton or Clavia. Nord Lead
is a trademark of Clavia DMI AB; Ableton, Live and Push are trademarks of
Ableton AG.

How it's built, and the notes behind it, are in
[docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).

## Licence

MIT, see [LICENSE](LICENSE). The included gearmulator file
(`maps/source_parameterDescriptions_n2x.json`) stays under GPL-3.0.
