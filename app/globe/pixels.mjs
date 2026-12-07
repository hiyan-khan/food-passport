import { radians } from "./camera.mjs";

export async function loadOwnership(url) {
  const image = new Image();
  image.src = url;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const context = canvas.getContext("2d");
  context.drawImage(image, 0, 0);
  return context.getImageData(0, 0, canvas.width, canvas.height);
}

export function sampleOwnership(texture, lat, lon) {
  if (!texture) return 0;
  const x = Math.floor((((lon / 360 + .5) % 1 + 1) % 1) * texture.width);
  const y = Math.max(0, Math.min(texture.height - 1, Math.floor((.5 - lat / 180) * texture.height)));
  return texture.data[(y * texture.width + x) * 4];
}

const oceanColor = [6, 30, 56], highlightColor = [102, 163, 171], landColor = [82, 192, 235];

export function createPixelGlobe() {
  const canvas = document.createElement("canvas");
  const pixels = canvas.getContext("2d");
  let frame, owners;
  return function draw(context, texture, { width, height, centerX, centerY, radius, zoom, lat, lon, selected }) {
    // The scene stays on a visible pixel grid, even when the map zoom increases.
    const step = context.canvas.clientWidth < 450 ? (zoom < 1.7 ? 3 : 2) : (zoom < 1.7 ? 2.5 : 1.5);
    const w = Math.ceil(width / step);
    const h = Math.ceil(height / step);
    if (!frame || canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
      frame = pixels.createImageData(w, h);
      owners = new Uint16Array(w * h);
    }
    frame.data.fill(0);
    owners.fill(0);
    const tilt = lat * radians;
    const rotation = lon / 360;
    const cos = Math.cos(tilt);
    const sin = Math.sin(tilt);
    for (let y = 0; y < h; y++) {
      const north = (centerY - (y + .5) * height / h) / radius;
      for (let x = 0; x < w; x++) {
        const east = ((x + .5) * width / w - centerX) / radius;
        const squared = east * east + north * north;
        if (squared >= 1) continue;
        const depth = Math.sqrt(1 - squared);
        const latitude = Math.asin(Math.max(-1, Math.min(1, north * cos + depth * sin)));
        const longitude = Math.atan2(east, depth * cos - north * sin);
        const u = (longitude / (2 * Math.PI) + rotation + 1.5) % 1;
        const v = .5 - latitude / Math.PI;
        const tx = Math.floor((u + 1) % 1 * texture.width);
        const ty = Math.min(texture.height - 1, Math.floor(v * texture.height));
        const owner = texture.data[(ty * texture.width + tx) * 4];
        const index = y * w + x;
        const at = index * 4;
        owners[index] = owner;
        const light = .66 + .34 * depth;
        const color = owner === 0 ? oceanColor : selected.has(owner) ? highlightColor : landColor;
        frame.data[at] = color[0] * light;
        frame.data[at + 1] = color[1] * light;
        frame.data[at + 2] = color[2] * light;
        frame.data[at + 3] = 255;
      }
    }
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const index = y * w + x;
        const owner = owners[index];
        if (!owner) continue;
        const right = x + 1 < w ? owners[index + 1] : 0;
        const below = y + 1 < h ? owners[index + w] : 0;
        if (!(right && right !== owner) && !(below && below !== owner)) continue;
        const at = index * 4;
        frame.data[at] = 48;
        frame.data[at + 1] = 111;
        frame.data[at + 2] = 142;
      }
    }
    pixels.putImageData(frame, 0, 0);
    context.imageSmoothingEnabled = false;
    context.drawImage(canvas, 0, 0, width, height);
  };
}
