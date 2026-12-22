#!/usr/bin/env python3
"""Replace local test.db with deterministic fictional boats and a restorable revision history.

Stop the backend first. Run: python scripts/seed_history_demo.py --reset
Use --as-of 2026-12-21 --seed 2024 for a reproducible calendar fixture.
An existing database is backed up before replacement. No production DB URLs are used.
"""
import argparse
import os
import random
import sqlite3
import sys
import tempfile
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'backend'))
os.environ.setdefault('DATABASE_URL', 'sqlite:///:memory:')
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session
from app.models import Base, Map, BoatListing, BoatPosition, User
from app.models.user import UserRole
from app.models.revision import Revision, HistoryState
from app.core.security import get_password_hash
from app.services.history import snapshot, changes_between

START = datetime(2024, 1, 1)


def revision_dates(now, rng):
    """240 edit dates: 80 older dates and 160 dates in the last seven UTC days."""
    recent_start = datetime.combine(now.date(), datetime.min.time()) - timedelta(days=6)
    dates = []
    month = START
    while month < recent_start:
        dates.append(month)
        month = datetime(month.year + (month.month == 12), month.month % 12 + 1, 1)
    if len(dates) > 80:
        dates = [dates[round(i * (len(dates) - 1) / 79)] for i in range(80)]
    while len(dates) < 80:
        dates.append(START + timedelta(seconds=rng.randrange(max(1, int((recent_start - START).total_seconds())))))
    # Guarantee enough Today and Yesterday revisions to exercise Load more.
    today = datetime.combine(now.date(), datetime.min.time())
    for offset, count in [(0, 20), (1, 25), (2, 23), (3, 23), (4, 23), (5, 23), (6, 23)]:
        day = today - timedelta(days=offset)
        seconds = max(1, int((now - day).total_seconds())) if offset == 0 else 86400
        dates.extend(day + timedelta(seconds=rng.randrange(seconds)) for _ in range(count))
    return sorted(dates)


def seed_database(path, now, seed=2024):
    """Build a new database; no existing file may be overwritten by this function."""
    if path.exists():
        raise ValueError('Build path must not already exist.')
    if now < datetime(2024, 1, 8):
        raise ValueError('--as-of must be January 8, 2024 or later.')
    rng = random.Random(seed)
    engine = create_engine(f'sqlite:///{path}')
    event.listen(engine, 'connect', lambda connection, _: connection.execute('PRAGMA foreign_keys=ON'))
    try:
        Base.metadata.create_all(engine)
        with Session(engine) as db:
            db.add(User(email='admin@pier11marina.com', full_name='Demo Administrator',
                        hashed_password=get_password_hash('Admin123'), role=UserRole.ADMIN,
                        is_active=True, created_at=START))
            db.add(Map(id=1, name='Map 1', image_path='Map 1.jpg', image_width=406,
                       image_height=1251, description='Fictional marina history demo', created_at=START))
            db.flush()
            positions = []
            for i in range(40):
                position = BoatPosition(map_id=1, x=95 + (i % 4) * 65, y=160 + (i // 4) * 90,
                                        width=44, height=22, color=['blue', 'green', 'purple'][i % 3], created_at=START)
                positions.append(position)
                db.add(position)
            db.flush()
            boats = []
            for i in range(100):
                boat = BoatListing(index=i + 1, name=f'Demo {("Horizon", "Harbor Light", "Windward", "Summer Breeze")[i % 4]} {i + 1:03}',
                                   customer_name=f'Demo Customer {i + 1:03}', make_model=('Boston Whaler', 'Sea Ray', 'Catalina', 'Bayliner')[i % 4],
                                   size=f'{18 + i % 24} ft', vehicle_type='boat', section='ABCDEF'[i % 6],
                                   notes=f'[demo-boat:{i + 1:03}] Fictional preview data.', created_at=START)
                if i < 30:
                    boat.position = positions[i]
                    boat.is_mapped = True
                boats.append(boat)
                db.add(boat)
            db.flush()
            previous = snapshot(db)
            initial = Revision(label='Demo: initial marina layout · January 2024', actor='demo-seeder',
                               created_at=START, snapshot=previous, changes=[])
            db.add(initial)
            db.flush()
            parent = initial.id
            for number, when in enumerate(revision_dates(now, rng), 1):
                boat = boats[rng.randrange(len(boats))]
                position = positions[rng.randrange(len(positions))]
                action = number % 5
                if action == 0:
                    position.x = 75 + ((position.x + rng.randrange(7, 35)) % 250)
                    position.y = 100 + ((position.y + rng.randrange(12, 80)) % 1050)
                    position.updated_at = when
                    label = f'Demo: repositioned berth #{position.id}'
                elif action == 1:
                    boat.notes = f'Fictional demo: {("Spring preparation", "Summer arrival", "Winter storage")[number % 3]} · check {number}'
                    boat.updated_at = when
                    label = f'Demo: updated {boat.name} details'
                elif action == 2:
                    position.rotation = (position.rotation + 15) % 360
                    position.color = ('blue', 'green', 'purple', 'orange')[number % 4]
                    position.updated_at = when
                    label = f'Demo: adjusted marker #{position.id}'
                elif action == 3:
                    mapped = [item for item in boats if item.position_id is not None]
                    boat = rng.choice(mapped) if mapped else boat
                    if boat.position_id is not None:
                        boat.position = None
                        boat.is_mapped = False
                        label = f'Demo: unassigned {boat.name}'
                    else:
                        boat.name = f'Demo Horizon updated {number}'
                        label = f'Demo: renamed boat #{boat.index}'
                    boat.updated_at = when
                else:
                    free = [item for item in positions if item.boat_listing is None]
                    unmapped = [item for item in boats if item.position_id is None]
                    if free and unmapped:
                        boat = rng.choice(unmapped)
                        boat.position = rng.choice(free)
                        boat.is_mapped = True
                        label = f'Demo: assigned {boat.name} to berth #{boat.position.id}'
                    else:
                        boat.notes = f'Fictional arrival check {number}'
                        label = f'Demo: arrival check for boat #{boat.index}'
                    boat.updated_at = when
                db.flush()
                current = snapshot(db)
                changes = changes_between(previous, current)
                if not changes:
                    raise RuntimeError('Seeded revision unexpectedly has no changes.')
                revision = Revision(parent_id=parent, label=label, actor=('demo-planner', 'demo-dockmaster')[number % 2],
                                    created_at=when, snapshot=current, changes=changes)
                db.add(revision)
                db.flush()
                parent, previous = revision.id, current
            db.add(HistoryState(id=1, current_id=parent, redo_ids=[], version=240))
            db.commit()
        with engine.connect() as connection:
            assert not connection.exec_driver_sql('PRAGMA foreign_key_check').all()
    finally:
        engine.dispose()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--reset', action='store_true', help='Replace backend/test.db after making a backup.')
    parser.add_argument('--seed', type=int, default=2024)
    parser.add_argument('--as-of', type=lambda value: datetime.strptime(value, '%Y-%m-%d'), help='UTC date for reproducible fixtures; defaults to current UTC time.')
    args = parser.parse_args()
    if not args.reset:
        parser.error('--reset is required. Stop the backend before running this script.')
    now = args.as_of.replace(hour=23, minute=59, second=59) if args.as_of else datetime.now(timezone.utc).replace(tzinfo=None)
    target = ROOT / 'backend' / 'test.db'
    with tempfile.TemporaryDirectory(prefix='boat-history-seed-', dir=target.parent) as folder:
        fresh = Path(folder) / 'seed.db'
        seed_database(fresh, now, args.seed)
        if target.exists():
            backup = target.parent / 'backups' / f'test-before-seed-{datetime.now(timezone.utc):%Y%m%dT%H%M%S%fZ}.db'
            backup.parent.mkdir(exist_ok=True)
            with sqlite3.connect(target) as source, sqlite3.connect(backup) as destination:
                source.backup(destination)
            print(f'Previous database backed up to {backup}')
        if any(Path(str(target) + suffix).exists() for suffix in ('-wal', '-shm', '-journal')):
            raise RuntimeError('Database sidecar files exist. Stop all database connections before replacing it.')
        os.replace(fresh, target)
    print(f'Seeded {target}: 100 boats, 40 positions, 241 revisions; 160 edits in the last seven UTC days.')
    print(f'As of {now.isoformat()} UTC; seed={args.seed}. Login: admin@pier11marina.com / Admin123')


if __name__ == '__main__':
    main()
