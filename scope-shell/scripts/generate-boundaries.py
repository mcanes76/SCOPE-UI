"""Build SCOPE's local border geometry from Natural Earth's admin-0 and admin-1 GeoJSON lines."""

import argparse
import json
from pathlib import Path


def simplify(points, tolerance=0.012):
    """Keep line endpoints and vertices farther than tolerance degrees from the simplified line."""
    keep = {0, len(points) - 1}
    segments = [(0, len(points) - 1)]
    while segments:
        first, last = segments.pop()
        start_x, start_y = points[first]
        end_x, end_y = points[last]
        dx, dy = end_x - start_x, end_y - start_y
        length_squared = dx * dx + dy * dy
        furthest = None
        max_distance = tolerance * tolerance
        for index in range(first + 1, last):
            x, y = points[index]
            vx, vy = x - start_x, y - start_y
            offset = (dx * vx + dy * vy) / length_squared if length_squared else 0
            offset = max(0, min(1, offset))
            distance = (vx - offset * dx) ** 2 + (vy - offset * dy) ** 2
            if distance > max_distance:
                furthest, max_distance = index, distance
        if furthest is not None:
            keep.add(furthest)
            segments.extend([(first, furthest), (furthest, last)])
    return [[round(coordinate, 4) for coordinate in points[index]] for index in sorted(keep)]


def border_lines(path):
    with path.open(encoding='utf-8') as source:
        features = json.load(source)['features']
    for feature in features:
        geometry = feature['geometry']
        if geometry is None:
            continue
        coordinates = geometry['coordinates']
        if geometry['type'] == 'LineString':
            coordinates = [coordinates]
        elif geometry['type'] != 'MultiLineString':
            raise ValueError(f'Expected boundary lines, found {geometry["type"]}.')
        for line in coordinates:
            if len(line) >= 2:
                yield simplify(line)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('countries', type=Path)
    parser.add_argument('states', type=Path)
    args = parser.parse_args()
    output = Path(__file__).resolve().parents[1] / 'public' / 'geodata' / 'natural-earth-borders.json'
    output.parent.mkdir(parents=True, exist_ok=True)
    with output.open('w', encoding='utf-8') as destination:
        json.dump({'countries': list(border_lines(args.countries)), 'states': list(border_lines(args.states))},
                  destination, separators=(',', ':'))
        destination.write('\n')


if __name__ == '__main__':
    main()
