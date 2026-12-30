# The Comedy Button — Live Radio & Podcast Archive

A native-grade **24/7 synchronized live radio station** and **complete episode archive** for **The Comedy Button** (560+ episodes) and **The X Button**, built as an installable Progressive Web App (PWA) and Capacitor-ready mobile app with a pure **AMOLED `#000000`** interface.

---

## Features

### Dual-Channel Switcher
- **The Comedy Button** (`#FACC15` yellow) & **The X Button** (`#EC4899` pink) in one unified interface.
- Spring-animated segmented channel switcher with directional transitions and independent per-show playback state and preferences.

### 24/7 Epoch-Synchronized Live Radio
- **Global Time-Synced Broadcast**: Every listener worldwide hears the exact same second of the same episode concurrently via deterministic client-side epoch scheduling (`timelineScheduler.ts`)—no streaming server required.
- **On-Air Stage & Broadcast Schedule**: Clean live hero card with animated 3-bar equalizer, tabular countdown timers, one-tap live resync, and `Live Radio`, `Up Next`, and `Recent` schedule views.
- **Opening Broadcast Intro**: Optional animated opening sequence (`ThemeIntroModal`) featuring a real-time Web Audio API frequency spectrum canvas, interactive chapter rail (`Intro`, `Cast`, `Archive`, `Drop`, `Roster`), host roll call, custom theme audio upload, and a 3-second equal-power crossfade directly into the live stream.

### Complete Episode Archive
- **Instant Search & Filtering**: Filter across 560+ episodes by title, episode number, show notes, host era (*Anthony Gallegos Era*, *Kristin Van De Yar Era*, *Grand Finale Era*), topic tags, unplayed/favorites/downloaded status, and sort order.
- **Scannable Flat List**: Compact hairline-divided rows with one-tap Play/Pause and a contextual `...` menu for Up Next queueing, favorites, offline download, played toggle, and full show notes with guest detection.
- **True Random Shuffle**: Cryptographically uniform random episode picker powered by `crypto.getRandomValues`.

### Audio Studio & Playback Controls
- **Web Audio DSP Chain**: Toggleable **Volume Leveling**, **Voice Boost EQ** (80 Hz high-pass, 2.4 kHz presence boost, gentle dynamics compression), and **Trim Silence**.
- **Per-Show Speed & Sleep Timer**: Variable playback speeds remembered per show plus 15–60 minute sleep timer presets with smooth exponential fade-out.
- **Docked Mini-Player & Full-Screen Sheet**: Edge-to-edge docked mini-player sitting cleanly above the bottom tab bar, expanding into a spring-driven, drag-to-dismiss full-screen player with interactive waveform scrubber and Up Next queue management.
- **System Media Session**: Hardware media keys, Bluetooth controls, and lock-screen artwork/metadata via the Media Session API.

### Audio Output & Ambient TV Mode
- **Audio Output Bottom Sheet**: Unified routing for **Google Cast** (Chromecast, Nest speakers, smart TVs), **Apple AirPlay**, and **Bluetooth** devices.
- **Ambient TV Receiver**: Dedicated fullscreen display (`CastReceiverScreen` & `/receiver.html`) with album art backdrop, readable show notes, and remote playback controls.

### Pure AMOLED Design & Motion System
- **True `#000000` AMOLED Surfaces**: Built for OLED displays using `#000000` backgrounds, crisp `1px` `#1F1F22` hairline borders, subtle `#0A0A0A`/`#111113` press highlights, and unified `#FACC15` / `#EC4899` accents.
- **Native Bottom Sheets**: All secondary flows (Audio Studio, Audio Output, Up Next Queue, Offline Storage, Listening Stats, Episode Show Notes, Install Guide) share a consistent edge-to-edge bottom sheet architecture.
- **60fps GPU Motion**: Shared-element spring transitions (`motion/react` `layoutId`), tactile press scaling, and GPU-only `transform`/`opacity` animations with full `prefers-reduced-motion` support.

### Installable PWA, Offline Caching & Mobile Builds
- **Smart Conditional Install**: Header `Install` button triggers the native browser install prompt (or opens step-by-step iOS Safari / desktop install instructions) and automatically hides once installed or running in standalone/native mode.
- **IndexedDB Offline Downloads**: Download full episodes locally for airplane/offline listening and manage device quota through the **Offline Downloads** sheet (`navigator.storage.estimate()`).
- **Private Listening Stats**: Client-side listening time, completed episodes, streaks, and era breakdowns stored strictly in `localStorage` with zero external tracking.
- **iOS & Android Packaging**: Pre-configured with Capacitor (`capacitor.config.ts`). See [`MOBILE_BUILD.md`](./MOBILE_BUILD.md) for native build instructions.

---

## Tech Stack

| Layer | Technologies |
| :--- | :--- |
| **UI & State** | React 19, TypeScript, Tailwind CSS v4, Lucide React |
| **Motion** | Motion (`motion/react`) with spring physics & reduced-motion support |
| **Audio & Media** | Web Audio API (`AudioContext`, `AnalyserNode`, `BiquadFilterNode`, `DynamicsCompressorNode`), Media Session API, Google Cast Web Sender |
| **Offline & PWA** | `vite-plugin-pwa`, Workbox, IndexedDB, Sharp (icon generation) |
| **Build & Server** | Vite 6, Express, `fast-xml-parser`, `esbuild`, `tsx` |
| **Native Mobile** | Capacitor 9 (`@capacitor/core`, `@capacitor/cli`) |

---

## Getting Started

### Prerequisites
- **Node.js** v20+ or v22+
- **npm** v10+

### Local Development

```bash
# Install dependencies
npm install

# Start Express + Vite dev server on http://localhost:3000
npm run dev
```

### Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Starts the Express + Vite middleware dev server on port `3000`. |
| `npm run lint` | Runs TypeScript type-checking (`tsc --noEmit`). |
| `npm run prebuild` | Generates static RSS feed snapshots (`public/data/`) and PWA icons. |
| `npm run build` | Builds the client bundle (`dist/`) and bundles `server.ts` into `dist/server.cjs`. |
| `npm start` | Runs the production Node server. |
| `npm run build:mobile` | Generates static data/icons and builds static assets for Capacitor. |
| `npm run cap:sync` | Runs `build:mobile` and syncs the web bundle to native Capacitor projects. |

### Static Hosting
Because the live radio schedule and episode snapshots run client-side, the `dist/` directory can also be deployed directly to any static host or CDN (Netlify, Vercel, Cloudflare Pages, GitHub Pages) without running `server.ts`.

---

## Project Structure

```text
├── public/
│   ├── assets/                 # Show logos and cover artwork
│   ├── audio/                  # Intro theme audio assets
│   ├── data/                   # Pre-generated RSS JSON snapshots
│   └── receiver.html           # Custom Google Cast receiver page
├── scripts/
│   ├── generate-pwa-icons.ts   # Sharp-based PWA & Apple touch icon generator
│   └── generate-static-data.ts # RSS feed crawler & static JSON builder
├── src/
│   ├── components/
│   │   ├── RadioStreamStation.tsx   # 24/7 Live Radio hero, schedule tabs & header
│   │   ├── ShowSwitcherBar.tsx      # Dual-channel shared-element switcher
│   │   ├── EpisodeArchive.tsx       # Searchable, filterable 560+ episode archive
│   │   ├── EpisodeCard.tsx          # Flat hairline episode row + contextual menu
│   │   ├── FloatingMiniPlayer.tsx   # Docked mini-player above bottom tab bar
│   │   ├── FullMediaPlayerScreen.tsx# Drag-to-dismiss full-screen player sheet
│   │   ├── BottomNavDock.tsx        # Edge-to-edge AMOLED bottom navigation bar
│   │   ├── ThemeIntroModal.tsx      # Interactive Web Audio opening broadcast intro
│   │   ├── AudioStudioSheet.tsx     # DSP toggles, speed & sleep timer sheet
│   │   ├── CastModal.tsx            # Audio Output (Cast / AirPlay / Bluetooth) sheet
│   │   ├── CastReceiverScreen.tsx   # Ambient TV display mode
│   │   ├── UpNextQueueSheet.tsx     # Up Next queue management sheet
│   │   ├── StorageManagerModal.tsx  # IndexedDB offline downloads & quota sheet
│   │   ├── EpisodeModal.tsx         # Episode show notes & guest tags sheet
│   │   ├── ListeningStatsModal.tsx  # Client-side listening stats sheet
│   │   ├── PWAInstallButton.tsx     # Conditional header install trigger
│   │   ├── PWAInstallModal.tsx      # Platform-aware PWA install guide sheet
│   │   └── MotionPrimitives.tsx     # Shared springs, equalizer & icon crossfade
│   ├── context/
│   │   ├── AudioContext.tsx         # Playback engine, queue & per-show state
│   │   ├── CastContext.tsx          # Google Cast SDK & AirPlay state
│   │   └── ThemeContext.tsx         # AMOLED theme configuration
│   ├── hooks/
│   │   ├── useAudioEffects.ts       # Web Audio DSP chain hook
│   │   ├── useMediaSession.ts       # OS lock-screen & media key bindings
│   │   ├── useModalA11y.ts          # Focus trap & Escape dismissal
│   │   ├── usePWAInstall.ts         # Install prompt & standalone state detection
│   │   └── useSleepTimer.ts         # Sleep timer & fade-out controller
│   ├── services/api.ts              # Feed client with static JSON fallback
│   ├── utils/                       # Timeline scheduler, IndexedDB, eras, formatting
│   ├── App.tsx                      # Root layout, view router & sheet host
│   └── index.css                    # Tailwind v4 & AMOLED tokens
├── capacitor.config.ts              # Capacitor iOS/Android configuration
├── server.ts                        # Express API proxy & static server
└── vite.config.ts                   # Vite, PWA manifest & bundle config
```

---

## License & Credits

This fan-built radio station and open-source project is licensed under the MIT License.

*Podcast audio, artwork, and show content are copyright &copy; [The Comedy Button](https://www.thecomedybutton.com) and its hosts (Brian Altano, Scott Bromley, Anthony Gallegos, Ryan Scott, Max Scoville, and Kristin Van De Yar).*
