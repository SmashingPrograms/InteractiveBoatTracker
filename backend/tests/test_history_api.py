"""Authenticated HTTP history workflow with an isolated SQLite database."""
import unittest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool
from app.models import Base, Map, User
from app.api.v1 import api_router
from app.core.database import get_db
from app.core.security import create_access_token


class HistoryAPITests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine('sqlite://', connect_args={'check_same_thread': False}, poolclass=StaticPool)
        Base.metadata.create_all(self.engine)
        with Session(self.engine) as db:
            db.add(Map(id=1, name='Map 1', image_path='Map 1.jpg'))
            db.add(User(email='history@example.com', hashed_password='unused', full_name='History Tester', is_active=True))
            db.commit()
        app = FastAPI()
        app.include_router(api_router, prefix='/api/v1')
        def session():
            with Session(self.engine) as db:
                yield db
        app.dependency_overrides[get_db] = session
        self.client = TestClient(app)
        self.headers = {'Authorization': f'Bearer {create_access_token(subject="history@example.com")}'}

    def tearDown(self):
        self.client.close()
        self.engine.dispose()

    def request(self, method, path, **kwargs):
        response = self.client.request(method, '/api/v1' + path, headers=self.headers, **kwargs)
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()

    def test_authenticated_round_trip_and_conflicts(self):
        self.assertIn(self.client.get('/api/v1/history/').status_code, (401, 403))
        self.assertIn(self.client.post('/api/v1/history/undo', json={'expected_version': 0}).status_code, (401, 403))
        boat = self.request('POST', '/boats/', json={'index': 1, 'customer_name': 'Demo'})
        baseline = self.request('GET', '/history/')
        position = self.request('POST', '/positions/', json={'map_id': 1, 'x': 40, 'y': 50})
        self.request('POST', f'/boats/{boat["id"]}/assign/{position["id"]}')
        state = self.request('GET', '/history/')
        self.assertEqual(state['revisions'][0]['actor'], 'history@example.com')
        self.assertNotIn('snapshot', state['revisions'][0])
        undone = self.request('POST', '/history/undo', json={'expected_version': state['version']})
        self.assertIsNone(self.request('GET', f'/boats/{boat["id"]}')['position_id'])
        redone = self.request('POST', '/history/redo', json={'expected_version': undone['version']})
        restored = self.request('POST', '/history/restore', json={'expected_version': redone['version'], 'revision_id': baseline['current_id']})
        self.assertEqual(self.request('GET', '/maps/1')['boats'], [])
        self.request('POST', '/history/undo', json={'expected_version': restored['version']})
        self.assertEqual(self.request('GET', f'/boats/{boat["id"]}')['position_id'], position['id'])
        conflict = self.client.post('/api/v1/history/undo', headers=self.headers, json={'expected_version': state['version']})
        self.assertEqual(conflict.status_code, 409)
