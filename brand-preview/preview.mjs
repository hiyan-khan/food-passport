const stage = document.querySelector("#stage");
const play = document.querySelector("#play");
const surface = document.querySelector("#surface");
const status = document.querySelector("#status");
const darkScheme = matchMedia("(prefers-color-scheme: dark)");
const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
const wordmarkId = "layer-11-wordmark-culipassia";
const darkLogoUrl = "../assets/brand/v1.0/01_Standard_Logo/culipassia_horizontal_for_dark_bg_transparent.svg";

async function loadSvg(url) {
  const response = await fetch(new URL(url, import.meta.url));
  if (!response.ok) throw new Error(`SVG request failed: ${response.status}`);
  const svg = new DOMParser().parseFromString(await response.text(), "image/svg+xml").documentElement;
  if (svg.localName !== "svg") throw new Error("Invalid SVG");
  return svg;
}

async function mount() {
  const [master, darkLogo] = await Promise.all([
    loadSvg("./release/00_Master/culipassia_animation_master.svg"),
    loadSvg(darkLogoUrl)
  ]);
  const wordmarks = [master, darkLogo].map(svg => svg.querySelector(`#${wordmarkId}`).cloneNode(true));
  master.setAttribute("aria-hidden", "true");
  stage.replaceChildren(master);
  let animations = [];

  function reset() {
    animations.forEach(animation => animation.cancel());
    animations = [];
    delete stage.dataset.playing;
    play.disabled = typeof master.animate !== "function";
    status.textContent = reducedMotion.matches ? "已启用减少动态效果，显示静态 Logo。" : "";
  }

  function updateSurface() {
    reset();
    stage.dataset.surface = surface.value;
    const dark = surface.value === "dark" ||
      (surface.value !== "light" && darkScheme.matches);
    master.querySelector(`#${wordmarkId}`).replaceWith(wordmarks[Number(dark)].cloneNode(true));
  }

  function animateLayer(layer, delay, duration, from, origin = "0px 0px", easing = "cubic-bezier(.22,.61,.36,1)") {
    const node = master.querySelector(`[id^="layer-${layer}-"]`);
    return node.animate([
      { opacity: 0, ...from, transformOrigin: origin },
      { opacity: 1, transform: "none", transformOrigin: origin }
    ], { delay, duration, easing, fill: "both" });
  }

  play.addEventListener("click", async () => {
    reset();
    if (reducedMotion.matches) return;
    stage.dataset.playing = "true";
    play.disabled = true;
    // The master icon group already offsets the local SVG coordinates by (56, 27.5).
    const spine = "7px 50px";
    const plate = "90.5px 175px";
    const cover = "translateY(8px) scaleX(.25) skewY(-7deg)";
    const spoon = "translateY(16px) rotate(9deg)";
    const sequence = [
      animateLayer("07", 0, 1040, { opacity: 1, transform: "translateX(-350px) rotate(-360deg)" }, plate),
      animateLayer("01", 160, 610, { transform: "translateY(6px) rotate(-8deg) scale(.96)" }, spine),
      animateLayer("02", 240, 620, { transform: "translateX(-12px) rotate(-5deg) scaleX(.65)" }, spine),
      animateLayer("03", 270, 610, { transform: cover }, spine),
      animateLayer("04", 270, 610, { transform: cover }, spine),
      animateLayer("05", 910, 320, { transform: "translate(-4px,-4px) scale(.95)" }, plate),
      animateLayer("08", 1020, 420, { transform: "rotate(-12deg) scale(.96)" }, plate),
      animateLayer("09", 1190, 400, { transform: spoon }, "167.5px 175.5px"),
      animateLayer("06", 1320, 320, { transform: spoon }, "167.5px 175.5px"),
      animateLayer("10", 1420, 260, { transform: spoon }, "167.5px 175.5px"),
      animateLayer("11", 1520, 640, { transform: "translateX(-18px)" })
    ];
    animations = sequence;
    await Promise.allSettled(sequence.map(animation => animation.finished));
    if (animations === sequence) reset();
  });

  surface.addEventListener("change", updateSurface);
  darkScheme.addEventListener("change", updateSurface);
  reducedMotion.addEventListener("change", reset);
  updateSurface();
}

mount().catch(() => {
  status.textContent = "动画资源加载失败，当前显示静态 Logo。";
});
