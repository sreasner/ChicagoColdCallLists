# Downers Grove Prospect Visits — Meeting Tracker

A self-contained, mobile-first web app for tracking prospect visits around
Downers Grove, IL. It lists companies (with key leadership contacts) near
Downers Grove, lets you mark each as visited, and keeps your progress on the
device — no backend, no login. Ideal to host on Netlify and open on your phone.

## Features

- **39 companies** within the Downers Grove area, sorted nearest-to-farthest
  (moving out toward the 60657 / Oak Park corridor).
- **Key contacts** — CEO, CFO, COO, CIO with LinkedIn links where publicly listed.
- **Mark visited** — tap the checkbox; a progress bar and visited-count update.
- **Search** — find a company, contact, or city instantly.
- **Filters** — All / To visit / Visited.
- **Directions** — one-tap Google Maps link for every location.
- **Persistence** — your checked-off progress is saved in `localStorage` and
  survives reloads on your device.
- **Self-contained** — all data and JS are inline; deployed as pure static files.

## Key contacts note

Contact names are the most recently published leadership holders gathered from
public sources (company sites, LinkedIn, SEC filings, press releases) and may
have changed. Names marked **"Not publicly listed"** mean the role is not
publicly disclosed — no fabricated names are included. Verify before outreach.

## Files

- `index.html` — the app (HTML + CSS + JS + embedded data).
- `netlify.toml` — Netlify config (serves `index.html`, sensible cache headers).

## Deploy to Netlify

1. Push this repository to **GitHub** (see below).
2. In Netlify: **Add new site → Import an existing project → GitHub**.
3. Select this repo. Leave **Build command** empty; set **Publish directory** to `.`.
4. Deploy — no environment variables or build steps needed.

## Create the GitHub repo (one-time)

```bash
# From this project folder:
git init
git add .
git commit -m "Add Downers Grove prospect visit tracker"
git branch -M main
# Then create an empty repo on github.com and:
git remote add origin https://github.com/YOUR_USERNAME/dg-prospect-visits.git
git push -u origin main
```

## Local preview

```bash
python3 -m http.server 8080   # then open http://localhost:8080
```

## Disclaimer

Locations and distances are approximate (derived from public addresses near
Downers Grove, IL). Confirm meeting availability before visiting.
