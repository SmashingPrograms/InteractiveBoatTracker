import sys
import unittest
from pathlib import Path
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / 'scripts'))
from seed_maps import seed_maps
from app.models import Base, Map, BoatListing, BoatPosition
from app.models.revision import Revision
from app.services import history
from app.services.boat import BoatService
from app.schemas.boat_listing import BoatListingUpdate


class MultipleMapTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine('sqlite:///:memory:')
        event.listen(self.engine, 'connect', lambda c, _: c.execute('PRAGMA foreign_keys=ON'))
        Base.metadata.create_all(self.engine)
        self.db = Session(self.engine)
        self.db.add(Map(name='Map 1', image_path='Map 1.jpg', image_width=406, image_height=1251))
        self.db.add_all([BoatListing(index=i, name=f'Demo Boat {i}', customer_name=f'Demo Customer {i}') for i in range(1, 31)])
        self.db.commit()

    def tearDown(self):
        self.db.close()
        self.engine.dispose()

    def test_seed_is_idempotent_and_positions_belong_to_correct_map(self):
        result = seed_maps(self.db, True)
        before = history.snapshot(self.db)
        count = self.db.query(Revision).count()
        self.assertEqual([row['positions'] for row in result], [8, 8, 8])
        seed_maps(self.db, True)
        self.assertEqual(history.snapshot(self.db), before)
        self.assertEqual(self.db.query(Revision).count(), count)
        for row in result:
            placements = BoatService.get_boats_with_positions(self.db, row['id'])
            self.assertTrue(all(item['position'].map_id == row['id'] for item in placements))
            self.assertEqual(len(placements), 8)
        assigned = self.db.query(BoatListing).filter(BoatListing.position_id.is_not(None)).all()
        self.assertEqual(len({boat.position_id for boat in assigned}), 24)

    def test_history_identifies_assignment_details_and_removed_maps(self):
        seed_maps(self.db, True)
        boat = self.db.query(BoatListing).join(BoatPosition).filter(BoatPosition.map_id == 2).first()
        BoatService.update_boat(self.db, boat.id, BoatListingUpdate(notes='Changed on Map 2'))
        self.assertEqual(history.status(self.db)['revisions'][0]['maps'], [{'id': 2, 'name': 'Map 2'}])
        BoatService.unassign_boat_from_position(self.db, boat.id)
        self.assertEqual(history.status(self.db)['revisions'][0]['maps'], [{'id': 2, 'name': 'Map 2'}])
        initial = self.db.query(Revision).order_by(Revision.id).first()
        history.navigate(self.db, 'restore', history.status(self.db)['version'], initial.id)
        self.assertEqual(self.db.query(Map).count(), 1)
        affected = history.status(self.db)['revisions'][0]['maps']
        self.assertIn({'id': 3, 'name': 'Map 3'}, affected)
        history.navigate(self.db, 'undo', history.status(self.db)['version'])
        self.assertEqual(self.db.query(Map).count(), 3)
