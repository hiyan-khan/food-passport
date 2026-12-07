const root = "https://cvamoknezejnuqloxpat.supabase.co/rest/v1/";

export async function resolveCatalogSource(city, snapshot, validate, publishableKey, fetchImpl = fetch, cache = null) {
  if (!publishableKey) return { catalog: snapshot, catalogSource: "static" };

  const signal = AbortSignal.timeout(4000);
  async function read(table, params) {
    const url = new URL(table, root);
    url.search = new URLSearchParams(params).toString();
    const response = await fetchImpl(url, { headers: { apikey: publishableKey }, signal, cache: "no-store" });
    if (!response.ok) throw new Error("Catalog request failed");
    const rows = await response.json();
    if (!Array.isArray(rows) || rows.length !== 1) throw new Error("Unexpected catalog reply");
    return rows[0];
  }
  function acceptable(catalog, version) {
    return catalog?.cityId === city.id && catalog?.schemaVersion === snapshot.schemaVersion &&
      typeof version === "string" && catalog.dataVersion === version &&
      catalog.publishedRecordCount === catalog.restaurants?.length && validate(catalog);
  }

  try {
    const { version } = await read("fp_catalog_heads", { select: "version", city_id: "eq." + city.id });
    // Fetch by version so a concurrent publication cannot mix two catalog snapshots.
    const { package: catalog } = await read("fp_catalog_releases", {
      select: "package", city_id: "eq." + city.id, version: "eq." + version
    });
    if (!acceptable(catalog, version)) throw new Error("Invalid cloud catalog");
    try { cache?.write(catalog); } catch { /* Storage is optional on this device. */ }
    return { catalog, catalogSource: "supabase" };
  } catch {
    try {
      const catalog = cache?.read();
      if (acceptable(catalog, catalog?.dataVersion)) return { catalog, catalogSource: "cached-supabase" };
    } catch { /* Keep the bundled snapshot available. */ }
    return { catalog: snapshot, catalogSource: "static" };
  }
}
