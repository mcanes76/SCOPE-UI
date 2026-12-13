"""Build the offline world overlay from Natural Earth 1:10m shapefile ZIPs."""

import argparse
import json
from pathlib import Path

import shapefile
from shapely import LineString, box, get_parts, union_all


GEODATA = Path(__file__).resolve().parents[1] / "public" / "geodata"


def world_lines(archive, fields, include, florida_coverage):
    with shapefile.Reader(str(archive)) as reader:
        for entry in reader.iterShapeRecords(fields=fields):
            if not include(entry.record):
                continue
            vertices = entry.shape.points
            parts = [*entry.shape.parts, len(vertices)]
            for start, end in zip(parts, parts[1:]):
                if end - start < 2:
                    continue
                line = LineString(vertices[start:end]).simplify(0.006, preserve_topology=False)
                # The more detailed regional vectors replace the generalized ones here.
                if line.intersects(florida_coverage):
                    line = line.difference(florida_coverage)
                for part in get_parts(line):
                    if part.geom_type == "LineString" and not part.is_empty:
                        yield [[round(lon, 4), round(lat, 4)] for lon, lat in part.coords]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("roads", type=Path, help="ne_10m_roads.zip")
    parser.add_argument("rivers", type=Path, help="ne_10m_rivers_lake_centerlines.zip")
    args = parser.parse_args()

    detail = json.loads((GEODATA / "florida-detail.json").read_text(encoding="utf-8"))
    coverage = union_all([box(*tile["bounds"]) for tile in detail["tiles"]])
    roads = list(world_lines(
        args.roads, ["featurecla", "scalerank", "type"],
        lambda record: record.featurecla == "Road"
        and record.scalerank <= 6 and "Ferry" not in (record.type or "") and record.type != "Track",
        coverage,
    ))
    rivers = list(world_lines(
        args.rivers, ["featurecla"],
        lambda record: record.featurecla in {"River", "River (Intermittent)"},
        coverage,
    ))
    (GEODATA / "natural-earth-overlays.json").write_text(
        json.dumps({"roads": roads, "rivers": rivers}, separators=(",", ":")) + "\n", encoding="utf-8"
    )
    print(f"Saved {len(roads)} worldwide road paths and {len(rivers)} river paths.")


if __name__ == "__main__":
    main()
