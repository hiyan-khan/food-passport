# Data package

- `manifest.json` lists city IDs, translated city names, availability and catalog versions. Set an open city's `catalogUrl` to its source JSON. Unavailable cities have a null URL.
- `global/geography.json` holds the world taxonomy, country anchors and boundary references. `global/cuisines.json` contains cuisine nodes, translated culinary names and dish references shared by every city.
- `cities/<city-id>/restaurants.json` uses catalog schema 2.0.0. It stores flat `restaurants` records with stable IDs. Location fields describe the restaurant; country, regional and local cuisine IDs describe culinary origin. `app/catalog/validation.mjs` is the shared validator.
- The Tokyo catalog includes active, held and historical records for ID continuity. Operating status and release status are independent. Use `verified` for confirmed public rows and `memorial` for separately approved historical entries.
- Feed verified updates into the canonical city JSON after [review](../docs/v0.2-tokyo-data.md). Keep the original audit on the content branch. Set the matching city and catalog `dataVersion` to a new value to publish an update. Advance `manifestVersion` for shared taxonomy changes.
- Run `npm run data:validate` and `npm run data:build`. The build produces versioned city files, a manifest and the app. It exports selected public fields, projects the same release to the Pages project subpath, and leaves the previous completed release available through the Pages artifact and browser cache.
