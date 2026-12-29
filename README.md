# Hatch card for Home Assistant

A dashboard card for Hatch Rest and Rest+ (2nd gen) units running the open firmware from
[hatch-rest-esphome](https://github.com/redi2001/hatch-rest-esphome). It does what Hatch's phone app
did: light, sounds, volume, the touch ring, schedules, a sleep timer and the unit's settings, for every Hatch in
your Home Assistant.

One file. Titles, lengths and cover art for the sounds are included.

<img src="images/play.png" width="320" alt="The card's Play tab: volume, sound groups and a grid of sounds with their pictures">

## Needs

- Hatch firmware 2026.12.16 or newer, and the Hatch added to Home Assistant (ESPHome integration). A Hatch on
  older firmware is listed with a button to update it. Renaming the Hatch or its entity ids is fine: the card
  finds the firmware's actions (`esphome.hatch_<id>_...`) through the device. If it still cannot, it says so
  and the `action_prefix` option names them.
- Home Assistant 2024.10 or later.
- To bring over the favorites and schedules made in Hatch's own app (Settings, Sound, Hatch app
  favorites): firmware 2026.12.53 or newer.
- The Spoken messages switch and the Hatch's address in About: firmware 2026.12.63 or newer.
- With firmware 2026.12.63 or newer, use card 1.15.0 or newer: the Hatch's sound list has the card's names from
  that firmware on, and an older card asks for White Noise, Water and Brahms Lullaby by names the list no longer has.
- Card 1.23.3 keeps two independent switches for each button in Settings → Buttons → Program buttons.
  **Hatch action** runs the built-in action. **Send to Home Assistant** reports the press to automations.
  For the touch ring to control Home Assistant alone, switch off **Hatch action** and leave **Send to Home Assistant** on.
- The card shares the step editor and button settings with the Hatch's own page. With firmware
  2026.12.68.9 or newer, Settings → Recent shows the last 32 events since restart, and Settings → Clock
  includes the Hatch's timezone. Choosing Automatic returns to the timezone supplied by Home Assistant
  when available. Earlier firmware uses the Home Assistant logbook for Recent.
- With card 1.24.0 and firmware that reports `step_events`, Home Assistant receives
  `esphome.hatch_routine_step` when each step starts. The editor shows an optional **Home Assistant event name**.
  To match a step named `lights_out`, use `trigger: event`, `event_type: esphome.hatch_routine_step`
  and `event_data: {event: lights_out}`. The event also includes the device, routine, step number, total steps,
  whether a schedule started it, and the light, sound and timing settings. Older firmware hides this field.
  Update the card before editing named steps. The firmware rejects edits from older cards that would erase names.
- An administrator account to change the touch ring and schedules. Anyone can use light and sound.

## Preview a sound

With card 1.25.0 and firmware 2026.12.73 or newer, edit a schedule or touch ring item and choose
**Change** under **Sound**. Tap ▶ to hear up to five seconds on **This device**. Use your phone or
computer's volume controls. If the preview is unavailable, the Hatch stays quiet.

To listen on the speaker, select **Hatch**, set the preview volume, then tap ▶. Tap again to stop.
Tap the sound's name to select it. Previewing leaves the step's volume unchanged.
**Try this step on the Hatch** uses the step's light and sound settings.

## Install

[![Add the Hatch card to Home Assistant](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=redi2001&repository=hatch-rest-card&category=plugin)

Open **Marketplace** (called **HACS** on earlier versions of Home Assistant), search for **Hatch card**,
install it and reload your browser. The card is in the default catalog.

The installer downloads only the card file. When the sound catalog and cover art are missing locally,
the card loads them through jsDelivr from the same release you installed.

**By hand:** copy `hatch-app.js`, `catalog.json` and the `art` folder to `/config/www/hatch/`, then add
`/local/hatch/hatch-app.js` under Settings, Dashboards, Resources as a JavaScript module.

Then put the card alone in a view of type Panel:

```yaml
type: custom:hatch-app
```

With one Hatch it opens on that Hatch; with more, on a list.

## Options

| Option | Default | |
|---|---|---|
| `device` | the Hatch used last | entity prefix of the Hatch to open first, for example `hatch_a1b2c3` |
| `ha_header` | `false` | `true` keeps Home Assistant's toolbar above the card |
| `home_path` | none | a path the bar's button goes back to, for example `/lovelace/0` |
| `logo` | a moon icon | an image shown beside the title |
| `catalog_url` | `catalog.json` beside the card, then the installed release via jsDelivr | titles, lengths and groups for the sound files |
| `art_base` | `art/` beside the catalogue | cover pictures, `<sound file name>.jpg`; `""` for none |
| `stream_base` | Hatch's server | where the streamed tracks in the catalogue play from |
| `ha_base` | Home Assistant's internal URL | the plain `http://` address a Hatch fetches an added recording from |
| `sort_last` | none | Hatches whose name starts with this word are listed last |
| `action_prefix` | found through the device | the Hatch's ESPHome name, the start of its actions, for example `hatch_a1b2c3`. With more than one Hatch: `{ nursery_hatch: hatch_a1b2c3 }`, by entity prefix |
| `relay` | none | Hatches of other Home Assistants, reached through a `hatch_relay` integration on this one: `{name: Label}` |
| `place` | none | this Home Assistant's own place name, for `themes` |
| `themes` | none | Dark mode colors by place, e.g. `{name: {"--bg": "#0a1814"}}` |
| `light_themes` | none | Light mode colors by place, e.g. `{name: {"--bg": "#f1f4fa"}}` |
| `place_var` | none | a `window` variable in which the page around the card names the place to list (`null`: this one) |
| `place_event` | none | the `window` event that page sends when it changes |

## Where things are kept

The touch ring and the schedules are read from the Hatch and saved on it: there is no sync step, and they run with
Home Assistant off. Home Assistant keeps only what the Hatch cannot do itself: with Music Assistant, one automation
per Hatch that starts a step's playlist and one that pulses the light with the music, plus a few helper scripts.
Their ids start with the Hatch's entity prefix.

## With Music Assistant

If Music Assistant has a player for a Hatch, the card shows what it plays. For a light that moves with the music,
choose the effect "With the sound" on the Light tab. Nothing else needs it.

## Limits

English, 12-hour times, light or dark to match Home Assistant. If Home Assistant has no preference, the card follows your device. In a panel view it hides Home Assistant's toolbar unless `ha_header` is set.

## Source

`hatch-app.js` here is built: the card's source with its shared page parts inlined, nothing else changed. It is
the same file the author's own Home Assistant runs.

## Licence

The card's code is under the [MIT licence](LICENSE).
