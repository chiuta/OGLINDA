# Conformitate cu termenii GitHub (și cu bunul-simț)

Proiectul e proiectat ca să nu încalce Termenii GitHub (Acceptable Use, Actions, Pages) *prin construcție*. Aceasta nu e consultanță juridică; verifică termenii actuali înainte de publicare.

| Risc | Cum e evitat |
|---|---|
| GitHub Pages/Actions folosite ca serviciu, proxy sau mașină de crawl | **Nu există niciun serviciu găzduit.** Depozitul conține cod, documentație și o pagină de prezentare statică. Toată execuția se face pe dispozitivul utilizatorului. |
| Actions care accesează site-uri terțe | CI rulează **numai** pe site-ul-fixture din `test/fixture.mjs` (127.0.0.1). Nicio țintă externă în workflow-uri. |
| Conținut terț stocat în depozit | Capturile și rapoartele se scriu în `oglinda-out/` (în `.gitignore`), nu în depozit. |
| Abuz asupra site-urilor testate | robots.txt respectat; pauză între cereri; `User-Agent` care identifică instrumentul; pe gazde publice fără `--authorized`/`claim`: max 10 pagini, pauză ≥ 1 s. |
| Proxy deschis în LAN | Agentul LAN servește doar site-uri locale/private sau cu proprietate dovedită (`/.well-known/oglinda.txt`), cere PIN (cookie HttpOnly) și poate fi legat doar de `127.0.0.1` (`--bind`). |
| Raportul „sună acasă” | `report.html` are CSP `default-src 'none'`: nu poate face nicio cerere de rețea. |
| Binare terțe redistribuite | Nu se descarcă și nu se livrează browsere. Se folosesc cele deja instalate (sistem, PortableApps.com, LiberKey). Licențele lor rămân ale lor. |

Notă: proxy-ul LAN scoate antetele CSP/HSTS/X-Frame-Options din răspunsuri ca să poată instrumenta paginile; de aceea auditul CSP se face în rularea locală, nu în agent.
