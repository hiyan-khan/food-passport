const slices = 12;
const clamp = (value, low = 0, high = 1) => Math.max(low, Math.min(high, value));
let slowRenderer = false;

export function paperSliceGeometry(index, sliceWidth, progress, offset, depth) {
  const fraction = (index + .5) / slices;
  const angle = Math.PI * clamp((progress - .32 * (1 - fraction)) / .68);
  return { angle, x: offset, z: depth, nextX: offset + Math.cos(angle) * sliceWidth, nextZ: depth + Math.sin(angle) * sliceWidth };
}

export function bindPaperTurn(page, { canTurn, nextContent, onTurn }) {
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const simpleTurn = () => reduceMotion.matches || slowRenderer || !CSS.supports("transform-style", "preserve-3d");
  let gesture, visual, animation = 0, settling = false, disposed = false;
  const listeners = new AbortController();
  const on = (type, handler) => page.addEventListener(type, handler, { signal: listeners.signal });

  function clearVisual() {
    visual?.layer.remove();
    page.classList.remove("paper-is-turning");
    visual = null;
  }

  function buildVisual(direction) {
    const width = page.getBoundingClientRect().width;
    const layer = document.createElement("div");
    layer.className = "passport-turn-visual";
    layer.setAttribute("aria-hidden", "true");
    const under = document.createElement("div");
    under.className = "passport-paper-under";
    under.innerHTML = nextContent(direction);
    layer.append(under);
    const sliceWidth = width / slices;
    const strips = Array.from({ length: slices }, (_, index) => {
      const strip = document.createElement("div");
      const actual = direction > 0 ? index : slices - 1 - index;
      strip.className = "passport-paper-strip";
      strip.style.left = `${actual * sliceWidth}px`;
      strip.style.width = `${sliceWidth + 1}px`;
      strip.style.transformOrigin = direction > 0 ? "left center" : "right center";
      const front = document.createElement("div");
      front.className = "passport-paper-front";
      const design = document.createElement("div");
      design.className = "passport-paper-design";
      design.style.width = `${width}px`;
      design.style.left = `${-actual * sliceWidth}px`;
      design.innerHTML = page.innerHTML;
      front.append(design);
      const back = document.createElement("div");
      back.className = "passport-paper-back";
      strip.append(front, back);
      layer.append(strip);
      return strip;
    });
    page.parentElement.append(layer);
    page.classList.add("paper-is-turning");
    return { layer, under, direction, sliceWidth, strips, progress: 0 };
  }

  function paint(direction, progress) {
    if (simpleTurn()) return;
    if (visual?.direction !== direction) { clearVisual(); visual = buildVisual(direction); }
    const { strips, sliceWidth, under } = visual;
    let x = 0, z = 0;
    for (const [index, strip] of strips.entries()) {
      const part = paperSliceGeometry(index, sliceWidth, progress, x, z);
      const delta = (part.x - index * sliceWidth) * direction;
      strip.style.transform = `translate3d(${delta}px,0,${part.z}px) rotateY(${-direction * part.angle}rad)`;
      strip.style.setProperty("--curl-shade", `${.48 * Math.sin(part.angle)}`);
      x = part.nextX;
      z = part.nextZ;
    }
    under.style.setProperty("--under-shade", `${.28 * Math.sin(Math.PI * progress)}`);
    visual.progress = progress;
  }

  function settle(direction, commit) {
    if (settling || disposed) return;
    if (!visual && !commit) return;
    settling = true;
    const finish = async () => {
      try { if (commit && !disposed && canTurn(direction)) await onTurn(direction); }
      finally { clearVisual(); settling = false; }
    };
    if (simpleTurn()) { finish(); return; }
    const from = visual?.progress || 0, to = commit ? 1 : 0, start = performance.now();
    const duration = 105 + 260 * Math.abs(to - from);
    let previousFrame = start, slowFrames = 0;
    const step = (now) => {
      slowFrames = now - previousFrame > 55 ? slowFrames + 1 : 0;
      previousFrame = now;
      if (slowFrames >= 2) { slowRenderer = true; animation = 0; finish(); return; }
      const fraction = clamp((now - start) / duration);
      paint(direction, from + (to - from) * (1 - (1 - fraction) ** 3));
      if (fraction < 1) animation = requestAnimationFrame(step);
      else { animation = 0; finish(); }
    };
    animation = requestAnimationFrame(step);
  }

  on("pointerdown", (event) => {
    if (disposed || settling || !event.isPrimary || event.button !== 0) return;
    gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, width: page.getBoundingClientRect().width };
    page.setPointerCapture(event.pointerId);
  });
  on("pointermove", (event) => {
    if (gesture?.id !== event.pointerId) return;
    const dx = event.clientX - gesture.x, dy = event.clientY - gesture.y;
    const direction = dx < 0 ? 1 : -1;
    if (Math.abs(dx) < 6 || Math.abs(dx) < Math.abs(dy) * 1.15 || !canTurn(direction)) { clearVisual(); return; }
    paint(direction, clamp(Math.abs(dx) / (gesture.width * .88), 0, .96));
  });
  on("pointerup", (event) => {
    if (gesture?.id !== event.pointerId) return;
    const dx = event.clientX - gesture.x, dy = event.clientY - gesture.y;
    const direction = dx < 0 ? 1 : -1;
    const commit = Math.abs(dx) >= Math.min(86, gesture.width * .21) && Math.abs(dx) > Math.abs(dy) * 1.35 && canTurn(direction);
    gesture = null;
    if (visual && visual.direction !== direction) clearVisual();
    settle(direction, commit);
  });
  function cancel(event) {
    if (gesture?.id !== event.pointerId) return;
    gesture = null;
    if (visual) settle(visual.direction, false);
  }
  on("pointercancel", cancel);
  on("lostpointercapture", cancel);

  return {
    turn(direction) { if (!gesture && canTurn(direction)) settle(direction, true); },
    destroy() {
      disposed = true;
      listeners.abort();
      cancelAnimationFrame(animation);
      clearVisual();
    }
  };
}
