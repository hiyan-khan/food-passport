function intersects(a, b, gap) {
  return a.left - gap < b.right && a.right + gap > b.left &&
    a.top - gap < b.bottom && a.bottom + gap > b.top;
}

export function placeGlobeLabel(anchors, width, height, viewport, blocked, maxShift) {
  const halfWidth = width / 2;
  const halfHeight = height / 2;
  if (width > viewport.right - viewport.left || height > viewport.bottom - viewport.top) return null;
  const offsets = [[0, 0], [0, -25], [0, 25], [-26, 0], [26, 0], [-25, -22], [25, -22], [-25, 22], [25, 22]];
  for (const anchor of anchors) {
    for (const [dx, dy] of offsets) {
      const x = Math.min(viewport.right - halfWidth, Math.max(viewport.left + halfWidth, anchor.x + dx));
      const y = Math.min(viewport.bottom - halfHeight, Math.max(viewport.top + halfHeight, anchor.y + dy));
      if (Math.hypot(x - anchor.x, y - anchor.y) > maxShift) continue;
      const box = { left: x - halfWidth, right: x + halfWidth, top: y - halfHeight, bottom: y + halfHeight };
      if (!blocked.some((other) => intersects(box, other, 5))) return { x, y, box };
    }
  }
  return null;
}
