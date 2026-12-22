"""Atomic marina snapshots. Users, credentials and image file bytes are never restored."""
from datetime import datetime, time, timedelta
from functools import wraps
from sqlalchemy import DateTime, String, cast, func, or_, and_, delete, insert, select, update
from sqlalchemy.orm import defer
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.dialects.postgresql import insert as pg_insert
from fastapi import HTTPException
from ..models import Map, BoatPosition, BoatListing
from ..models.revision import Revision, HistoryState

TABLES = [('maps', Map), ('positions', BoatPosition), ('boats', BoatListing)]


def snapshot(db):
    result = {}
    for name, model in TABLES:
        result[name] = [
            {key: value.isoformat() if isinstance(value, datetime) else value for key, value in row.items()}
            for row in db.execute(select(model.__table__).order_by(model.id)).mappings()
        ]
    return result


def changes_between(before, after):
    changes = []
    for name, _ in TABLES:
        old = {row['id']: row for row in before[name]}
        new = {row['id']: row for row in after[name]}
        for id in sorted(old.keys() | new.keys()):
            a, b = old.get(id), new.get(id)
            fields = {key: {'before': a.get(key) if a else None, 'after': b.get(key) if b else None}
                      for key in (a or b) if key not in ('created_at', 'updated_at')
                      and (a is None or b is None or a.get(key) != b.get(key))}
            if fields:
                changes.append({'entity': name, 'id': id, 'action': 'added' if a is None else 'removed' if b is None else 'updated', 'fields': fields})
    return changes


def lock_state(db):
    # The singleton UPDATE serializes writes, including across worker processes.
    dialect = db.get_bind().dialect.name
    constructor = sqlite_insert if dialect == 'sqlite' else pg_insert
    db.execute(constructor(HistoryState).values(id=1, version=0, redo_ids=[]).on_conflict_do_nothing(index_elements=['id']))
    db.execute(update(HistoryState).where(HistoryState.id == 1).values(version=HistoryState.version + 1))
    state = db.get(HistoryState, 1, populate_existing=True)
    if state.current_id is None:
        initial = Revision(label='Initial marina state', actor=db.info.get('actor'), snapshot=snapshot(db), changes=[])
        db.add(initial)
        db.flush()
        state.current_id = initial.id
        db.flush()
    return state


def add_revision(db, state, before, after, label, force=False):
    changes = changes_between(before, after)
    if not changes and not force:
        return
    revision = Revision(parent_id=state.current_id, label=label, actor=db.info.get('actor'), snapshot=after, changes=changes)
    db.add(revision)
    db.flush()
    state.current_id = revision.id
    state.redo_ids = []


def recorded(label):
    """Wrap a service mutation; the data and revision commit together or neither does."""
    def decorate(operation):
        @wraps(operation)
        def run(db, *args, **kwargs):
            try:
                state = lock_state(db)
                before = snapshot(db)
                current = db.get(Revision, state.current_id)
                add_revision(db, state, current.snapshot, before, 'Imported changes made outside the app')
                result = operation(db, *args, **kwargs)
                db.flush()
                add_revision(db, state, before, snapshot(db), label)
                db.commit()
                return result
            except Exception:
                db.rollback()
                raise
        return run
    return decorate


def restore_snapshot(db, data):
    # Delete children first, then insert parents first; preserves identifiers and assignments.
    for _, model in reversed(TABLES):
        db.execute(delete(model.__table__))
    for name, model in TABLES:
        rows = []
        for saved in data[name]:
            row = dict(saved)
            for column in model.__table__.columns:
                if isinstance(column.type, DateTime) and row.get(column.name):
                    row[column.name] = datetime.fromisoformat(row[column.name])
            rows.append(row)
        if rows:
            db.execute(insert(model.__table__), rows)
    db.expire_all()


def navigate(db, action, expected_version, revision_id=None):
    try:
        state = lock_state(db)
        if state.version - 1 != expected_version:
            raise HTTPException(409, 'The marina changed. Refresh history before trying again.')
        current = db.get(Revision, state.current_id)
        if changes_between(current.snapshot, snapshot(db)):
            raise HTTPException(409, 'Marina data changed outside history. Make an app edit before restoring.')
        if action == 'undo':
            if current.parent_id is None:
                raise HTTPException(409, 'Nothing to undo.')
            target = db.get(Revision, current.parent_id)
            state.redo_ids = [*state.redo_ids, current.id]
        elif action == 'redo':
            if not state.redo_ids:
                raise HTTPException(409, 'Nothing to redo.')
            target = db.get(Revision, state.redo_ids[-1])
            state.redo_ids = state.redo_ids[:-1]
        else:
            target = db.get(Revision, revision_id)
            if target is None:
                raise HTTPException(404, 'Revision not found.')
        before = snapshot(db)
        # Flush cursor changes before expiring ORM objects during restore.
        db.flush()
        restore_snapshot(db, target.snapshot)
        if action == 'restore':
            add_revision(db, state, before, snapshot(db), f'Restored revision #{target.id}', force=True)
        else:
            state.current_id = target.id
        db.commit()
    except Exception:
        db.rollback()
        raise


def revision_maps(revision, before):
    """Resolve affected maps from historical snapshots, including removed assignments."""
    names = {}
    for data in (before or {}, revision.snapshot):
        maps = {row['id']: row for row in data.get('maps', [])}
        positions = {row['id']: row for row in data.get('positions', [])}
        boats = {row['id']: row for row in data.get('boats', [])}
        for change in revision.changes:
            map_id = None
            if change.get('entity') == 'maps':
                map_id = change['id']
            elif change.get('entity') == 'positions':
                map_id = positions.get(change['id'], {}).get('map_id')
            elif change.get('entity') == 'boats':
                position_id = boats.get(change['id'], {}).get('position_id')
                map_id = positions.get(position_id, {}).get('map_id')
            if map_id in maps:
                names[map_id] = maps[map_id]['name']
        if not revision.changes:  # Initial state includes every map in its snapshot.
            names.update({id: row['name'] for id, row in maps.items()})
    return [{'id': id, 'name': names[id]} for id in sorted(names)]


def status(db, limit=10, before_id=None, search="", date_from=None, date_to=None, sort="newest"):
    if date_from and date_to and date_from > date_to:
        raise HTTPException(422, "Start date must be on or before end date.")
    state = db.get(HistoryState, 1, populate_existing=True)
    parent_id = db.scalar(select(Revision.parent_id).where(Revision.id == state.current_id)) if state and state.current_id else None
    # SQLite defaults omit fractional seconds; normalize for reliable timestamp ties.
    timestamp = (lambda value: func.julianday(value)) if db.get_bind().dialect.name == 'sqlite' else (lambda value: value)
    created = timestamp(Revision.created_at)
    ascending = sort == 'oldest'
    order = (created.asc(), Revision.id.asc()) if ascending else (created.desc(), Revision.id.desc())
    query = select(Revision).options(defer(Revision.snapshot)).order_by(*order).limit(limit + 1)
    if search.strip():
        term = search.strip().replace('\\', '\\\\').replace('%', '\\%').replace('_', '\\_')
        pattern = f'%{term}%'
        query = query.where(or_(Revision.label.ilike(pattern, escape='\\'), Revision.actor.ilike(pattern, escape='\\'), cast(Revision.changes, String).ilike(pattern, escape='\\')))
    if date_from:
        query = query.where(created >= timestamp(datetime.combine(date_from, time.min)))
    if date_to:
        # Exclusive next-day boundary includes the entire selected UTC end date.
        if date_to.year < 9999:
            query = query.where(created < timestamp(datetime.combine(date_to + timedelta(days=1), time.min)))
        else:
            query = query.where(created <= timestamp(datetime.combine(date_to, time.max)))
    if before_id:
        cursor = db.get(Revision, before_id)
        if cursor is None:
            raise HTTPException(404, 'Revision cursor not found.')
        if ascending:
            query = query.where(or_(created > timestamp(cursor.created_at), and_(created == timestamp(cursor.created_at), Revision.id > cursor.id)))
        else:
            query = query.where(or_(created < timestamp(cursor.created_at), and_(created == timestamp(cursor.created_at), Revision.id < cursor.id)))
    rows = list(db.scalars(query))
    page = rows[:limit]
    ids = {id for row in page for id in (row.id, row.parent_id) if id is not None}
    snapshots = dict(db.execute(select(Revision.id, Revision.snapshot).where(Revision.id.in_(ids))).all())
    contexts = {}
    for row in page:
        # Populate the deferred field from the batch read, avoiding one query per revision.
        from sqlalchemy.orm.attributes import set_committed_value
        set_committed_value(row, 'snapshot', snapshots[row.id])
        contexts[row.id] = revision_maps(row, snapshots.get(row.parent_id))
    return {
        'version': state.version if state else 0,
        'current_id': state.current_id if state else None,
        'can_undo': parent_id is not None,
        'can_redo': bool(state and state.redo_ids),
        'next_before': rows[limit - 1].id if len(rows) > limit else None,
        'revisions': [{'id': r.id, 'parent_id': r.parent_id, 'label': r.label,
                       'actor': r.actor, 'created_at': r.created_at, 'changes': r.changes, 'maps': contexts[r.id]} for r in rows[:limit]],
    }


def update_note(db, revision_id, note, expected_note):
    """Edit revision metadata without changing snapshots or the undo/redo cursor."""
    note = note.strip()
    if not note or len(note) > 255:
        raise HTTPException(422, 'Enter a note between 1 and 255 characters.')
    try:
        result = db.execute(update(Revision).where(
            Revision.id == revision_id, Revision.label == expected_note
        ).values(label=note))
        if result.rowcount != 1:
            exists = db.scalar(select(Revision.id).where(Revision.id == revision_id))
            raise HTTPException(409 if exists else 404,
                                'This note was edited elsewhere. Reload it before saving.' if exists else 'Revision not found.')
        db.commit()
        return {'id': revision_id, 'label': note}
    except Exception:
        db.rollback()
        raise
