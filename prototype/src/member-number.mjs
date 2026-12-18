// Stable human-facing numbers only. Sessions, URLs and authorization retain opaque keys.
export const memberSchema = `
  CREATE TABLE IF NOT EXISTS member_numbers (
    uid INTEGER PRIMARY KEY AUTOINCREMENT,
    account TEXT NOT NULL UNIQUE REFERENCES accounts(id) ON DELETE CASCADE
  ) STRICT;
  CREATE TRIGGER IF NOT EXISTS number_new_member AFTER INSERT ON accounts BEGIN
    INSERT INTO member_numbers(account) VALUES(new.id);
  END;
`
export function ensureMemberNumbers(db) {
  db.exec('BEGIN IMMEDIATE')
  try {
    db.exec(memberSchema)
    db.exec(`INSERT INTO member_numbers(account)
      SELECT a.id FROM accounts a LEFT JOIN member_numbers m ON m.account=a.id
      WHERE m.uid IS NULL ORDER BY a.rowid`)
    db.exec('COMMIT')
  } catch(error) {
    if(db.isTransaction)db.exec('ROLLBACK')
    throw error
  }
}
