# OGLINDA

**Presentation page:** https://chiuta.github.io/OGLINDA/ (27 languages) · **Interactive slides:** https://chiuta.github.io/OGLINDA/prezentare.html

**Languages:** [en](README.md) · [ro](README.ro.md) · [fr](docs/i18n/README.fr.md) · [it](docs/i18n/README.it.md) · [es](docs/i18n/README.es.md) · [pt](docs/i18n/README.pt.md) · [de](docs/i18n/README.de.md) · [hu](docs/i18n/README.hu.md) · [uk](docs/i18n/README.uk.md) · [rmy](docs/i18n/README.rmy.md) · [tr](docs/i18n/README.tr.md) · [crh](docs/i18n/README.crh.md) · [ru](docs/i18n/README.ru.md) · [sr](docs/i18n/README.sr.md) · [sk](docs/i18n/README.sk.md) · [bg](docs/i18n/README.bg.md) · [hr](docs/i18n/README.hr.md) · [el](docs/i18n/README.el.md) · [yi](docs/i18n/README.yi.md) · [cs](docs/i18n/README.cs.md) · [pl](docs/i18n/README.pl.md) · [hy](docs/i18n/README.hy.md) · [rue](docs/i18n/README.rue.md) · [sq](docs/i18n/README.sq.md) · [mk](docs/i18n/README.mk.md) · [eo](docs/i18n/README.eo.md) · [la](docs/i18n/README.la.md)

> UI: 27 languages (machine-translated, unreviewed; lowest confidence: rmy, crh, yi, rue, eo, la). CLI `--help` and long docs: en/ro only.

Cross-browser screenshot and compatibility tester in the spirit of Browsershots — **clean-room, local-first, Apache-2.0**.
Everything runs on *your* device with the browsers *you* have installed (system installs, **PortableApps.com**, **LiberKey**, any portable folder). GitHub hosts only the source code.

> Romanian documentation: [README.ro.md](README.ro.md) · working name, subject to change.

## What it does

1. **Finds browsers** locally: Chrome, Chromium, Edge, Brave, Vivaldi, Opera, Firefox, LibreWolf, Waterfox… including every portable copy under `PortableApps\` and `LiberKey\` on all drives (`oglinda discover`).
2. **Crawls the whole site** (robots.txt, sitemap, links, optional rendered crawl for SPAs) and **groups pages into page types** by structure (boilerplate-filtered DOM fingerprints), so “all kinds of pages” are covered with a few representatives instead of thousands of near-identical URLs.
3. **Runs a matrix** pages × browsers × viewports × colour schemes × languages × stress modes (`print`, `nojs`, `forced-colors`, `reduced-motion`, `zoom200`, `slow`, `nofonts`, `noimages`, `nostorage`) and saves full-page screenshots.
4. **Finds problems, not just pictures**: console/network errors, CSP violations, horizontal overflow, clipped text, tiny tap targets, broken images/fonts, WebGL unavailable, blank canvases, “page never finished starting” (`window.__oglindaReady` / `--ready`), main-thread stalls.
5. **Needs no reference browser**: block-wise visual diff and element-geometry diff against the *consensus* of all engines.
6. **Asks the engines themselves** what they support: every CSS selector/declaration/at-rule and JS API your site uses is probed with `CSS.supports()` in each real browser — typos and unsupported features show up even if no database knows them.
7. **Real devices via LAN agent**: `oglinda lan http://localhost:3000` serves an agent page; open it on any phone/tablet/TV/old browser on your network.
8. Writes a **single-file offline report** (`report.html`, side-by-side / swipe / blink / diff), `data.json` and `junit.xml`.

## Quick start (Node ≥ 24)

```
node bin/oglinda.mjs discover
node bin/oglinda.mjs run http://localhost:8080 --preset standard --browsers all
node bin/oglinda.mjs run https://my-site.example --authorized --browsers chrome,firefox,chrome:nowebgl --modes default,print,nojs
node bin/oglinda.mjs lan http://localhost:8080
node bin/oglinda.mjs selftest
```

Engine variants (`chrome:nowebgl`, `chrome:nogpu`, `chrome:lowend`, `chrome:legacyua`) are marked *emulated* in the report. **Firefox support (WebDriver BiDi) is experimental and not yet verified against a live Firefox.** Safari/WebKit has no local control channel on most platforms: use the LAN agent.

## Staying inside GitHub’s terms

See [docs/CONFORMITATE.md](docs/CONFORMITATE.md): no hosted service, no proxying, no crawling from Actions; CI only tests the bundled fixture.

## License

Apache-2.0. Contributions: see CONTRIBUTING.md.

## Engines at a glance

| Engine | Protocol | Status | Emulation available |
|---|---|---|---|
| Blink (Chrome, Edge, Brave, Vivaldi, Opera, …) | CDP | verified | viewport/DPR/mobile, scheme, language, print, forced-colors, reduced-motion, no-JS, slow network, WebGL off |
| Gecko (Firefox, LibreWolf, Waterfox, Floorp) | WebDriver BiDi | verified on Firefox 162 | viewport/DPR, scheme, language, forced-colors, reduced-motion, no-JS (no print) |
| WebKitGTK (Linux) | classic WebDriver | verified on 2.52 | window size only (≥ ~450px wide) |
| Safari (macOS) | classic WebDriver | experimental, untested on a real Safari | window size only |

## Checking your machine

`node bin/oglinda.mjs doctor` lists which engines (Blink, Gecko, WebKit) can be tested here and what to install to test more. Three engines give a meaningful visual/geometry consensus; with two, a difference is reported once as a warning.

## Firefox notes

The Gecko adapter speaks W3C WebDriver BiDi and is verified against Firefox 162 (`node test/firefox-live.mjs`, `node test/modes-live.mjs`; set `OGLINDA_FIREFOX=/path/to/firefox` for a portable copy).

- `forced-colors` is emulated through Firefox preferences; `reduced-motion`, colour scheme, language and `nojs` too.
- `print` mode is **skipped** for Firefox (BiDi cannot emulate print media); the run log says so.
- Headless Firefox without a GPU has no WebGL: OGLINDA reports `WebGL unavailable` rather than hiding it.
- With only two browsers the visual diff is symmetric; use three or more for a meaningful consensus.

## WebKit notes — Safari (macOS) and WebKitGTK (Linux), experimental

Safari is driven through the local `safaridriver` (classic W3C WebDriver); on Linux, WebKitGTK is driven through `WebKitWebDriver` + MiniBrowser (`apt install webkit2gtk-driver`; on a headless machine run OGLINDA under `xvfb-run`). WebKitGTK gives a third engine, which makes the visual consensus meaningful. Enable it once with `safaridriver --enable` and Safari → Develop → *Allow Remote Automation*.
The adapter is covered by a fake-server test (`node test/mock-webdriver.mjs`) but **has not been run on a real Safari**. WebKitGTK 2.52 (Ubuntu 24.04, under `xvfb-run`) is verified with `xvfb-run -a node test/webkit-live.mjs`.

Classic WebDriver has no emulation, so for WebKit the runner only schedules default-mode, light-scheme cells with a desktop viewport of at least 450px (a desktop window cannot be narrower) and no language override, and says how many cells it skipped. Errors thrown while the page is loading are not captured (the hook is installed right after load). Full-page screenshots are scroll-stitched; `position:fixed/sticky` elements are shown once, at the top. Two browsers produce a single, warn-level visual finding because there is no majority to decide which one is wrong.

## Calitate și securitate

Verificări rulate local (18 dec. 2026):

- `npm test` (verificarea traducerilor, simulări BiDi și WebDriver, autotest): toate verificările trec.
- Verificările `test:live` (browsere reale) nu au fost rulate în mediul de verificare.
- Raportarea vulnerabilităților: vezi [SECURITY.md](SECURITY.md) (alexio@trom.tf).

## Live test status (2026-12-18, Node 24.24.0, Linux)

- `npm test` (i18n, mock BiDi, mock WebDriver, selftest): all pass.
- `test:live` with real browsers: `modes-live.mjs` **passes** on Google Chrome 158 (`/usr/bin/google-chrome`: dark scheme, reduced-motion, forced-colors, print). `firefox-live.mjs` and `webkit-live.mjs` **skip** — the sandbox has no Firefox and no WebKitGTK driver (not installable there), so `npm run test:live` as a whole was not run end-to-end. Run it on a machine with Firefox and `webkit2gtk-driver` + `xvfb`.
