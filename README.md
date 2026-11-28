# Hill Rush

An HTML5 2D physics hill-climbing racing game built with Canvas, Web Audio API, and Vite — ready for GitHub Pages.

## Features
- **7 Distinct Stages:** Countryside, Seasons, Desert, Arctic, Moon (low gravity), Night (headlight beam), and Arena (stadium & lava pits) with suspension bridges, coin arcs, gems, and fuel cans.
- **6 Unlockable Vehicles:** Jeep, Motocross Bike, Monster Truck, Tractor, Race Car, and Moonlander (with dual-pedal thrusters).
- **Tune & Upgrade System:** Upgrade Engine, Suspension, Tires, and 4WD per vehicle with persistent `localStorage` saves.
- **Full Desktop & Mobile Support:** Multi-touch `BRAKE` and `GAS` pedals, keyboard controls (`ArrowLeft` / `ArrowRight` or `A` / `D`, `P` / `Esc` to pause), analog RPM & Boost gauges, and Polaroid crash summary cards.
- **Synthesized Web Audio:** Dynamic RPM-linked engine sound, coin/gem pickups, fuel refill, trick chimes, and low-fuel alerts.

## Local Development
```bash
npm install
npm run dev
```

## Deploying to GitHub Pages
1. Push this repository to GitHub with `main` as your default branch.
2. In your repository **Settings → Pages**, set **Source** to **GitHub Actions**.
3. Every push to `main` automatically builds and deploys `dist/` via `.github/workflows/deploy.yml`.
