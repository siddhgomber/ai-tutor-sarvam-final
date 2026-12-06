"""The English score: the onboarding test, her score and every change to it

Revision ID: 0012
Revises: 0011
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

import ai_tutor.db

revision: str = "0012"
down_revision: str | None = "0011"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

TS = ai_tutor.db.UTCDateTime(timezone=True)


def upgrade() -> None:
    with op.batch_alter_table("learners") as batch_op:
        batch_op.add_column(sa.Column("english_score", sa.Integer(), nullable=True))
        batch_op.add_column(sa.Column("start_score", sa.Integer(), nullable=True))
    op.create_table(
        "english_tests",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("learner_id", sa.Integer(), sa.ForeignKey("learners.id", ondelete="CASCADE"), nullable=False),
        sa.Column("items", sa.JSON(), nullable=False),
        sa.Column("completed", sa.Boolean(), nullable=False),
        sa.Column("score", sa.Integer(), nullable=True),
        sa.Column("started_at", TS, nullable=False),
        sa.Column("completed_at", TS, nullable=True),
    )
    op.create_index("ix_english_tests_learner_id", "english_tests", ["learner_id"])
    op.create_table(
        "score_changes",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("learner_id", sa.Integer(), sa.ForeignKey("learners.id", ondelete="CASCADE"), nullable=False),
        sa.Column("kind", sa.String(12), nullable=False),
        sa.Column("run_id", sa.Integer(), sa.ForeignKey("runs.id", ondelete="SET NULL"), nullable=True),
        sa.Column("moment_id", sa.String(64), nullable=True),
        sa.Column("before", sa.Integer(), nullable=True),
        sa.Column("after", sa.Integer(), nullable=False),
        sa.Column("performance", sa.Float(), nullable=True),
        sa.Column("expected", sa.Float(), nullable=True),
        sa.Column("created_at", TS, nullable=False),
        sa.UniqueConstraint("run_id", name="uq_score_changes_run_id"),
    )
    op.create_index("ix_score_changes_learner_id", "score_changes", ["learner_id"])
    op.create_index("ix_score_changes_created_at", "score_changes", ["created_at"])


def downgrade() -> None:
    op.drop_index("ix_score_changes_created_at", "score_changes")
    op.drop_index("ix_score_changes_learner_id", "score_changes")
    op.drop_table("score_changes")
    op.drop_index("ix_english_tests_learner_id", "english_tests")
    op.drop_table("english_tests")
    with op.batch_alter_table("learners") as batch_op:
        batch_op.drop_column("start_score")
        batch_op.drop_column("english_score")
