"""Initial schema.

Revision ID: 0001
Revises:
"""

import sqlalchemy as sa
from alembic import op

from brecha.db import UTCDateTime

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "decisions",
        sa.Column("case_id", sa.String(32), primary_key=True),
        sa.Column("status", sa.String(16), nullable=False),
        sa.Column("justification", sa.Text, nullable=False),
        sa.Column("author_role", sa.String(32)),
        sa.Column("created_at", UTCDateTime, nullable=False),
        sa.Column("updated_at", UTCDateTime, nullable=False),
    )
    op.create_table(
        "decision_log",
        sa.Column("id", sa.Integer, primary_key=True, autoincrement=True),
        sa.Column("case_id", sa.String(32), nullable=False),
        sa.Column("stage", sa.String(24), nullable=False),
        sa.Column("actor_role", sa.String(32)),
        sa.Column("what", sa.String(300), nullable=False),
        sa.Column("why", sa.Text, nullable=False),
        sa.Column("created_at", UTCDateTime, nullable=False),
    )
    op.create_index("ix_decision_log_case_id", "decision_log", ["case_id", "id"])
    op.create_table(
        "actions",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("case_id", sa.String(32), nullable=False),
        sa.Column("title", sa.String(300), nullable=False),
        sa.Column("owner_role", sa.String(32), nullable=False),
        sa.Column("state", sa.String(16), nullable=False),
        sa.Column("due_date", sa.Date),
        sa.Column("notes", sa.Text, nullable=False),
        sa.Column("kpi_id", sa.String(48)),
        sa.Column("origin", sa.String(16), nullable=False),
        sa.Column("created_at", UTCDateTime, nullable=False),
        sa.Column("updated_at", UTCDateTime, nullable=False),
    )
    op.create_index("ix_actions_case_id", "actions", ["case_id"])
    op.create_table(
        "interventions",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("case_id", sa.String(32), nullable=False),
        sa.Column("owner_role", sa.String(32), nullable=False),
        sa.Column("reduction_pct", sa.Float),
        sa.Column("target", sa.String(200), nullable=False),
        sa.Column("pilot_conditions", sa.Text, nullable=False),
        sa.Column("free_text", sa.Text, nullable=False),
        sa.Column("window_start", sa.Date),
        sa.Column("window_end", sa.Date),
        sa.Column("created_at", UTCDateTime, nullable=False),
        sa.Column("updated_at", UTCDateTime, nullable=False),
    )
    op.create_index("ix_interventions_case_id", "interventions", ["case_id"])
    op.create_table(
        "verifications",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("case_id", sa.String(32), nullable=False),
        sa.Column("kpi_id", sa.String(48), nullable=False),
        sa.Column("author_role", sa.String(32), nullable=False),
        sa.Column("baseline_from", sa.Date, nullable=False),
        sa.Column("baseline_to", sa.Date, nullable=False),
        sa.Column("new_from", sa.Date, nullable=False),
        sa.Column("new_to", sa.Date, nullable=False),
        sa.Column("baseline_n", sa.Integer, nullable=False),
        sa.Column("new_n", sa.Integer, nullable=False),
        sa.Column("baseline_clusters", sa.Integer, nullable=False),
        sa.Column("new_clusters", sa.Integer, nullable=False),
        sa.Column("effect", sa.Float),
        sa.Column("ci_low", sa.Float),
        sa.Column("ci_high", sa.Float),
        sa.Column("unit", sa.String(24), nullable=False),
        sa.Column("verdict", sa.String(40), nullable=False),
        sa.Column("checks", sa.JSON, nullable=False),
        sa.Column("notes", sa.Text, nullable=False),
        sa.Column("created_at", UTCDateTime, nullable=False),
    )
    op.create_index("ix_verifications_case_id", "verifications", ["case_id"])
    op.create_table(
        "learning",
        sa.Column("case_id", sa.String(32), primary_key=True),
        sa.Column("outcome", sa.String(16), nullable=False),
        sa.Column("rationale", sa.Text, nullable=False),
        sa.Column("author_role", sa.String(32), nullable=False),
        sa.Column("created_at", UTCDateTime, nullable=False),
        sa.Column("updated_at", UTCDateTime, nullable=False),
    )
    op.create_table(
        "meta",
        sa.Column("key", sa.String(64), primary_key=True),
        sa.Column("value", sa.String(200), nullable=False),
        sa.Column("flag", sa.Boolean, nullable=False),
    )

    # Defense in depth for the append-only audit log: the database itself refuses
    # row updates and deletes (the admin reset uses TRUNCATE, which is not a row op).
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        op.execute(
            """
            CREATE FUNCTION decision_log_append_only() RETURNS trigger AS $$
            BEGIN
                RAISE EXCEPTION 'decision_log is append-only';
            END;
            $$ LANGUAGE plpgsql
            """
        )
        op.execute(
            """
            CREATE TRIGGER decision_log_no_mutation
            BEFORE UPDATE OR DELETE ON decision_log
            FOR EACH ROW EXECUTE FUNCTION decision_log_append_only()
            """
        )


def downgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        op.execute("DROP TRIGGER IF EXISTS decision_log_no_mutation ON decision_log")
        op.execute("DROP FUNCTION IF EXISTS decision_log_append_only()")
    for t in (
        "meta",
        "learning",
        "verifications",
        "interventions",
        "actions",
        "decision_log",
        "decisions",
    ):
        op.drop_table(t)
