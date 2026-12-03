"""The phrasebook is gone (the app no longer saves lines)

Revision ID: 0008
Revises: 0007
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

import ai_tutor.db

revision: str = "0008"
down_revision: str | None = "0007"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table("phrasebook", schema=None) as batch_op:
        batch_op.drop_index(batch_op.f("ix_phrasebook_learner_id"))
    op.drop_table("phrasebook")


def downgrade() -> None:
    op.create_table(
        "phrasebook",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("learner_id", sa.Integer(), nullable=False),
        sa.Column("text", sa.String(length=400), nullable=False),
        sa.Column("source", sa.String(length=10), nullable=False),
        sa.Column("moment_id", sa.String(length=64), nullable=True),
        sa.Column("created_at", ai_tutor.db.UTCDateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["learner_id"], ["learners.id"], name=op.f("fk_phrasebook_learner_id_learners"), ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_phrasebook")),
        sa.UniqueConstraint("learner_id", "text", name=op.f("uq_phrasebook_learner_id")),
    )
    with op.batch_alter_table("phrasebook", schema=None) as batch_op:
        batch_op.create_index(batch_op.f("ix_phrasebook_learner_id"), ["learner_id"], unique=False)
