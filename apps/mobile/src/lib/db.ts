import type { SetOp, StoredSet } from "@barpath/core";
import { openDatabaseSync } from "expo-sqlite";

// On-device database: the source of truth while training. Calls are synchronous (JSI), so a
// saved set is on disk before the tap handler returns.

const db = openDatabaseSync("barpath.db");

/** Append-only. The array index + 1 is the schema version kept in PRAGMA user_version. */
const MIGRATIONS = [
  `create table workout_set (
     id text primary key,
     owner text not null,
     exercise_id text not null,
     weight real not null,
     reps integer not null,
     rpe real,
     performed_at text not null
   );
   create index workout_set_owner_time on workout_set (owner, performed_at);
   create table outbox (
     seq integer primary key autoincrement,
     owner text not null,
     set_id text not null,
     op text not null,
     unique (owner, set_id)
   );`,
];

db.execSync("pragma journal_mode = wal;");
const version = db.getFirstSync<{ user_version: number }>("pragma user_version")?.user_version ?? 0;
for (let v = version; v < MIGRATIONS.length; v++) {
  db.withTransactionSync(() => {
    db.execSync(MIGRATIONS[v]!);
    db.execSync(`pragma user_version = ${v + 1}`);
  });
}

interface SetRecord {
  id: string;
  exercise_id: string;
  weight: number;
  reps: number;
  rpe: number | null;
  performed_at: string;
}

const fromRecord = (r: SetRecord): StoredSet => ({
  id: r.id,
  exerciseId: r.exercise_id,
  weight: r.weight,
  reps: r.reps,
  rpe: r.rpe ?? undefined,
  at: r.performed_at,
});

function insertSet(owner: string, s: StoredSet) {
  db.runSync(
    "insert or replace into workout_set (id, owner, exercise_id, weight, reps, rpe, performed_at) values (?, ?, ?, ?, ?, ?, ?)",
    s.id, owner, s.exerciseId, s.weight, s.reps, s.rpe ?? null, s.at,
  );
}

export function loadSets(owner: string): StoredSet[] {
  return db
    .getAllSync<SetRecord>("select * from workout_set where owner = ? order by performed_at", owner)
    .map(fromRecord);
}

/** Apply a local change and queue it for the server in one transaction. */
export function applyLocal(owner: string, op: SetOp) {
  db.withTransactionSync(() => {
    if (op.kind === "upsert") insertSet(owner, op.set);
    else db.runSync("delete from workout_set where id = ? and owner = ?", op.id, owner);
    // Replacing gives the op a new seq, so a flush already in flight won't drop it.
    db.runSync(
      "insert or replace into outbox (owner, set_id, op) values (?, ?, ?)",
      owner, op.kind === "upsert" ? op.set.id : op.id, JSON.stringify(op),
    );
  });
}

export interface QueuedOp {
  seq: number;
  op: SetOp;
}

export function loadOutbox(owner: string, limit = 500): QueuedOp[] {
  return db
    .getAllSync<{ seq: number; op: string }>("select seq, op from outbox where owner = ? order by seq limit ?", owner, limit)
    .map((r) => ({ seq: r.seq, op: JSON.parse(r.op) as SetOp }));
}

export function dropSent(seqs: number[]) {
  if (!seqs.length) return;
  db.runSync(`delete from outbox where seq in (${seqs.map(() => "?").join(",")})`, ...seqs);
}

/** Replace the owner's sets with a merged server snapshot. */
export function replaceSets(owner: string, sets: StoredSet[]) {
  db.withTransactionSync(() => {
    db.runSync("delete from workout_set where owner = ?", owner);
    for (const s of sets) insertSet(owner, s);
  });
}
