import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from threading import Barrier
from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from app.models import Base, Map, BoatListing
from app.services.boat import BoatService
from app.services import history
from app.schemas.boat_listing import BoatListingCreate, BoatListingUpdate


class HistoryConcurrencyTests(unittest.TestCase):
    def test_only_one_simultaneous_undo_succeeds_and_cursor_survives_restart(self):
        with tempfile.TemporaryDirectory() as folder:
            url = f'sqlite:///{Path(folder) / "history.db"}'
            engine = create_engine(url, connect_args={'check_same_thread': False})
            Base.metadata.create_all(engine)
            with Session(engine) as db:
                db.add(Map(id=1, name='Map 1', image_path='Map 1.jpg'))
                db.commit()
                boat = BoatService.create_boat(db, BoatListingCreate(index=1, customer_name='Demo', name='Before'))
                boat_id = boat.id
                BoatService.update_boat(db, boat_id, BoatListingUpdate(name='After'))
                version = history.status(db)['version']
            barrier = Barrier(2)
            def undo():
                with Session(engine) as db:
                    barrier.wait()
                    try:
                        history.navigate(db, 'undo', version)
                        return 200
                    except HTTPException as error:
                        return error.status_code
            with ThreadPoolExecutor(max_workers=2) as pool:
                results = list(pool.map(lambda _: undo(), range(2)))
            self.assertEqual(sorted(results), [200, 409])
            engine.dispose()
            reopened = create_engine(url)
            with Session(reopened) as db:
                self.assertEqual(db.get(BoatListing, boat_id).name, 'Before')
                self.assertTrue(history.status(db)['can_redo'])
                history.navigate(db, 'redo', history.status(db)['version'])
                self.assertEqual(db.get(BoatListing, boat_id).name, 'After')
            reopened.dispose()
