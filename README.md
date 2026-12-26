# EmoRiot

An emo / punk rock theme for [Spicetify](https://spicetify.app) with a fully animated background.

![EmoRiot preview](preview.png)

## Features

- **Animated background**: a drifting black-and-white checkerboard, red smoke, rising embers, falling ash, film grain and scanlines.
- **A live band**: two original characters on top of the player bar. The mohawk guitarist walks across the stage, plays a solo, then walks back to jam with the drummer. The long-haired drummer plays a real pattern with hi-hat, snare, kick, crashes and fills. When playback is paused, the guitarist leans by the drum kit and the drummer twirls a stick. Clicks go straight through them.
- **Heartbeat glow**: pulses from the bottom of the screen while a track plays.
- **Glitches**: short screen-tear bursts every few seconds.
- **Punk UI**: Impact headlines with a red drop shadow, cards that tilt like taped-up gig flyers, a thrashing play button, a checkerboard strip on the player bar and a hazard-striped progress bar.

## Color schemes

| Scheme   | Look                               |
| -------- | ---------------------------------- |
| `Riot`   | Black and blood red (default)      |
| `Bruise` | Black, pop-punk pink and bruise purple |

## Controls

- **Ctrl + Alt + P** (Ctrl + Option + P on macOS) hides or shows the band. Your choice is remembered.
- If your system has *Reduce motion* turned on, the background is drawn once as a still image.

## Install

### Marketplace

Open the Spicetify Marketplace, go to **Themes**, search for **EmoRiot** and click **Install**.

### Manual

1. Download or clone this repository into your Spicetify `Themes` folder, in a folder named `EmoRiot`:
   - macOS / Linux: `~/.config/spicetify/Themes/EmoRiot`
   - Windows: `%appdata%\spicetify\Themes\EmoRiot`
2. Run:

   ```sh
   spicetify config current_theme EmoRiot color_scheme Riot inject_css 1 replace_colors 1 inject_theme_js 1
   spicetify apply
   ```

To switch schemes, run `spicetify config color_scheme Bruise` and then `spicetify apply`.

## Uninstall

```sh
spicetify config current_theme SpicetifyDefault color_scheme ""
spicetify apply
```

## Performance

The animation is capped at about 30 fps and pauses while Spotify is minimized or hidden.

## License

[MIT](LICENSE)
