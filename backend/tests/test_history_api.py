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

    def test_notes_persist_without_changing_history_and_reject_stale_edits(self):
        self.request('POST', '/boats/', json={'index': 1, 'customer_name': 'Demo'})
        before = self.request('GET', '/history/')
        revision = before['revisions'][0]
        path = f'/history/{revision["id"]}/note'
        payload = {'note': '  Spring layout ready  ', 'expected_note': revision['label']}
        self.assertIn(self.client.put('/api/v1' + path, json=payload).status_code, (401, 403))
        saved = self.request('PUT', path, json=payload)
        self.assertEqual(saved['label'], 'Spring layout ready')
        after = self.request('GET', '/history/')
        self.assertEqual(after['revisions'][0]['label'], 'Spring layout ready')
        for key in ('version', 'current_id', 'can_undo', 'can_redo'):
            self.assertEqual(after[key], before[key])
        self.assertEqual(len(after['revisions']), len(before['revisions']))
        self.assertEqual(self.client.put('/api/v1' + path, headers=self.headers, json=payload).status_code, 409)
        for note in ('   ', 'x' * 256):
            invalid = self.client.put('/api/v1' + path, headers=self.headers, json={'note': note, 'expected_note': saved['label']})
            self.assertEqual(invalid.status_code, 422)
        self.request('POST', '/history/undo', json={'expected_version': after['version']})
        self.assertEqual(self.request('GET', '/history/')['revisions'][0]['label'], 'Spring layout ready')
        missing = self.client.put('/api/v1/history/999999/note', headers=self.headers, json={'note': 'Missing', 'expected_note': ''})
        self.assertEqual(missing.status_code, 404)

    def test_history_filters_sorting_and_ten_item_pages(self):
        from datetime import datetime
        from app.models.revision import Revision
        with Session(self.engine) as db:
            for index in range(23):
                db.add(Revision(label='Spring 100%' if index == 0 else 'Spring layout' if index % 2 == 0 else 'Winter layout',
                                actor='planner@example.com', created_at=datetime(2026, 1, 1 if index < 11 else 2, 12),
                                snapshot={}, changes=[{'name': 'Horizon'}]))
            db.commit()
        for sort in ('newest', 'oldest'):
            first = self.request('GET', '/history/', params={'sort': sort})
            second = self.request('GET', '/history/', params={'sort': sort, 'before_id': first['next_before']})
            third = self.request('GET', '/history/', params={'sort': sort, 'before_id': second['next_before']})
            self.assertEqual([len(page['revisions']) for page in (first, second, third)], [10, 10, 3])
            self.assertIsNone(third['next_before'])
            ids = [r['id'] for page in (first, second, third) for r in page['revisions']]
            self.assertEqual(ids, sorted(set(ids), reverse=sort == 'newest'))
        filtered = self.request('GET', '/history/', params={'date_from': '2026-01-02', 'date_to': '2026-01-02', 'search': 'SPRING', 'sort': 'oldest'})
        self.assertEqual(len(filtered['revisions']), 6)
        self.assertIsNone(filtered['next_before'])
        self.assertEqual(len(self.request('GET', '/history/', params={'search': '100%'})['revisions']), 1)
        self.assertEqual(len(self.request('GET', '/history/', params={'search': 'horizon'})['revisions']), 10)
        self.assertEqual(len(self.request('GET', '/history/', params={'search': 'planner@example.com'})['revisions']), 10)
        self.assertEqual(self.request('GET', '/history/', params={'search': 'does-not-exist'})['revisions'], [])
        invalid = self.client.get('/api/v1/history/', headers=self.headers, params={'date_from': '2026-01-03', 'date_to': '2026-01-01'})
        self.assertEqual(invalid.status_code, 422)
