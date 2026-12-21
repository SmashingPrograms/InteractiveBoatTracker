"""Register the bundled Map 1 image without changing existing boats or positions.

Run from the repository root with DATABASE_URL set to the desired database.
"""
import sys
import argparse
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))
from app.core.database import SessionLocal, engine
from app.models import Base, Map, BoatListing, BoatPosition


def setup_map(demo_positions=False):
    Base.metadata.create_all(engine)
    with SessionLocal.begin() as db:
        current = db.query(Map).filter(Map.image_path == "Map 1.jpg").first()
        if not current:
            current = Map(name="Map 1", image_path="Map 1.jpg", image_width=406,
                          image_height=1251, description="Pier 11 Marina", is_active=True)
            db.add(current)
            db.flush()
        if demo_positions and not db.query(BoatPosition).filter_by(map_id=current.id).first():
            # Only place explicitly seeded, unassigned demo boats. Never use customer data.
            boats = db.query(BoatListing).filter(
                BoatListing.notes.like('[demo-boat:%] Fictional preview data.'),
                BoatListing.position_id.is_(None),
            ).order_by(BoatListing.index).limit(12).all()
            for i, boat in enumerate(boats):
                boat.position = BoatPosition(map_id=current.id, x=115 + (i % 3) * 65,
                                             y=230 + (i // 3) * 65, width=44, height=22,
                                             color=['blue', 'green', 'purple'][i % 3])
                boat.is_mapped = True
            print(f"Placed {len(boats)} demo boats in a sample layout.")
        print(f"Map 1 is ready (id={current.id}).")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--demo-positions', action='store_true', help='Place up to 12 seeded demo boats, only when the map has no positions.')
    setup_map(parser.parse_args().demo_positions)
