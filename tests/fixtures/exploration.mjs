// Synthetic test evidence. Never included in the public catalog.
export const evidence = { status: "verified_yes", checked_on: "2026-12-27", sources: [{ name: "Fixture menu", url: "https://example.test/menu", type: "menu" }] };
export const priceFixture = (min, max = min) => ({ price_evidence: { ...evidence, min, max, currency: "JPY", period: "lunch" } });
export const coordinateFixture = (lat = 35.68, lon = 139.76) => ({ lat, lon, address: "Fixture address", coordinate_provenance: {
  source: "overture-maps-places", provider: "meta", license: "CDLA-Permissive-2.0", license_url: "https://docs.overturemaps.org/attribution/",
  datum: "OGC:CRS84", match_level: "venue_address", coordinate_level: "venue_point", source_release: "2026-12-16.0", source_record_id: "00000000-0000-0000-0000-000000000001",
  source_url: "https://overturemaps-us-west-2.s3.us-west-2.amazonaws.com/release/2026-12-16.0/theme=places/type=place/fixture.parquet", acquired_on: "2026-12-27", catalog_address: "Fixture address", matched_address: "Fixture address"
} });
