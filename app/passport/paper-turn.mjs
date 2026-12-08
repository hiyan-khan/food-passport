const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const lerp = (a, b, t) => a + (b - a) * t;
const pointText = ({ x, y }) => `${x.toFixed(2)} ${y.toFixed(2)}`;

function clipHalfPlane(corners, distance, sign) {
  const result = [];
  for (const [i, from] of corners.entries()) {
    const to = corners[(i + 1) % corners.length];
    const a = distance(from), b = distance(to);
    const inside = a * sign >= 0;
    if (inside) result.push(from);
    if (inside !== (b * sign >= 0)) {
      const t = a / (a - b);
      result.push({ x: lerp(from.x, to.x, t), y: lerp(from.y, to.y, t) });
    }
  }
  return result;
}

export function paperCurlGeometry(width, height, grab, pull, direction) {
  const anchor = { x: direction > 0 ? width : 0, y: grab };
  const distanceX = Math.max(1, pull.x);
  const distanceY = clamp(pull.y, -distanceX * .78, distanceX * .78);
  const length = Math.hypot(distanceX, distanceY);
  const nx = direction * distanceX / length, ny = -distanceY / length;
  const crease = { x: anchor.x - nx * length / 2, y: anchor.y - ny * length / 2 };
  const distance = ({ x, y }) => (x - crease.x) * nx + (y - crease.y) * ny;
  const corners = [{ x: 0, y: 0 }, { x: width, y: 0 }, { x: width, y: height }, { x: 0, y: height }];
  const flat = clipHalfPlane(corners, distance, -1);
  const lifted = clipHalfPlane(corners, distance, 1);
  // The polygon of lifted paper is bent as a single surface around the crease.
  // Project its edges with cubic Béziers so the silhouette has no slice seams.
  const bow = Math.min(28, length * .14);
  const bend = (point) => {
    const depth = Math.max(0, distance(point));
    const curve = bow * Math.sin(Math.PI * clamp(depth / Math.max(1, length), 0, 1));
    return { x: point.x - nx * (2 * depth - curve), y: point.y - ny * (2 * depth - curve) };
  };
  const back = lifted.length ? `M ${pointText(bend(lifted[0]))} ${lifted.map((from, i) => {
    const to = lifted[(i + 1) % lifted.length];
    const p0 = bend(from), p1 = bend(to);
    const sample = (t) => bend({ x: lerp(from.x, to.x, t), y: lerp(from.y, to.y, t) });
    const s1 = sample(1 / 3), s2 = sample(2 / 3);
    const control = (key) => {
      const a = 27 * s1[key] - 8 * p0[key] - p1[key];
      const b = 27 * s2[key] - p0[key] - 8 * p1[key];
      return [(2 * a - b) / 18, (2 * b - a) / 18];
    };
    const [x1, x2] = control("x"), [y1, y2] = control("y");
    return `C ${pointText({ x: x1, y: y1 })} ${pointText({ x: x2, y: y2 })} ${pointText(p1)}`;
  }).join(" ")} Z` : "";
  const flatPath = flat.length ? `M ${flat.map(pointText).join(" L ")} Z` : "M 0 0 Z";
  return { flatPath, back, crease, nx, ny, bow, length };
}

export function bindPaperTurn(page, { canTurn, nextContent, onTurn }) {
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const simpleTurn = () => reduceMotion.matches || !CSS.supports("clip-path", 'path("M 0 0 Z")');
  const listeners = new AbortController();
  const on = (target, type, handler) => target.addEventListener(type, handler, { signal: listeners.signal });
  let gesture, visual, animation = 0, settling = false, disposed = false;

  function clearVisual() {
    visual?.layer.remove();
    page.style.removeProperty("clip-path");
    page.classList.remove("paper-is-turning");
    visual = null;
  }

  function buildVisual(direction, width, height) {
    const layer = document.createElement("div");
    layer.className = "passport-turn-visual";
    layer.setAttribute("aria-hidden", "true");
    layer.innerHTML = `<div class="passport-paper-under">${nextContent(direction)}</div>
      <svg class="passport-curl" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none">
        <defs><linearGradient id="passport-fold-light" gradientUnits="userSpaceOnUse">
          <stop offset="0" stop-color="#291d16" stop-opacity=".31"/>
          <stop offset=".21" stop-color="#ededf0" stop-opacity=".35"/>
          <stop offset=".53" stop-color="#fff" stop-opacity=".69"/>
          <stop offset="1" stop-color="#634325" stop-opacity=".15"/>
        </linearGradient></defs>
        <path class="passport-curl-back"/>
        <path class="passport-curl-light" fill="url(#passport-fold-light)"/>
      </svg>`;
    page.before(layer);
    page.classList.add("paper-is-turning");
    return { layer, direction, width, height, back: layer.querySelector(".passport-curl-back"),
      light: layer.querySelector(".passport-curl-light"), gradient: layer.querySelector("linearGradient") };
  }

  function paint(turn, pull) {
    if (simpleTurn()) { clearVisual(); return; }
    if (visual?.direction !== turn.direction) {
      clearVisual();
      visual = buildVisual(turn.direction, turn.width, turn.height);
    }
    const geometry = paperCurlGeometry(turn.width, turn.height, turn.grab, pull, turn.direction);
    page.style.clipPath = `path("${geometry.flatPath}")`;
    const { back, light, gradient } = visual;
    back.setAttribute("d", geometry.back);
    light.setAttribute("d", geometry.back);
    const { crease, nx, ny, length } = geometry;
    const taper = clamp((turn.width * 1.78 - pull.x) / (turn.width * .42), 0, 1);
    back.style.opacity = light.style.opacity = taper;
    gradient.setAttribute("x1", crease.x);
    gradient.setAttribute("y1", crease.y);
    gradient.setAttribute("x2", crease.x - nx * Math.max(16, length * .44));
    gradient.setAttribute("y2", crease.y - ny * Math.max(16, length * .44));
    turn.pull = pull;
  }

  function measure(y, direction) {
    const { top, width, height } = page.getBoundingClientRect();
    const offset = y == null ? height * .68 : clamp(y - top, 0, height);
    const corner = Math.min(86, height * .22);
    const grab = offset < corner ? 0 : offset > height - corner ? height : offset;
    return { width, height, grab, direction, pull: { x: 0, y: 0 } };
  }

  function settle(turn, commit) {
    if (settling || disposed || (!visual && !commit)) return;
    settling = true;
    const finish = async () => {
      try { if (commit && !disposed && canTurn(turn.direction)) await onTurn(turn.direction); }
      finally { clearVisual(); settling = false; }
    };
    if (simpleTurn()) { void finish(); return; }
    const from = turn.pull;
    const targetX = commit ? turn.width * 2.1 : 0;
    const duration = commit ? 245 : 185;
    const start = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - (1 - t) ** 3;
      paint(turn, { x: lerp(from.x, targetX, eased), y: lerp(from.y, 0, eased) });
      animation = t < 1 ? requestAnimationFrame(step) : 0;
      if (t === 1) void finish();
    };
    animation = requestAnimationFrame(step);
  }

  on(page, "pointerdown", (event) => {
    if (disposed || settling || !event.isPrimary || event.button !== 0 || event.target.closest("[data-reprint-id]")) return;
    gesture = { id: event.pointerId, x: event.clientX, y: event.clientY };
    page.setPointerCapture(event.pointerId);
  });
  on(page, "pointermove", (event) => {
    if (gesture?.id !== event.pointerId || settling) return;
    const dx = event.clientX - gesture.x, dy = event.clientY - gesture.y;
    const direction = dx < 0 ? 1 : -1;
    if (Math.abs(dx) < 6 || Math.abs(dx) < Math.abs(dy) * .58 || !canTurn(direction)) {
      clearVisual();
      gesture.turn = null;
      return;
    }
    if (gesture.turn?.direction !== direction) gesture.turn = measure(gesture.y, direction);
    paint(gesture.turn, { x: Math.abs(dx), y: dy });
  });
  on(page, "pointerup", (event) => {
    if (gesture?.id !== event.pointerId) return;
    const { x, y, turn } = gesture;
    gesture = null;
    const dx = event.clientX - x, dy = event.clientY - y;
    const direction = dx < 0 ? 1 : -1;
    const metrics = turn?.direction === direction ? turn : measure(y, direction);
    const commit = canTurn(direction) && Math.abs(dx) >= Math.min(84, metrics.width * .22) &&
      Math.abs(dx) >= Math.abs(dy) * .76;
    if (visual && visual.direction !== direction) clearVisual();
    settle(metrics, commit);
  });
  function cancel(event) {
    if (gesture?.id !== event.pointerId) return;
    const { turn } = gesture;
    gesture = null;
    if (turn) settle(turn, false);
  }
  on(page, "pointercancel", cancel);
  on(page, "lostpointercapture", cancel);
  function reset() {
    gesture = null;
    cancelAnimationFrame(animation);
    animation = 0;
    settling = false;
    clearVisual();
  }
  function resize() {
    if (gesture) { reset(); return; }
    if (!visual) return;
    const { width, height } = page.getBoundingClientRect();
    if (Math.abs(width - visual.width) > 1 || Math.abs(height - visual.height) > 1) reset();
  }
  on(window, "resize", resize);
  on(window, "orientationchange", resize);
  on(reduceMotion, "change", reset);

  return {
    turn(direction) { if (!gesture && canTurn(direction)) settle(measure(null, direction), true); },
    destroy() {
      disposed = true;
      listeners.abort();
      reset();
    }
  };
}
