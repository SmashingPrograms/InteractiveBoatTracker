"""Add persistent marina revisions and undo/redo cursor.

Revision ID: ab71d902e643
Revises: 656a4c7853b1
"""
from alembic import op
import sqlalchemy as sa

revision = 'ab71d902e643'
down_revision = '656a4c7853b1'
branch_labels = None
depends_on = None


def upgrade():
    # Local app startup also creates missing tables; tolerate that path.
    bind = op.get_bind()
    if not sa.inspect(bind).has_table('marina_revisions'):
        op.create_table('marina_revisions',
            sa.Column('id', sa.Integer(), primary_key=True, autoincrement=True),
            sa.Column('parent_id', sa.Integer(), nullable=True),
            sa.Column('label', sa.String(255), nullable=False),
            sa.Column('actor', sa.String(255), nullable=True),
            sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
            sa.Column('snapshot', sa.JSON(), nullable=False),
            sa.Column('changes', sa.JSON(), nullable=False))
    if not sa.inspect(bind).has_table('marina_history_state'):
        op.create_table('marina_history_state',
            sa.Column('id', sa.Integer(), primary_key=True),
            sa.Column('current_id', sa.Integer(), nullable=True),
            sa.Column('redo_ids', sa.JSON(), nullable=False),
            sa.Column('version', sa.Integer(), nullable=False))


def downgrade():
    op.drop_table('marina_history_state')
    op.drop_table('marina_revisions')
