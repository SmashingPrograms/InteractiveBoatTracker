"""Exercise date filtering and restores against the actual deterministic seeder."""
import sys
import tempfile
import unittest
from datetime import datetime, date
from pathlib import Path
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'scripts'))
from seed_history_demo import seed_database
from app.models import BoatListing, BoatPosition
from app.models.revision import Revision
from app.services import history


class HistorySeedTests(unittest.TestCase):
    def test_repeatable_dates_filters_pagination_and_restoration(self):
        now = datetime(2026, 12, 21, 18, 0)
        with tempfile.TemporaryDirectory() as folder:
            paths = [Path(folder) / f'demo-{i}.db' for i in range(2)]
            for path in paths:
                seed_database(path, now, 2024)
            engines = [create_engine(f'sqlite:///{path}') for path in paths]
            try:
                with Session(engines[0]) as db, Session(engines[1]) as repeated:
                    self.assertEqual(db.query(BoatListing).count(), 100)
                    self.assertEqual(db.query(BoatPosition).count(), 40)
                    revisions = list(db.scalars(select(Revision).order_by(Revision.id)))
                    again = list(repeated.scalars(select(Revision).order_by(Revision.id)))
                    self.assertEqual(len(revisions), 241)
                    self.assertEqual([(r.created_at, r.snapshot, r.label, r.changes) for r in revisions],
                                     [(r.created_at, r.snapshot, r.label, r.changes) for r in again])
                    self.assertEqual(revisions[0].created_at, datetime(2024, 1, 1))
                    self.assertLessEqual(revisions[-1].created_at, now)
                    def all_rows(**filters):
                        result, cursor = [], None
                        while True:
                            page = history.status(db, before_id=cursor, **filters)
                            self.assertLessEqual(len(page['revisions']), 10)
                            result.extend(page['revisions'])
                            cursor = page['next_before']
                            if cursor is None:
                                return result
                    today = all_rows(date_from=date(2026, 12, 21), date_to=date(2026, 12, 21))
                    yesterday = all_rows(date_from=date(2026, 12, 20), date_to=date(2026, 12, 20))
                    recent = all_rows(date_from=date(2026, 12, 15), date_to=date(2026, 12, 21))
                    self.assertEqual(len(today), 20)
                    self.assertEqual(len(yesterday), 25)
                    self.assertEqual(len(recent), 160)
                    self.assertEqual(len({r['id'] for r in recent}), 160)
                    for year in (2024, 2025, 2026):
                        self.assertTrue(all_rows(date_from=date(year, 1, 1), date_to=date(year, 12, 31)))
                    oldest = all_rows(sort='oldest')
                    newest = all_rows(sort='newest')
                    self.assertEqual([r['id'] for r in oldest], list(reversed([r['id'] for r in newest])))
                    matches = all_rows(search='horizon', date_from=date(2026, 12, 15), date_to=date(2026, 12, 21))
                    self.assertTrue(matches)
                    last = history.snapshot(db)
                    self.assertEqual(last, revisions[-1].snapshot)
                    for index, revision in enumerate(revisions):
                        self.assertEqual(revision.parent_id, revisions[index - 1].id if index else None)
                        if index:
                            self.assertEqual(revision.changes, history.changes_between(revisions[index - 1].snapshot, revision.snapshot))
                    history.navigate(db, 'restore', history.status(db)['version'], revisions[0].id)
                    self.assertEqual(history.snapshot(db), revisions[0].snapshot)
                    history.navigate(db, 'undo', history.status(db)['version'])
                    self.assertEqual(history.snapshot(db), last)
                    history.navigate(db, 'redo', history.status(db)['version'])
                    self.assertEqual(history.snapshot(db), revisions[0].snapshot)
            finally:
                for engine in engines:
                    engine.dispose()
