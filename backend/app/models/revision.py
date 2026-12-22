"""Persistent snapshots and a shared undo/redo cursor for marina data."""
from sqlalchemy import Column, Integer, String, DateTime, JSON
from sqlalchemy.sql import func
from ..core.database import Base


class Revision(Base):
    __tablename__ = 'marina_revisions'
    id = Column(Integer, primary_key=True, autoincrement=True)
    parent_id = Column(Integer, nullable=True)
    label = Column(String(255), nullable=False)
    actor = Column(String(255), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    snapshot = Column(JSON, nullable=False)
    changes = Column(JSON, nullable=False)


class HistoryState(Base):
    __tablename__ = 'marina_history_state'
    id = Column(Integer, primary_key=True)
    current_id = Column(Integer, nullable=True)
    redo_ids = Column(JSON, nullable=False, default=list)
    version = Column(Integer, nullable=False, default=0)
