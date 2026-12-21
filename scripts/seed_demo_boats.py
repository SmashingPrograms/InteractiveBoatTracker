#!/usr/bin/env python3
"""Add repeatable demo boat listings to the configured database.

From the repository root:
    DATABASE_URL=sqlite:///./backend/test.db python scripts/seed_demo_boats.py

Defaults to 100 demo boats. Reruns preserve existing records and only add
missing demo entries. This does not create users, maps, or boat positions.
"""

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "backend"))

from sqlalchemy import func
from app.core.database import SessionLocal, engine
from app.models import Base, BoatListing
from app.schemas.boat_listing import BoatListingCreate


MODELS = [
    ("Sea Ray Sundancer", 30),
    ("Boston Whaler Montauk", 19),
    ("Beneteau Oceanis", 38),
    ("Catalina 30", 30),
    ("Bayliner VR5", 20),
    ("Grady-White Freedom", 28),
    ("Yamaha AR240", 24),
    ("Chaparral SSX", 26),
    ("Jeanneau Sun Odyssey", 36),
    ("Tracker Pro Guide", 17),
]
NAMES = ["Blue Horizon", "Harbor Light", "Windward", "Summer Breeze", "Lake Escape"]


def seed(count: int) -> tuple[int, int]:
    Base.metadata.create_all(bind=engine)
    added = 0
    with SessionLocal.begin() as db:
        next_index = (db.query(func.max(BoatListing.index)).scalar() or 0) + 1
        for number in range(1, count + 1):
            marker = f"[demo-boat:{number:03d}] Fictional preview data."
            if db.query(BoatListing.id).filter(BoatListing.notes == marker).first():
                continue
            model, length = MODELS[(number - 1) % len(MODELS)]
            data = BoatListingCreate(
                index=next_index,
                name=f"Demo {NAMES[(number - 1) % len(NAMES)]} {number:03d}",
                customer_name=f"Demo Customer {number:03d}",
                size=f"{length} ft",
                make_model=model,
                vehicle_type="boat",
                section="ABCDEF"[(number - 1) % 6],
                notes=marker,
            )
            db.add(BoatListing(**data.model_dump()))
            next_index += 1
            added += 1
        db.flush()
        total = db.query(BoatListing).count()
    return added, total


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--count", type=int, default=100)
    args = parser.parse_args()
    if not 1 <= args.count <= 10000:
        parser.error("--count must be between 1 and 10000")
    added, total = seed(args.count)
    print(f"Added {added} demo boats; database now contains {total} boat listings.")


if __name__ == "__main__":
    main()
