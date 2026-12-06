# Data package

- `data/manifest.json` is the city availability and data-version index.
- `data/global/geography.json` and `data/global/cuisines.json` are the shared taxonomy source files. They are independent of any city catalog.
- `data/cities/<city-id>/restaurants.json` is the city catalog source. Add or update eligible records here; keep stable restaurant IDs and taxonomy IDs.
- The Tokyo file is the current V0.2 published catalog snapshot (91 historical/current records). The independent [staging audit](https://github.com/hiyan-khan/tokyo-food-globe/blob/data/tokyo-catalog-2026-12-06/data/staging/tokyo-catalog.json) is the content review source. Verify each row, preserve stable IDs and import eligible records only. Do not duplicate or edit the generated compatibility files.
- Run `npm run data:validate` and `npm run data:build` before publishing. Generated `restaurants.json`, `taxonomy.json`, and `data.js` are compatibility artifacts, not independent sources of truth.
- Use a new dataVersion and retain the prior versioned Pages files for rollback. The site fetches its same-origin manifest and catalog; no client token or paid service is needed.
