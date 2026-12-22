# DerechoVial

First version of the CDMX driver-rights web app. Spanish interface, works offline once installed.

Screens: stopped by police (`#detenido`), alcoholímetro (`#alcoholimetro`), towed car (`#grua`), ticket helper (`#multa`), rules search (`#reglas`).

All legal content is in `src/content.ts`, with article numbers from the Reglamento de Tránsito CDMX (reform published 10 Oct 2025). Fines use the 2026 UMA ($117.31/day). Update `UMA` every February.

```
npm install
npm run dev      # local development
npm run build    # production build in dist/
```
