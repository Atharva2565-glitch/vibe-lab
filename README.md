# 🎧 VibeLab — Turn Your Mood Into Music

A generative music synthesizer that runs **100% in your browser**. Pick a mood, tune the tempo / brightness / space, press play — and hear chord pads plus a gentle melody **synthesized live with the WebAudio API**. No audio files exist anywhere: every note is an oscillator, shaped by a low-pass filter and echo in real time.

[![Live Demo](https://img.shields.io/badge/Live%20Demo-2ea44f?style=for-the-badge)](https://atharva2565-glitch.github.io/vibe-lab/)
[![GitHub Stars](https://img.shields.io/github/stars/Atharva2565-glitch/vibe-lab?style=for-the-badge)](https://github.com/Atharva2565-glitch/vibe-lab/stargazers)
![License](https://img.shields.io/github/license/Atharva2565-glitch/vibe-lab?style=for-the-badge)

![VibeLab playing the Happy preset: live spectrum bars, mood pills, tempo/brightness/space/volume sliders](docs/screenshot.png)

**Live demo:** https://atharva2565-glitch.github.io/vibe-lab/ — headphones recommended 🎧

## ✨ Features

- **5 mood presets** — 😌 Calm, 🎯 Focus, ☀️ Happy, 🌧️ Sad, ⚡ Energy — each with its own chord progression, pentatonic melody pool, tempo, brightness, echo and waveform
- **Generative engine** — chord pads advance bar by bar while a random-walk melody bounces around a pentatonic scale (sparser for Sad, denser for Energy)
- **Live controls** — Tempo (40–160 BPM), Brightness (low-pass filter, 300 Hz–8 kHz), Space (dotted-echo feedback + wet mix), Volume, and Waveform (sine / triangle / square / sawtooth) — all audible instantly while playing
- **Live spectrum visualizer** — canvas bars driven by a real `AnalyserNode`; gentle idle waves before you press play
- **🎲 Surprise me** — dice-roll a random mood
- **💾 Save your vibes** — name and keep your favourite tunings in `localStorage`, reload or delete them anytime
- **🔗 Shareable vibe links** — Copy vibe link encodes the *entire* state (mood, tempo, brightness, space, volume, waveform) into the URL hash; anyone opening it hears your exact vibe
- **Keyboard** — Space toggles play/pause
- **PWA offline** — after the first visit it installs like an app and keeps synthesizing with no connection

## 🎛️ How it works

```
oscillators ──► pad/melody buses ──► low-pass filter ──┬─► master gain ─► compressor ─► analyser ─► speakers
                                                       └─► dotted delay ─► feedback ─┐
display: analyser frequency data ─► canvas bars                                        └─► wet gain ─┘
```

- **Chords:** each preset loops a 4-chord progression; every oscillator gets an attack–hold–release envelope so pads breathe instead of click
- **Melody:** a random walk (steps of −2…+2 scale tones) with a per-bar probability per mood — Sad is sparse, Energy is busy
- **Brightness** is the filter cutoff — try the same vibe at 400 Hz vs 6000 Hz and hear it go from sleepy to glassy

## 🚀 Run locally

No build step, no dependencies (pure HTML/CSS/JavaScript + WebAudio):

```bash
git clone https://github.com/Atharva2565-glitch/vibe-lab.git
cd vibe-lab
python -m http.server 8000
# visit http://localhost:8000
```

(Note: the WebAudio API needs a secure context — `localhost` counts, and so does the live GitHub Pages deployment. The service worker also only registers over http(s).)

## 📁 Project structure

```
index.html   # layout: stage + visualizer, mood presets, controls, save/share, FAQ
styles.css   # dark neon theme, gradient title, preset pills, sliders, fav list
script.js    # WebAudio engine (chords, melody, filter, echo), visualizer,
             # presets, favorites (localStorage), share-link encoding
sw.js + manifest.webmanifest + icons/   # PWA offline support
sitemap.xml  # search engines
docs/        # screenshot.png, social-preview.png
```

## 🔒 Privacy

Everything is generated on your device. There are no servers, no audio uploads, no accounts and no tracking — saved vibes never leave your browser storage, and a shared link only carries numbers you chose to encode.

## Tech

HTML · CSS · Vanilla JavaScript · WebAudio API (oscillators, filters, delay, analyser) — no backend, no build step, no dependencies.

## ⭐ Star this repo

If a vibe you made here got you through a study session, a star helps other people find the lab — thank you!

## Author

**Atharva Suryawanshi** — BCA student & developer
Portfolio: https://atharva2565-glitch.github.io/code-with-atharva-portfolio/

## License

MIT — see [LICENSE](LICENSE).
