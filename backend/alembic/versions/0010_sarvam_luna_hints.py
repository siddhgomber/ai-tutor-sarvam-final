"""Sarvam + GPT-6 Luna stack: RESPONSELEVEL, hints and retries per line, resendable replies

Revision ID: 0010
Revises: 0009
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0010"
down_revision: str | None = "0009"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table("runs") as batch_op:
        batch_op.add_column(sa.Column("response_level", sa.Integer(), nullable=False, server_default="5"))
        batch_op.add_column(sa.Column("hints_used", sa.Integer(), nullable=False, server_default="0"))
        batch_op.add_column(sa.Column("answer_shown", sa.Boolean(), nullable=False, server_default=sa.false()))
        batch_op.add_column(sa.Column("redirects", sa.Integer(), nullable=False, server_default="0"))
        batch_op.add_column(sa.Column("last_reply_id", sa.String(length=64), nullable=True))
        batch_op.add_column(sa.Column("last_result", sa.JSON(), nullable=True))
    with op.batch_alter_table("replies") as batch_op:
        batch_op.add_column(sa.Column("reply_id", sa.String(length=64), nullable=True))
        batch_op.add_column(sa.Column("outcome", sa.String(length=12), nullable=True))
        batch_op.add_column(sa.Column("hints", sa.JSON(), nullable=True))
        batch_op.add_column(sa.Column("answer", sa.Text(), nullable=True))
        batch_op.add_column(sa.Column("spoken", sa.Text(), nullable=True))
        batch_op.add_column(sa.Column("follow_up", sa.Text(), nullable=True))
        batch_op.add_column(sa.Column("level", sa.Integer(), nullable=True))
        batch_op.create_unique_constraint("uq_replies_run_reply_id", ["run_id", "reply_id"])


def downgrade() -> None:
    with op.batch_alter_table("replies") as batch_op:
        batch_op.drop_constraint("uq_replies_run_reply_id", type_="unique")
        for column in ("level", "follow_up", "spoken", "answer", "hints", "outcome", "reply_id"):
            batch_op.drop_column(column)
    with op.batch_alter_table("runs") as batch_op:
        for column in ("last_result", "last_reply_id", "redirects", "answer_shown", "hints_used", "response_level"):
            batch_op.drop_column(column)
