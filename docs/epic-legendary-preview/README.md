# Epic and Legendary memorials · Alpha 0.1 candidate

Seven new copperplate stamp designs are stored in `assets/passports/commemorative/continents/` and `world/`. Each has a 1024 × 1024 transparent PNG master and a transparent WebP site resource. `assets/passports/commemorative/epic-legendary-manifest.json` records the seven stable award IDs, trilingual names, rarity, candidate unlock rules, sizes, and SHA-256 hashes.

The existing `continent-stamp:<id>` award namespace was retained because it is already registered and tested. The world award is `world:explorer`. All three memorial feature switches remain `false` in the shipped configuration. The collection and placement screenshots were captured from a local build with test-only switches enabled.

The collection UI and passport placement work locally. Local removal recalculates the memorial chain. Cloud sync accepts the new award type in the client schema, but the current account merge and database revocation guard preserve special awards after a qualifying visit is deleted. Production activation therefore requires an account-side revocation design and cross-device test. No account migration or production deployment is included in this branch.

At 96 px, the silhouettes and main English titles remain distinguishable; Chinese subtitles and the long North/South America and World titles require larger display to read comfortably. `size-check.png` shows 240/160/96 px review sizes.
