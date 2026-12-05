# Sursa site-ului bokar.ro

Aceasta este copia completă a site-ului **bokar.ro** (identică cu versiunea live la 3 noiembrie 2026).

- Site-ul e găzduit pe Netlify, în proiectul **bokar-romania** (domeniul bokar.ro).
- Până acum era publicat prin „tragere de folder” (Netlify Drop), din folderul `Downloads\bokar-ro` de pe calculator.
- De acum, sursa oficială e acest folder `_bokar-ro` din GitHub. Orice modificare se face aici, apoi se publică.
- Folderul începe cu „_”, ca GitHub Pages (configurator.flamart.ro) să nu-l publice și pe el.

Structură: paginile sunt HTML statice (`index.html` în fiecare folder), datele produselor în `assets/data.js`,
logica (meniu, cerere de ofertă → CRM, cookie-uri, Google Analytics/Ads) în `assets/site.js`, stilul în `assets/style.css`.

## Noutăți (bokar.ro/noutati/)

Articolele vin din două locuri și se amestecă după dată:
1. **Din portal** (tab „Noutăți site”): colecția Firestore `noutati` (doar `publicat: true`), pozele în `noutatiImg`. Reguli: `reguli-firestore-noutati.txt`.
2. **Direct din site**: `noutati/articole.json`, o listă de obiecte
   `{ "slug", "titlu", "categorie" (produse|tehnic|eveniment|proiect|media|academie|noutate), "data": "AAAA-LL-ZZ", "rezumat"?, "text", "coperta": "/noutati/img/...", "og"?: "/noutati/img/...-og.jpg" (1200×630, previzualizarea la distribuire), "poze": [...] }`.
   Pozele stau în `noutati/img/`. Textul: paragrafe separate de un rând gol, `## subtitlu`, `- listă`, `**îngroșat**`.

Adresa unui articol: `/noutati/<slug>/`.

**Categorii:** definite o singură dată în `assets/noutati.js` (`NV_CATS`: nume, adresă, descriere) și în portal (`NV_CAT`).
Fiecare categorie are pagina ei, de ex. `/noutati/produse-noi/`, dar apare (în filtre, sitemap și ca pagină) doar după ce are cel puțin un articol publicat.
Adresele categoriilor sunt rezervate: niciun articol nu poate avea același slug.

**SEO și distribuire:** la fiecare publicare Netlify rulează `scripts/build-noutati.mjs` (vezi `netlify.toml`). Scriptul generează
`noutati/<slug>/index.html` static pentru fiecare articol (titlu, descriere, canonical, Open Graph, schema BlogPosting + Breadcrumb,
butoane Facebook / WhatsApp / LinkedIn / copiază linkul), pre-randează lista `/noutati/`, salvează pozele din portal în `noutati/img/p-<id>.jpg`
și pune articolele în `sitemap.xml` (între `<!-- noutati:start/end -->`). Folderele generate nu se urcă în git (`.gitignore`).
Portalul pornește republicarea singur prin build hook (`NV_BUILD_HOOK` în `bokar-portal.html`). Până la generare, `_redirects` trimite
adresa către `noutati/articol.html`, care afișează articolul dinamic.
