# Idei: de la concurență și din testele VERTIJ

## Împrumutate / reinterpretate de la concurenți (făcute local, fără cloud)
| Sursă | Idee | În OGLINDA |
|---|---|---|
| Browsershots | capturi în multe browsere | browsere locale + PortableApps.com/LiberKey + agent LAN |
| Polypane / Responsively | aceeași pagină în mai multe viewport-uri | matrice de viewport-uri × teme × limbi |
| BackstopJS / Lost Pixel | slider de comparare, regresii | glisor + clipire + `--baseline` față de rularea anterioară |
| Percy / Chromatic | determinism (fără animații, date fixe), mascare | `Math.random` cu sămânță, animații la 0s, `--mask` |
| Applitools | comparare „la nivel de layout”, nu pixel cu pixel | diferență pe blocuri + consens geometric al elementelor |
| BrowserStack Local | testare pe dispozitive reale | agent LAN (proxy same-origin, PIN) |
| Playwright | emulare de media/rețea/CPU | moduri `print`, `forced-colors`, `slow`, `nojs`… |
| MDN-BCD / caniuse | baze de date de compatibilitate | **întrebăm motorul real** (`CSS.supports`) pe codul efectiv al site-ului |

## Idei proprii
- **Tipuri de pagină**: filtrare de boilerplate (frecvență în documente ≥ 80%) + clustering Jaccard; clusterele mici se testează integral, cele mari prin selecție farthest-point.
- **Consens în loc de referință**: medoidul vizual și mediana geometrică; descendenții care doar moștenesc o deplasare se pliază în părinte.
- **Audit de funcționalități din codul site-ului**: selectori, declarații, @-reguli, API-uri și sintaxă JS extrase din CSS/JS-ul propriu; typo-urile (`fantasy-fn`, `:fake`) apar la toate motoarele.
- **Variante de motor**: `nowebgl`, `nogpu`, `lowend`, `legacyua`, marcate „emulat”.
- **Dispozitive reale cu capturi native**: agentul primește și capturi făcute pe dispozitiv.
- Roadmap: comparare geometrică incluzând dispozitivele LAN; înregistrare de interacțiuni redată în toate browserele; rețea de voluntari între prieteni peste VPN propriu (nu pe GitHub).

## Din testele recente pe `vertij.html`
| Lecție din VERTIJ | Verificare în OGLINDA |
|---|---|
| Pagina părea blocată pe Edge: scriptul nu terminase pornirea (compilare shader) | condiția „ready” (`window.__oglindaReady`/`--ready`) + contor de cadre `requestAnimationFrame` → `fps` și „sarcină lungă” |
| Canvas WebGL gol când GPU-ul lipsește | `getContext` interceptat (null = „WebGL indisponibil”) + detectarea canvasului uniform în captură; variantele `nowebgl`/`nogpu` |
| Teste în Chrome cu randare software, 27 de limbi, erori de consolă | matrice `--langs`, colectare `console.error`/excepții/CSP, randare software automată pe Linux fără ecran |
| `localStorage` care poate arunca excepții | modul `nostorage` |
| Hash-uri CSP verificate script cu script | evenimentul `securitypolicyviolation` înregistrat per celulă |
| Capturi la rezoluții/DPR diferite | `390x844@3`, mod `zoom200` |

## Motoare și limite (actualizat)

- **Blink** (CDP), **Gecko** (WebDriver BiDi) și **WebKit** (WebDriver clasic: WebKitGTK pe Linux, Safari pe macOS) sunt cele trei motoare reale; Edge, Brave, Vivaldi, Opera folosesc Blink și nu adaugă un al patrulea motor.
- Consensul vizual/geometric cere ≥ 3 motoare; cu 2, o diferență apare o singură dată, ca avertisment.
- WebKit nu poate emula moduri, schemă întunecată, limbă sau mobil, iar fereastra nu poate fi mai îngustă de ~450px: celulele respective sunt sărite și jurnalul spune câte.
- Firefox headless fără GPU nu are WebGL; OGLINDA raportează asta în loc să o ascundă.
- `oglinda doctor` arată ce motoare sunt disponibile și ce trebuie instalat pentru restul.
