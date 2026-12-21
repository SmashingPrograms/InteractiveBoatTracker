"""Position lifecycle checks using an isolated database, never backend/test.db."""
import unittest
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session
from app.models import Base, Map, BoatListing, BoatPosition
from app.services.boat import BoatService
from app.schemas.boat_listing import BoatListingCreate
from app.schemas.boat_position import BoatPositionCreate, BoatPositionUpdate
from app.schemas.composite import MapWithBoats
from app.core.exceptions import ValidationError, NotFoundError


class MapWorkflowTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine("sqlite:///:memory:")
        event.listen(self.engine, "connect", lambda conn, _: conn.execute("PRAGMA foreign_keys=ON"))
        Base.metadata.create_all(self.engine)
        self.db = Session(self.engine)
        self.map = Map(name="Map 1", image_path="Map 1.jpg", image_width=406, image_height=1251)
        self.db.add(self.map)
        self.db.commit()
        self.boat = BoatService.create_boat(self.db, BoatListingCreate(index=1, customer_name="Demo Customer"))
        self.position = BoatService.create_position(self.db, BoatPositionCreate(map_id=self.map.id, x=120, y=200))

    def tearDown(self):
        self.db.close()
        self.engine.dispose()

    def assign(self):
        return BoatService.assign_boat_to_position(self.db, self.boat.id, self.position.id)

    def test_assignment_and_edits_survive_reload_and_serialize(self):
        self.assign()
        BoatService.update_position(self.db, self.position.id, BoatPositionUpdate(x=160, y=240, rotation=355, width=48, height=24, color="red"))
        self.db.expire_all()
        payload = MapWithBoats(map=self.map, boats=BoatService.get_boats_with_positions(self.db, self.map.id)).model_dump()
        self.assertEqual(payload["boats"][0]["boat"]["id"], self.boat.id)
        self.assertEqual(payload["boats"][0]["position"]["rotation"], 355)
        self.assertEqual(payload["boats"][0]["position"]["x"], 160)

    def test_unassign_preserves_position(self):
        self.assign()
        BoatService.unassign_boat_from_position(self.db, self.boat.id)
        self.db.expire_all()
        self.assertIsNone(self.boat.position_id)
        self.assertFalse(self.boat.is_mapped)
        self.assertIsNotNone(self.db.get(BoatPosition, self.position.id))

    def test_reassignment_preserves_old_position(self):
        self.assign()
        new = BoatService.create_position(self.db, BoatPositionCreate(map_id=self.map.id))
        BoatService.assign_boat_to_position(self.db, self.boat.id, new.id)
        self.db.expire_all()
        self.assertEqual(self.boat.position_id, new.id)
        self.assertIsNone(self.position.boat_listing)
        self.assertEqual(self.db.query(BoatPosition).count(), 2)

    def test_deleting_position_preserves_unassigned_listing(self):
        self.assign()
        BoatService.delete_position(self.db, self.position.id)
        self.db.expire_all()
        self.assertIsNotNone(self.db.get(BoatListing, self.boat.id))
        self.assertIsNone(self.boat.position_id)
        self.assertFalse(self.boat.is_mapped)

    def test_deleting_listing_preserves_available_position(self):
        self.assign()
        BoatService.delete_boat(self.db, self.boat.id)
        self.db.expire_all()
        self.assertIsNotNone(self.db.get(BoatPosition, self.position.id))
        self.assertIsNone(self.position.boat_listing)

    def test_occupied_position_is_not_overwritten(self):
        self.assign()
        other = BoatService.create_boat(self.db, BoatListingCreate(index=2, customer_name="Other Demo"))
        with self.assertRaises(ValidationError):
            BoatService.assign_boat_to_position(self.db, other.id, self.position.id)
        self.assertEqual(self.position.boat_listing.id, self.boat.id)

    def test_missing_map_is_rejected(self):
        with self.assertRaises(NotFoundError):
            BoatService.create_position(self.db, BoatPositionCreate(map_id=999))


if __name__ == "__main__":
    unittest.main()
