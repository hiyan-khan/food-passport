"""Generate public passport masks from the private approved ZIP (Pillow 13.0.0)."""

import argparse
import hashlib
import io
import json
import math
from pathlib import Path, PurePosixPath
from tempfile import TemporaryDirectory
from zipfile import ZipFile

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageOps, features


ROOT = Path(__file__).resolve().parents[1]
CONTINENTS = ("asia", "europe", "africa", "north-america", "south-america", "oceania", "antarctica")
STATION_SOURCE = "https://www.comnap.aq/s/COMNAP_Antarctic_Station_Catalogue.pdf"
STATIONS = {
    "Amundsen–Scott": [-90, 0],
    "McMurdo": [-77.84806, 166.66833],
    "Rothera": [-67.56667, -68.13306],
    "Syowa": [-69.00694, 39.58361],
    "Vostok": [-78.46667, 106.8],
    "Troll": [-72.01194, 2.53306],
    "Russkaya": [-74.75, -136.66667],
}
# Pixel centers on the submitted 1000 × 1400 illustration. These marks have no
# verified identities. Retouch their ink before adding the separate station map.
UNVERIFIED_MARKS = (
    (543,330),(480,347),(438,347),(471,362),(411,389),(727,406),(826,408),(71,408),
    (827,423),(62,423),(791,424),(811,432),(342,434),(355,441),(55,445),(133,466),
    (143,491),(859,495),(177,500),(360,503),(138,505),(191,507),(849,512),(171,517),
    (529,519),(191,529),(216,533),(207,541),(223,586),(853,604),(628,612),(162,618),
    (818,623),(864,623),(178,625),(270,625),(171,631),(147,633),(299,662),(153,680),
    (504,681),(124,697),(138,702),(928,714),(917,720),(931,734),(476,777),(893,808),
    (826,890),(676,921),(306,930),(788,987),(778,1002),(491,1045),(719,1046),
    (526,1049),(538,1071),(581,1078),
)


def sha256(data):
    return hashlib.sha256(data).hexdigest()


def projected_polar(longitude, latitude):
    """South-polar azimuthal equidistant projection, 0° longitude up."""
    radius = (90 + latitude) * 4.1
    angle = math.radians(longitude)
    return 500 + radius * math.sin(angle), 1243 - radius * math.cos(angle)


def add_station_map(alpha):
    # Keep the relief and the factual inset distinct. The inset uses the same
    # projection for the existing Natural Earth rings and the COMNAP coordinates.
    soften = Image.new("L", alpha.size)
    brush = ImageDraw.Draw(soften)
    for x, y in UNVERIFIED_MARKS:
        brush.ellipse((x - 7, y - 7, x + 7, y + 7), fill=255)
    alpha = Image.composite(alpha.filter(ImageFilter.MedianFilter(15)), alpha,
                            soften.filter(ImageFilter.GaussianBlur(1)))
    inset = Image.new("L", alpha.size)
    draw = ImageDraw.Draw(inset)
    boundaries = json.loads((ROOT / "assets/maps/ne-50m-admin0.geojson").read_text(encoding="utf8"))
    geometry = next(feature["geometry"] for feature in boundaries["features"]
                    if feature["properties"]["iso3"] == "ATA")
    polygons = geometry["coordinates"] if geometry["type"] == "MultiPolygon" else [geometry["coordinates"]]
    for exterior, *_ in polygons:
        points = [projected_polar(*coordinate) for coordinate in exterior
                  if coordinate[1] > -89.99]
        if len(points) >= 3:
            draw.polygon(points, fill=54, outline=132, width=2)
    for latitude, longitude in STATIONS.values():
        x, y = projected_polar(longitude, latitude)
        draw.ellipse((x - 6, y - 6, x + 6, y + 6), fill=0)
        draw.ellipse((x - 4, y - 4, x + 4, y + 4), fill=255)
    return ImageChops.lighter(alpha, inset)


def process_mask(source, asset_key):
    rgba = source.convert("RGBA")
    if asset_key == "emblem":
        # Warm highlights encode ink against a nearly black opaque backdrop.
        red = rgba.getchannel("R")
        alpha = red.point(lambda value: max(0, min(255, round((value - 20) * 255 / 202))))
        size, bounds, levels = (288, 288), (278, 278), 63
    else:
        # Convert colored ink on white to coverage. Multiply by real source
        # alpha so hidden RGB and antialiased boundaries do not add ink.
        strength = ImageOps.invert(ImageOps.grayscale(rgba))
        histogram = strength.histogram(mask=rgba.getchannel("A"))
        count = 0
        for reference in range(255, 48, -1):
            count += histogram[reference]
            if count >= source.width * source.height * .003:
                break
        curve = [round(255 * min(1, max(0, (value - 7) / (reference - 7))) ** .95)
                 for value in range(256)]
        alpha = ImageChops.multiply(strength.point(curve), rgba.getchannel("A"))
        if asset_key == "antarctica/page-01":
            alpha = add_station_map(alpha)
        size, bounds, levels = (480, 672), (422, 592), 23
    # Scale the entire canvas uniformly, preserving each page's independent
    # layout and blank areas for stamps. The unused margin is fully transparent.
    fitted = ImageOps.contain(alpha, bounds, Image.Resampling.LANCZOS)
    fitted = fitted.point(lambda value: round(round(value * levels / 255) * 255 / levels))
    mask = Image.new("RGBA", size)
    channel = Image.new("L", size)
    channel.paste(fitted, ((size[0] - fitted.width) // 2, (size[1] - fitted.height) // 2))
    mask.putalpha(channel)
    return mask


def metadata(image, data, path):
    alpha = image.convert("RGBA").getchannel("A")
    histogram = alpha.histogram()
    return {"path": path, "bytes": len(data), "width": image.width, "height": image.height,
            "format": image.format, "mode": image.mode, "hasAlphaChannel": "A" in image.getbands()
            or "transparency" in image.info, "alphaRange": list(alpha.getextrema()),
            "transparentPixels": histogram[0], "translucentPixels": sum(histogram[1:255]),
            "sha256": sha256(data)}


def generate(archive, output):
    expected = {(continent, name) for continent in CONTINENTS
                for name in ["emblem", *(f"page-{index:02}" for index in range(1, 9))]}
    entries = []
    with ZipFile(archive) as package:
        catalog = json.loads(package.read("manifest.json"))
        filenames = [item.filename for item in package.infolist() if not item.is_dir()]
        payloads = set(filenames) - {"manifest.json", "README.txt"}
        if (len(filenames) != len(set(filenames)) or len(payloads) != 63
                or catalog["asset_count"] != 63 or len(catalog["assets"]) != 63
                or payloads != {item["path"] for item in catalog["assets"]}):
            raise ValueError("ZIP and manifest must agree on exactly 63 unique images")
        for item in sorted(catalog["assets"], key=lambda item: item["path"]):
            path = PurePosixPath(item["path"])
            if len(path.parts) != 2 or path.suffix not in {".webp", ".png", ".jpeg"}:
                raise ValueError(f"Unexpected asset path: {path}")
            continent = path.parts[0]
            if not path.stem.startswith(continent + "-"):
                raise ValueError(f"Unexpected asset filename: {path.name}")
            name = path.stem[len(continent) + 1:]
            expected.remove((continent, name))
            data = package.read(item["path"])
            with Image.open(io.BytesIO(data)) as source:
                original = metadata(source, data, item["path"])
                for key in ("sha256", "width", "height", "mode", "format"):
                    if original[key] != item[key]:
                        raise ValueError(f"{path}: manifest {key} mismatch")
                alpha_key = name if name == "emblem" else f"{continent}/{name}"
                mask = process_mask(source, alpha_key)
            destination = f"{continent}/{name}.webp"
            encoded = io.BytesIO()
            mask.save(encoded, "WEBP", lossless=True, quality=85, method=6, exact=True)
            compressed = encoded.getvalue()
            with Image.open(io.BytesIO(compressed)) as image:
                public = metadata(image, compressed, destination)
            if not public["transparentPixels"] or not public["translucentPixels"] or public["bytes"] >= original["bytes"]:
                raise ValueError(f"{destination}: expected smaller image with real transparent margins")
            entries.append(({"original": original, "optimized": public}, compressed))
        if expected:
            raise ValueError(f"Missing assets: {sorted(expected)}")
    manifest = {
        "version": "v0.3-artwork-1", "assetCount": len(entries),
        "encoder": {"pillow": Image.__version__, "webp": features.version("webp")},
        "antarcticaStationInset": {
            "path": "antarctica/page-01.webp", "source": STATION_SOURCE,
            "boundary": "Natural Earth 1:50m admin-0 (assets/maps/ne-50m-admin0.geojson)",
            "projection": "South-polar azimuthal equidistant, 0° up",
            "latitudeLongitude": STATIONS,
        },
        "assets": [entry for entry, _ in entries],
    }
    output.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=output) as staging:
        for entry, content in entries:
            path = Path(staging, entry["optimized"]["path"])
            path.parent.mkdir(exist_ok=True)
            path.write_bytes(content)
        version = Path(staging, "artwork-manifest.json")
        version.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n",
                           encoding="utf8", newline="\n")
        for entry, _ in entries:
            relative = entry["optimized"]["path"]
            target = output / relative
            target.parent.mkdir(exist_ok=True)
            Path(staging, relative).replace(target)
        version.replace(output / version.name)
    print(f"Verified {len(entries)} originals. "
          f"{sum(entry['original']['bytes'] for entry, _ in entries):,} → "
          f"{sum(entry['optimized']['bytes'] for entry, _ in entries):,} bytes.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("--output", type=Path, default=ROOT / "assets/passports")
    options = parser.parse_args()
    generate(options.archive, options.output)
