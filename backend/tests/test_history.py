"""Isolated history tests; never connect to the preview database."""
import unittest
from unittest.mock import patch
from sqlalchemy import create_engine, event, select
from sqlalchemy.orm import Session
from fastapi import HTTPException
from app.models import Base, Map, BoatListing, BoatPosition, User
from app.models.revision import Revision
from app.services.boat import BoatService
from app.services import history
from app.schemas.boat_listing import BoatListingCreate, BoatListingUpdate
from app.schemas.boat_position import BoatPositionCreate, BoatPositionUpdate


class HistoryTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine('sqlite:///:memory:')
        event.listen(self.engine, 'connect', lambda connection, _: connection.execute('PRAGMA foreign_keys=ON'))
        Base.metadata.create_all(self.engine)
        self.db = Session(self.engine)
        self.db.info['actor'] = 'test@example.com'
        self.db.add(Map(id=1, name='Map 1', image_path='Map 1.jpg'))
        self.db.commit()
        self.boat = BoatService.create_boat(self.db, BoatListingCreate(index=1, customer_name='Demo', name='Original'))
        self.boat_id = self.boat.id
        self.position = BoatService.create_position(self.db, BoatPositionCreate(map_id=1, x=10, y=20))
        self.position_id = self.position.id
        BoatService.assign_boat_to_position(self.db, self.boat_id, self.position_id)

    def tearDown(self):
        self.db.close()
        self.engine.dispose()

    def act(self, action, id=None):
        history.navigate(self.db, action, history.status(self.db)['version'], id)

    def test_details_and_position_undo_redo_survive_new_session(self):
        BoatService.update_boat(self.db, self.boat_id, BoatListingUpdate(name='Renamed'))
        BoatService.update_position(self.db, self.position_id, BoatPositionUpdate(x=90, rotation=45))
        self.db.close()
        self.db = Session(self.engine)
        self.act('undo')
        self.assertEqual(self.db.get(BoatPosition, self.position_id).x, 10)
        self.assertEqual(self.db.get(BoatListing, self.boat_id).name, 'Renamed')
        self.act('undo')
        self.assertEqual(self.db.get(BoatListing, self.boat_id).name, 'Original')
        self.act('redo'); self.act('redo')
        self.assertEqual(self.db.get(BoatPosition, self.position_id).rotation, 45)
        self.assertEqual(self.db.get(BoatListing, self.boat_id).name, 'Renamed')

    def test_restore_is_new_revision_and_can_be_undone(self):
        target = history.status(self.db)['current_id']
        before = history.snapshot(self.db)
        BoatService.delete_position(self.db, self.position_id)
        BoatService.delete_boat(self.db, self.boat_id)
        self.act('restore', target)
        self.assertEqual(history.snapshot(self.db), before)
        self.assertGreater(history.status(self.db)['current_id'], target)
        self.act('undo')
        self.assertIsNone(self.db.get(BoatListing, self.boat_id))
        self.assertIsNone(self.db.get(BoatPosition, self.position_id))
        self.act('redo')
        self.assertEqual(self.db.get(BoatListing, self.boat_id).position_id, self.position_id)

    def test_new_edit_clears_redo_but_keeps_abandoned_revision(self):
        BoatService.update_boat(self.db, self.boat_id, BoatListingUpdate(name='Alternate'))
        abandoned = history.status(self.db)['current_id']
        self.act('undo')
        BoatService.update_boat(self.db, self.boat_id, BoatListingUpdate(name='New branch'))
        self.assertFalse(history.status(self.db)['can_redo'])
        self.assertIsNotNone(self.db.get(Revision, abandoned))
        self.act('restore', abandoned)
        self.assertEqual(self.db.get(BoatListing, self.boat_id).name, 'Alternate')

    def test_stale_request_rejected_without_data_change(self):
        version = history.status(self.db)['version']
        BoatService.update_position(self.db, self.position_id, BoatPositionUpdate(x=50))
        before = history.snapshot(self.db)
        with self.assertRaises(HTTPException) as error:
            history.navigate(self.db, 'undo', version)
        self.assertEqual(error.exception.status_code, 409)
        self.assertEqual(history.snapshot(self.db), before)

    def test_failed_revision_rolls_back_edit(self):
        before = history.snapshot(self.db)
        version = history.status(self.db)['version']
        original = history.add_revision
        def fail_on_change(db, state, a, b, label):
            if label == 'Update boat':
                raise RuntimeError('Simulated history write failure')
            return original(db, state, a, b, label)
        with patch.object(history, 'add_revision', side_effect=fail_on_change):
            with self.assertRaises(RuntimeError):
                BoatService.update_boat(self.db, self.boat_id, BoatListingUpdate(name='Must roll back'))
        self.assertEqual(history.snapshot(self.db), before)
        self.assertEqual(history.status(self.db)['version'], version)

    def test_noop_does_not_add_revision_or_clear_redo(self):
        self.act('undo')
        current = history.status(self.db)['current_id']
        BoatService.update_boat(self.db, self.boat_id, BoatListingUpdate(name='Original'))
        self.assertEqual(history.status(self.db)['current_id'], current)
        self.assertTrue(history.status(self.db)['can_redo'])

    def test_history_has_actor_field_diffs_and_pagination(self):
        BoatService.update_boat(self.db, self.boat_id, BoatListingUpdate(name='New'))
        first = history.status(self.db, limit=2)
        row = first['revisions'][0]
        self.assertEqual(row['actor'], 'test@example.com')
        self.assertEqual(row['changes'][0]['fields']['name'], {'before': 'Original', 'after': 'New'})
        second = history.status(self.db, limit=2, before_id=first['next_before'])
        self.assertLess(second['revisions'][0]['id'], first['revisions'][-1]['id'])

    def test_invalid_revision_and_empty_redo_leave_state_unchanged(self):
        before = history.snapshot(self.db)
        for action, id in [('restore', 999999), ('redo', None)]:
            with self.assertRaises(HTTPException): self.act(action, id)
            self.assertEqual(history.snapshot(self.db), before)

    def test_outside_edits_preserved_as_revision_before_app_edit(self):
        self.db.get(BoatListing, self.boat_id).name = 'External import'
        self.db.commit()
        with self.assertRaises(HTTPException): self.act('undo')
        BoatService.update_boat(self.db, self.boat_id, BoatListingUpdate(name='App edit'))
        self.act('undo')
        self.assertEqual(self.db.get(BoatListing, self.boat_id).name, 'External import')

    def test_history_does_not_restore_accounts(self):
        self.db.add(User(email='keep@example.com', hashed_password='not-a-real-password', full_name='Keep', is_active=True))
        self.db.commit()
        self.act('undo')
        self.assertIsNotNone(self.db.scalar(select(User).where(User.email == 'keep@example.com')))
