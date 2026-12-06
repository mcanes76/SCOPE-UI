"""Build SCOPE's offline WorldWind tiles from NASA's May 2004 Blue Marble JPEG.

Usage: python scripts/generate-blue-marble-tiles.py path/to/world.topo.bathy.200405.3x21600x10800.jpg
Requires Pillow with WebP support. See the shell README for the source image.
"""

import argparse
from pathlib import Path

from PIL import Image


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    args = parser.parse_args()

    width, height = 21600, 10800
    Image.MAX_IMAGE_PIXELS = width * height
    output = Path(__file__).resolve().parents[1] / 'public' / 'imagery' / 'blue-marble'

    with Image.open(args.source) as globe:
        if globe.size != (width, height):
            parser.error('Expected the global 21600 × 10800 Blue Marble JPEG.')

        # Match the two 1024 px WorldWind levels and their 45° level-zero grid.
        # WorldWind counts rows north from the South Pole, while JPEGs start at the top.
        for level in range(2):
            columns = 8 << level
            rows = 4 << level
            for row in range(rows):
                folder = output / str(level) / str(row)
                folder.mkdir(parents=True, exist_ok=True)
                top = (rows - row - 1) * height / rows
                bottom = (rows - row) * height / rows
                for column in range(columns):
                    box = (column * width / columns, top, (column + 1) * width / columns, bottom)
                    tile = globe.resize((1024, 1024), Image.Resampling.LANCZOS, box=box)
                    tile.save(folder / f'{column}.webp', quality=78)


if __name__ == '__main__':
    main()
