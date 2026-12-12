# Changelog

## 0.1.0 (2026-12-12)

First release.

- Crawler (robots.txt, sitemap, link BFS) with page-type clustering; matrix of pages × browsers × viewports × schemes × languages × modes.
- Engines: Blink (CDP), Gecko (WebDriver BiDi, verified on Firefox 162), WebKit (classic WebDriver: WebKitGTK verified on 2.52, Safari experimental).
- PortableApps.com / LiberKey / portable-folder browser discovery.
- Visual and geometry consensus across browsers (no reference browser), feature audit in the real engine, regression against a baseline.
- Single-file offline report (CSP `default-src 'none'`), JUnit output, LAN agent for real devices, ownership claim for public sites.
- UI, CLI messages and `--help` in 27 languages (machine-translated, unreviewed); `doctor` command.
- Known limits: Safari not yet run on a real Safari; WebKit cannot emulate modes/dark scheme/languages/mobile and needs a window ≥ ~450px; headless Firefox has no WebGL without a GPU.
