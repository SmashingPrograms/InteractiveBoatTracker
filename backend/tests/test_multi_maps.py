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

    def test_list_names_and_transfer_between_maps_with_undo(self):
        from app.schemas.boat_listing import BoatListingResponse
        seed_maps(self.db, True)
        boat = self.db.query(BoatListing).join(BoatPosition).filter(BoatPosition.map_id == 1).first()
        boat_id, old_position = boat.id, boat.position_id
        destination = BoatPosition(map_id=2, x=100, y=100)
        self.db.add(destination)
        self.db.commit()
        before = BoatListingResponse.model_validate(boat)
        self.assertEqual((before.map_id, before.map_name), (1, 'Map 1'))
        BoatService.assign_boat_to_position(self.db, boat_id, destination.id)
        listed = next(row for row in BoatService.get_boats(self.db) if row.id == boat_id)
        after = BoatListingResponse.model_validate(listed)
        self.assertEqual((after.map_id, after.map_name), (2, 'Map 2'))
        self.assertIsNone(self.db.get(BoatPosition, old_position).boat_listing)
        self.assertEqual(history.status(self.db)['revisions'][0]['maps'], [{'id': 1, 'name': 'Map 1'}, {'id': 2, 'name': 'Map 2'}])
        history.navigate(self.db, 'undo', history.status(self.db)['version'])
        self.assertEqual(BoatListingResponse.model_validate(self.db.get(BoatListing, boat_id)).map_name, 'Map 1')
        BoatService.unassign_boat_from_position(self.db, boat_id)
        self.assertIsNone(BoatListingResponse.model_validate(self.db.get(BoatListing, boat_id)).map_name)

    def test_edit_dropdown_move_is_centered_atomic_and_undoable(self):
        from app.schemas.boat_listing import BoatListingResponse
        seed_maps(self.db, True)
        boat = self.db.query(BoatListing).join(BoatPosition).filter(BoatPosition.map_id == 1).first()
        boat_id, old_position, old_name = boat.id, boat.position_id, boat.name
        before_count = self.db.query(Revision).count()
        moved = BoatService.update_boat(self.db, boat_id, BoatListingUpdate(map_id=2, name='New name'))
        self.assertEqual(BoatListingResponse.model_validate(moved).map_name, 'Map 2')
        self.assertEqual((moved.position.x, moved.position.y), (512, 768))
        self.assertIsNone(self.db.get(BoatPosition, old_position).boat_listing)
        self.assertEqual(self.db.query(Revision).count(), before_count + 1)
        position_id = moved.position_id
        BoatService.update_boat(self.db, boat_id, BoatListingUpdate(map_id=2))
        self.assertEqual(moved.position_id, position_id)
        with self.assertRaises(Exception):
            BoatService.update_boat(self.db, boat_id, BoatListingUpdate(map_id=99999, name='Must not save'))
        self.assertEqual(self.db.get(BoatListing, boat_id).name, 'New name')
        history.navigate(self.db, 'undo', history.status(self.db)['version'])
        restored = self.db.get(BoatListing, boat_id)
        self.assertEqual((restored.position_id, restored.name), (old_position, old_name))
        self.assertIsNone(self.db.get(BoatPosition, position_id))
        BoatService.update_boat(self.db, boat_id, BoatListingUpdate(map_id=None))
        self.assertIsNone(restored.position_id)
        self.assertFalse(restored.is_mapped)
