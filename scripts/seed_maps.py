#!/usr/bin/env python3
"""Register all three bundled maps without replacing existing marina data.

python scripts/seed_maps.py --demo-positions
Defaults to backend/test.db. DATABASE_URL may select another database.
"""
import argparse
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
os.environ.setdefault('DATABASE_URL', f'sqlite:///{ROOT / "backend/test.db"}')
sys.path.insert(0, str(ROOT / 'backend'))
from app.core.database import engine, SessionLocal
from app.models import Base, Map, BoatListing, BoatPosition
from app.services.history import recorded

MAPS = [('Map 1', 'Map 1.jpg', 406, 1251), ('Map 2', 'Map 2.png', 1024, 1536), ('Map 3', 'Map 3.png', 561, 1283)]


@recorded('Registered demo maps and placements')
def seed_maps(db, demo_positions=False):
    result = []
    for name, image, width, height in MAPS:
        current = db.query(Map).filter_by(image_path=image).first()
        if current is None:
            current = Map(name=name, image_path=image, image_width=width, image_height=height, is_active=True)
            db.add(current)
            db.flush()
        # Preserve existing maps, coordinates, and assignments on every rerun.
        if demo_positions and not db.query(BoatPosition.id).filter_by(map_id=current.id).first():
            boats = db.query(BoatListing).filter(BoatListing.position_id.is_(None),
                BoatListing.name.like('Demo %'), BoatListing.customer_name.like('Demo Customer %')).order_by(BoatListing.index).limit(8).all()
            for index, boat in enumerate(boats):
                boat.position = BoatPosition(map_id=current.id, x=width * (0.3 + (index % 2) * 0.3),
                    y=height * (0.25 + (index // 2) * 0.16), width=width * 0.08, height=width * 0.04,
                    color=['blue', 'green', 'purple'][index % 3])
                boat.is_mapped = True
            db.flush()
        result.append({'id': current.id, 'name': current.name,
                       'positions': db.query(BoatPosition).filter_by(map_id=current.id).count()})
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--demo-positions', action='store_true', help='Place up to eight unassigned fictional boats on each empty map.')
    args = parser.parse_args()
    for _, image, _, _ in MAPS:
        if not (ROOT / 'frontend/public/assets/maps' / image).is_file():
            parser.error(f'Missing bundled image: {image}')
    Base.metadata.create_all(engine)
    with SessionLocal() as db:
        db.info['actor'] = 'map-seeder'
        for row in seed_maps(db, args.demo_positions):
            print(f'{row["name"]} (id={row["id"]}): {row["positions"]} positions')


if __name__ == '__main__':
    main()
