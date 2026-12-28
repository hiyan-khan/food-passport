export const MAX_ZOOM = 32;
export const radians = Math.PI / 180;

export function projectUnit(lat, lon, cameraLat, cameraLon) {
  const a = lat * radians;
  const h = (lon - cameraLon) * radians;
  const p = cameraLat * radians;
  return [
    Math.cos(a) * Math.sin(h),
    Math.sin(a) * Math.cos(p) - Math.cos(a) * Math.sin(p) * Math.cos(h),
    Math.sin(a) * Math.sin(p) + Math.cos(a) * Math.cos(p) * Math.cos(h)
  ];
}

export function projectedCountry(feature, cameraLat, cameraLon) {
  if (!feature) return null;
  const points = feature.points || (feature.geometry.type === "Polygon" ? [feature.geometry.coordinates] : feature.geometry.coordinates).flatMap(([outline]) => outline);
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const [lon, lat] of points) {
    const [x, y, z] = projectUnit(lat, lon, cameraLat, cameraLon);
    if (z <= 0) continue;
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x);
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  if (!Number.isFinite(minX)) return null;
  return { minX, maxX, minY, maxY };
}

export function projectedCountries(features, cameraLat, cameraLon) {
  let bounds = null;
  for (const feature of features || []) {
    const box = projectedCountry(feature, cameraLat, cameraLon);
    if (!box) continue;
    bounds = bounds ? {
      minX: Math.min(bounds.minX, box.minX),
      maxX: Math.max(bounds.maxX, box.maxX),
      minY: Math.min(bounds.minY, box.minY),
      maxY: Math.max(bounds.maxY, box.maxY)
    } : { ...box };
  }
  return bounds;
}

export function countryCoverage(bounds, radius, width, height) {
  if (!bounds) return { size: 0, visible: false };
  const { minX, maxX, minY, maxY } = bounds;
  const horizontal = width / (2 * radius);
  const vertical = height / (2 * radius);
  const clippedX = Math.max(0, Math.min(maxX, horizontal) - Math.max(minX, -horizontal));
  const clippedY = Math.max(0, Math.min(maxY, vertical) - Math.max(minY, -vertical));
  return {
    size: Math.max(clippedX / (2 * horizontal), clippedY / (2 * vertical)),
    visible: clippedX > 0 && clippedY > 0
  };
}

export const GLOBE_STOPS = Object.freeze({
  region: { enter: 1.5, exit: 1.35 },
  country: { enter: 2.8, exit: 2.52 },
  local: { enter: 5.5, exit: 4.95, coverage: .6, retainedCoverage: .54 }
});

export function countryFocusZoom(span, hasLocal) {
  const minimum = hasLocal ? GLOBE_STOPS.local.enter + .15 : 3.15;
  const maximum = hasLocal ? MAX_ZOOM : 4.1;
  return Math.min(maximum, Math.max(minimum, span > 0 ? .76 / span : minimum));
}

export function semanticLevel(zoom, previous, focus, coverage) {
  const { region, country, local } = GLOBE_STOPS;
  if (zoom < (previous === "world" ? region.enter : region.exit)) return "world";
  if (zoom < (["world", "region"].includes(previous) ? country.enter : country.exit)) return "region";
  const retainingLocal = previous === "local";
  if (focus && coverage?.visible &&
      zoom >= (retainingLocal ? local.exit : local.enter) &&
      coverage.size >= (retainingLocal ? local.retainedCoverage : local.coverage)) return "local";
  return "country";
}

export function unproject(x, y, cameraLat, cameraLon) {
  if (x * x + y * y > 1) return null;
  const z = Math.sqrt(1 - x * x - y * y);
  const tilt = cameraLat * radians;
  return {
    lat: Math.asin(Math.max(-1, Math.min(1, y * Math.cos(tilt) + z * Math.sin(tilt)))) / radians,
    lon: cameraLon + Math.atan2(x, z * Math.cos(tilt) - y * Math.sin(tilt)) / radians
  };
}
