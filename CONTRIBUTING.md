# Contributing

- Clean-room only: implement from public standards (CDP, WebDriver BiDi, CSS/HTML specs). Do not copy code or analyse the internals of other products.
- Zero runtime dependencies; Node ≥ 24.
- Run `node bin/oglinda.mjs selftest` before sending a change. Never point tests or workflows at third-party sites.
- UI strings live in `src/i18n.mjs` (add a language as one more object). Starter issues: Firefox/BiDi verification, WebKit/Safari driver, interaction replay, LAN geometry merge, more languages.
- Commits: `alexio@trom.tf` identity for the maintainer.
