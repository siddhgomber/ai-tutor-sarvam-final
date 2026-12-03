"""A line can carry its own words of praise; quiet mode (typing) is on for new learners

Revision ID: 0007
Revises: 0006
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0007"
down_revision: str | None = "0006"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table("turns", schema=None) as batch_op:
        batch_op.add_column(sa.Column("praise", sa.Text(), nullable=True))
    with op.batch_alter_table("learners", schema=None) as batch_op:
        batch_op.alter_column("quiet_mode", existing_type=sa.Boolean(), server_default=sa.true())


def downgrade() -> None:
    with op.batch_alter_table("learners", schema=None) as batch_op:
        batch_op.alter_column("quiet_mode", existing_type=sa.Boolean(), server_default=None)
    with op.batch_alter_table("turns", schema=None) as batch_op:
        batch_op.drop_column("praise")
