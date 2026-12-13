"""Download offline Florida imagery and overlay data from public USGS and Census services."""

import json
from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen
from PIL import Image

PUBLIC = Path(__file__).resolve().parents[1] / "public"
REGIONS = {
    "tampa-bay": (-82.90, 27.55, -82.30, 28.15),
    "space-coast": (-80.90, 27.95, -80.30, 28.55),
}

IMAGERY = "https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/export"
TRANSPORTATION = "https://carto-wfs.nationalmap.gov/arcgis/rest/services/transportation/FeatureServer"
HYDROGRAPHY = "https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Hydro/MapServer/0/query"


def download(endpoint, params):
    request = Request(f"{endpoint}?{urlencode(params)}", headers={"User-Agent": "SCOPE-UI Florida map build"})
    for attempt in range(3):
        try:
            with urlopen(request, timeout=25) as response:
                return response.read(), response.headers.get_content_type()
        except OSError:
            if attempt == 2:
                raise


def encode_tile(data):
    output = BytesIO()
    with Image.open(BytesIO(data)) as image:
        image.save(output, format="WEBP", quality=88, method=6)
    return output.getvalue()


def download_tile(tile):
    bounds = ",".join(map(str, tile["bounds"]))
    data, content_type = download(IMAGERY, {
        "bbox": bounds, "bboxSR": 4326, "imageSR": 4326,
        "size": "1024,1024", "format": "png32", "transparent": "true", "f": "image",
    })
    if content_type != "image/png" or not data.startswith(b"\x89PNG\r\n\x1a\n"):
        raise ValueError(f"USGS did not return PNG imagery for {tile['file']}.")
    return tile["file"], encode_tile(data)


def download_lines(task):
    key, endpoint, bounds, where = task
    offset = 0
    lines = []
    while True:
        data, _ = download(endpoint, {
            "f": "json", "where": where, "geometry": ",".join(map(str, bounds)),
            "geometryType": "esriGeometryEnvelope", "inSR": 4326, "outSR": 4326,
            "returnGeometry": "true", "geometryPrecision": 5,
            "maxAllowableOffset": 0.0002, "resultOffset": offset, "resultRecordCount": 2000,
        })
        page = json.loads(data)
        if "error" in page:
            raise ValueError(f"{endpoint}: {page['error']}")
        features = page["features"]
        for feature in features:
            for line in (feature.get("geometry") or {}).get("paths", []):
                if len(line) > 1:
                    lines.append([point[:2] for point in line])
        if not page.get("exceededTransferLimit") or not features:
            break
        offset += len(features)
    if not lines:
        raise ValueError(f"No {key} data from {endpoint} for {bounds}.")
    return key, lines


def main():
    tiles = []
    line_tasks = []
    for region, bounds in REGIONS.items():
        west, south, east, north = bounds
        mid_x = round((west + east) / 2, 4)
        mid_y = round((south + north) / 2, 4)
        for row, (bottom, top) in enumerate(((south, mid_y), (mid_y, north))):
            for col, (left, right) in enumerate(((west, mid_x), (mid_x, east))):
                tiles.append({"file": f"{region}-{row}-{col}.webp", "bounds": [left, bottom, right, top]})
        line_tasks.extend(("roads", f"{TRANSPORTATION}/{layer}/query", bounds, "1=1") for layer in (3, 4, 5))
        line_tasks.append(("rivers", HYDROGRAPHY, bounds, "MTFCC = 'H3010' AND NAME IS NOT NULL AND NAME <> ''"))

    detail = {"tiles": tiles, "roads": [], "rivers": []}
    with ThreadPoolExecutor(max_workers=5) as pool:
        images = list(pool.map(download_tile, tiles))
        for key, lines in pool.map(download_lines, line_tasks):
            detail[key].extend(lines)

    image_dir = PUBLIC / "imagery" / "florida"
    image_dir.mkdir(parents=True, exist_ok=True)
    for name, data in images:
        (image_dir / name).write_bytes(data)
    (PUBLIC / "geodata" / "florida-detail.json").write_text(
        json.dumps(detail, separators=(",", ":")) + "\n", encoding="utf-8"
    )
    print(f"Saved {len(tiles)} imagery tiles, {len(detail['roads'])} road paths, and {len(detail['rivers'])} river paths.")


if __name__ == "__main__":
    main()
