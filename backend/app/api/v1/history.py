from typing import Literal
from datetime import date
from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from ...core.database import get_db
from ...services import history
from ..deps import get_current_user

router = APIRouter(dependencies=[Depends(get_current_user)])


class HistoryAction(BaseModel):
    expected_version: int = Field(ge=0)
    revision_id: int | None = Field(default=None, gt=0)


@router.get('/')
def list_history(
    db: Session = Depends(get_db), limit: int = Query(10, ge=1, le=100),
    before_id: int | None = Query(None, gt=0),
    search: str = Query('', max_length=255),
    date_from: date | None = None, date_to: date | None = None,
    sort: Literal['newest', 'oldest'] = 'newest',
):
    return history.status(db, limit, before_id, search, date_from, date_to, sort)


@router.post('/{action}')
def change_history(action: Literal['undo', 'redo', 'restore'], request: HistoryAction, db: Session = Depends(get_db)):
    history.navigate(db, action, request.expected_version, request.revision_id)
    return history.status(db)


class RevisionNote(BaseModel):
    note: str = Field(min_length=1, max_length=255)
    expected_note: str = Field(max_length=255)


@router.put('/{revision_id}/note')
def update_revision_note(revision_id: int, request: RevisionNote, db: Session = Depends(get_db)):
    return history.update_note(db, revision_id, request.note, request.expected_note)
