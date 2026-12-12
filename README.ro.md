# OGLINDA

**Pagina de prezentare:** https://chiuta.github.io/OGLINDA/ (27 de limbi) · **Prezentare interactivă:** https://chiuta.github.io/OGLINDA/prezentare.html

**Limbi:** [en](README.md) · [ro](README.ro.md) · [fr](docs/i18n/README.fr.md) · [it](docs/i18n/README.it.md) · [es](docs/i18n/README.es.md) · [pt](docs/i18n/README.pt.md) · [de](docs/i18n/README.de.md) · [hu](docs/i18n/README.hu.md) · [uk](docs/i18n/README.uk.md) · [rmy](docs/i18n/README.rmy.md) · [tr](docs/i18n/README.tr.md) · [crh](docs/i18n/README.crh.md) · [ru](docs/i18n/README.ru.md) · [sr](docs/i18n/README.sr.md) · [sk](docs/i18n/README.sk.md) · [bg](docs/i18n/README.bg.md) · [hr](docs/i18n/README.hr.md) · [el](docs/i18n/README.el.md) · [yi](docs/i18n/README.yi.md) · [cs](docs/i18n/README.cs.md) · [pl](docs/i18n/README.pl.md) · [hy](docs/i18n/README.hy.md) · [rue](docs/i18n/README.rue.md) · [sq](docs/i18n/README.sq.md) · [mk](docs/i18n/README.mk.md) · [eo](docs/i18n/README.eo.md) · [la](docs/i18n/README.la.md)

> UI: 27 languages (machine-translated, unreviewed; lowest confidence: rmy, crh, yi, rue, eo, la). CLI `--help` and long docs: en/ro only.

Tester de afișare și compatibilitate cross-browser, în spiritul Browsershots — **clean-room, local-first, Apache-2.0** (nume provizoriu).
Totul rulează pe **dispozitivul tău**, cu browserele **tale**: instalate în sistem, din **PortableApps.com**, din **LiberKey** sau din orice folder portabil. GitHub găzduiește doar codul sursă.

## Ce face

1. **Găsește browserele** local (Chrome, Chromium, Edge, Brave, Vivaldi, Opera, Firefox, LibreWolf, Waterfox…), inclusiv copiile portabile din `PortableApps\` și `LiberKey\` de pe toate unitățile: `oglinda discover`. Alte foldere: `--portable-dir`, `--browser-path nume=cale`, variabila `OGLINDA_PORTABLE_ROOTS`.
2. **Parcurge tot site-ul** (robots.txt, sitemap, linkuri, opțional randare pentru SPA) și **grupează paginile pe tipuri** după structură (amprente DOM fără elementele comune: antet, meniu, subsol). Se testează câteva pagini reprezentative per tip; tipurile mici se testează integral.
3. **Rulează o matrice**: pagini × browsere × viewport-uri × teme × limbi × moduri de stres (`print`, `nojs`, `forced-colors`, `reduced-motion`, `zoom200`, `slow`, `nofonts`, `noimages`, `nostorage`).
4. **Găsește probleme, nu doar imagini**: erori în consolă/rețea, încălcări CSP, scroll orizontal, text tăiat, ținte tactile mici, imagini/fonturi lipsă, WebGL indisponibil, canvas gol, „pagina nu a terminat pornirea” (`window.__oglindaReady` sau `--ready`), fir principal blocat.
5. **Fără browser de referință**: diferențe vizuale (pe blocuri) și geometrice (poziții/dimensiuni de elemente) față de *consensul* tuturor motoarelor.
6. **Motoarele raportează singure ce nu suportă**: fiecare selector/declarație CSS și API JS folosit de site e verificat cu `CSS.supports()` în fiecare browser real.
7. **Dispozitive reale prin rețeaua locală**: `oglinda lan http://localhost:3000` → deschizi adresa afișată pe telefon/tabletă/TV; rapoartele intră automat în raport.
8. **Raport single-file offline** (`report.html`: alăturat, glisor, clipire, diferență), plus `data.json` și `junit.xml`.

## Pornire rapidă (Node ≥ 24)

```
node bin/oglinda.mjs discover
node bin/oglinda.mjs run http://localhost:8080 --preset standard --browsers all
node bin/oglinda.mjs run https://siteul-meu.ro --authorized --browsers chrome,firefox,chrome:nowebgl --modes default,print,nojs
node bin/oglinda.mjs lan http://localhost:8080
node bin/oglinda.mjs selftest
```

Variantele `chrome:nowebgl`, `:nogpu`, `:lowend`, `:legacyua` sunt marcate *emulat*. **Suportul Firefox (WebDriver BiDi) e experimental și neverificat încă pe un Firefox real.** Pentru Safari/WebKit folosește agentul LAN.

## Reguli de politețe și proprietate

Pe site-uri publice, fără `--authorized` sau `oglinda claim`, crawl-ul e limitat (max 10 pagini, pauză ≥ 1 s). robots.txt e respectat. Proxy-ul LAN servește doar site-uri locale/private sau revendicate. Detalii: [docs/CONFORMITATE.md](docs/CONFORMITATE.md). Idei și inspirație: [docs/IDEI.md](docs/IDEI.md).

## Motoare

Blink (CDP), Gecko (WebDriver BiDi, verificat pe Firefox 162) și WebKit (WebKitGTK verificat pe 2.52; Safari experimental, netestat pe un Safari real). Tabelul complet și limitele sunt în `README.md`; `node bin/oglinda.mjs doctor` arată ce motoare ai și ce să instalezi.
