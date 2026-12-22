-- =============================================================================
-- Migration 0017: spending labels (AGENTS.md §6.18)
-- =============================================================================
-- labels          a user's marks, such as "Unnecessary". AUTOINCREMENT: ids are
--                 never reused, so undo records can name a label by id alone.
-- expense_labels  only positive expenses carry rows; a linked refund inherits
--                 its original's (see labelled_expenses).
-- labelled_expenses  each labelled expense and the refunds linked to it. Every
--                 label total reads this view.
-- =============================================================================

CREATE TABLE labels (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id    INTEGER NOT NULL,
    name       TEXT    NOT NULL COLLATE NOCASE CHECK (length(trim(name)) > 0),
    created_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    updated_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE,
    UNIQUE (user_id, name),
    UNIQUE (id, user_id)
) STRICT;

CREATE UNIQUE INDEX expenses_id_user ON expenses (id, user_id);

CREATE TABLE expense_labels (
    expense_id INTEGER NOT NULL,
    label_id   INTEGER NOT NULL,
    user_id    INTEGER NOT NULL,
    PRIMARY KEY (expense_id, label_id),
    FOREIGN KEY (expense_id, user_id) REFERENCES expenses (id, user_id) ON DELETE CASCADE,
    FOREIGN KEY (label_id, user_id) REFERENCES labels (id, user_id) ON DELETE CASCADE
) STRICT;

CREATE INDEX expense_labels_label ON expense_labels (label_id);

-- An expense edited into a refund loses its own labels.
CREATE TRIGGER expense_labels_not_on_refunds
AFTER UPDATE OF amount_cents ON expenses WHEN NEW.amount_cents < 0
BEGIN
    DELETE FROM expense_labels WHERE expense_id = NEW.id;
END;

CREATE VIEW labelled_expenses AS
    SELECT l.label_id, e.id, e.user_id, e.category_id, e.occurred_on, e.amount_cents
      FROM expense_labels l JOIN expenses e ON e.id = l.expense_id AND e.user_id = l.user_id
    UNION ALL
    SELECT l.label_id, r.id, r.user_id, r.category_id, r.occurred_on, r.amount_cents
      FROM expense_labels l JOIN expenses r ON r.refunded_expense_id = l.expense_id AND r.user_id = l.user_id;

CREATE TRIGGER users_seed_label
AFTER INSERT ON users
BEGIN
    INSERT INTO labels (user_id, name) VALUES (NEW.id, 'Unnecessary');
END;

INSERT INTO labels (user_id, name) SELECT id, 'Unnecessary' FROM users;
