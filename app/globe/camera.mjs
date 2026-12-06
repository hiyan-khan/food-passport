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
  const polygons = feature.geometry.type === "Polygon" ? [feature.geometry.coordinates] : feature.geometry.coordinates;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const [lon, lat] of polygons.flatMap((polygon) => polygon[0])) {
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

export function countryCoverage(bounds, radius, width, height) {
  if (!bounds) return { size: 0, visible: false };
  const { minX, maxX, minY, maxY } = bounds;
  const horizontal = width / (2 * radius);
  const vertical = height / (2 * radius);
  const clippedX = Math.max(0, Math.min(maxX, horizontal) - Math.max(minX, -horizontal));
  const clippedY = Math.max(0, Math.min(maxY, vertical) - Math.max(minY, -vertical));
  return {
    size: Math.max(clippedX / (2 * horizontal), clippedY / (2 * vertical)),
    visible: clippedX >= (maxX - minX) * .35 && clippedY >= (maxY - minY) * .35
  };
}

export function semanticLevel(zoom, previous, focus, coverage) {
  const worldCutoff = previous === "world" ? 1.2 : 1.08;
  const countryCutoff = previous === "world" || previous === "region" ? 1.65 : 1.50;
  if (zoom < worldCutoff) return "world";
  if (!focus && zoom < countryCutoff) return "region";
  const localCutoff = previous === "local" ? .48 : .59;
  if (focus && coverage?.visible && coverage.size >= localCutoff) return "local";
  return "country";
}
