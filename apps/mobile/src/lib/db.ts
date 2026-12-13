import type { SetKind, SetOp, StoredSet } from "@barpath/core";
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
  `create table plan (
     id text primary key,
     owner text not null,
     data text not null,
     dirty integer not null default 0,
     deleted integer not null default 0
   );
   create index plan_owner on plan (owner);`,
  `alter table workout_set add column workout_id text;
   create table workout (
     id text primary key,
     owner text not null,
     data text not null,
     dirty integer not null default 0,
     deleted integer not null default 0
   );
   create index workout_owner on workout (owner);`,
  `alter table workout_set add column kind text;`,
  // Notes are keyed by exercise id, which repeats across accounts on one phone.
  `create table exercise_note (
     id text not null,
     owner text not null,
     data text not null,
     dirty integer not null default 0,
     deleted integer not null default 0,
     primary key (owner, id)
   );`,
  // PR details; plates are a JSON array per side.
  `alter table workout_set add column bodyweight real;
   alter table workout_set add column video_url text;
   alter table workout_set add column plates text;`,
  // Device-wide look preferences (black plates).
  `create table pref (key text primary key, value text not null);`,
  // Target vs. actual, and skipped sets.
  `alter table workout_set add column target_weight real;
   alter table workout_set add column target_reps integer;
   alter table workout_set add column target_rir real;
   alter table workout_set add column skipped integer not null default 0;`,
  `create table gym (
     id text primary key,
     owner text not null,
     data text not null,
     dirty integer not null default 0,
     deleted integer not null default 0
   );
   create index gym_owner on gym (owner);`,
  // Keyed by exercise id, which repeats across accounts on one phone.
  `create table exercise_pref (
     id text not null,
     owner text not null,
     data text not null,
     dirty integer not null default 0,
     deleted integer not null default 0,
     primary key (owner, id)
   );`,
  // Ops the server refused for good: kept for a later try, but left out of flushes.
  `alter table outbox add column parked integer not null default 0;`,
  `create table session_feedback (
     id text primary key,
     owner text not null,
     data text not null,
     dirty integer not null default 0,
     deleted integer not null default 0
   );
   create index session_feedback_owner on session_feedback (owner);`,
  `create table checkin (
     id text primary key,
     owner text not null,
     data text not null,
     dirty integer not null default 0,
     deleted integer not null default 0
   );
   create index checkin_owner on checkin (owner);`,
];

db.execSync("pragma journal_mode = wal;");
const version = db.getFirstSync<{ user_version: number }>("pragma user_version")?.user_version ?? 0;
for (let v = version; v < MIGRATIONS.length; v++) {
  db.withTransactionSync(() => {
    db.execSync(MIGRATIONS[v]!);
    db.execSync(`pragma user_version = ${v + 1}`);
  });
}

// A parked op gets another chance after an app update or restart.
db.runSync("update outbox set parked = 0 where parked = 1");

interface SetRecord {
  id: string;
  exercise_id: string;
  weight: number;
  reps: number;
  rpe: number | null;
  performed_at: string;
  workout_id: string | null;
  kind: SetKind | null;
  bodyweight: number | null;
  video_url: string | null;
  plates: string | null;
  target_weight: number | null;
  target_reps: number | null;
  target_rir: number | null;
  skipped: number;
}

const fromRecord = (r: SetRecord): StoredSet => ({
  id: r.id,
  exerciseId: r.exercise_id,
  weight: r.weight,
  reps: r.reps,
  rpe: r.rpe ?? undefined,
  at: r.performed_at,
  ...(r.workout_id ? { workoutId: r.workout_id } : {}),
  ...(r.kind ? { kind: r.kind } : {}),
  ...(r.bodyweight === null ? {} : { bodyweight: r.bodyweight }),
  ...(r.video_url ? { videoUrl: r.video_url } : {}),
  ...(r.plates ? { plates: JSON.parse(r.plates) as number[] } : {}),
  ...(r.target_weight !== null || r.target_reps !== null || r.target_rir !== null
    ? {
        target: {
          ...(r.target_weight === null ? {} : { weight: r.target_weight }),
          ...(r.target_reps === null ? {} : { reps: r.target_reps }),
          ...(r.target_rir === null ? {} : { rir: r.target_rir }),
        },
      }
    : {}),
  ...(r.skipped ? { skipped: true } : {}),
});

function insertSet(owner: string, s: StoredSet) {
  db.runSync(
    "insert or replace into workout_set (id, owner, exercise_id, weight, reps, rpe, performed_at, workout_id, kind, bodyweight, video_url, plates, target_weight, target_reps, target_rir, skipped) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    s.id, owner, s.exerciseId, s.weight, s.reps, s.rpe ?? null, s.at, s.workoutId ?? null, s.kind ?? null,
    s.bodyweight ?? null, s.videoUrl ?? null, s.plates?.length ? JSON.stringify(s.plates) : null,
    s.target?.weight ?? null, s.target?.reps ?? null, s.target?.rir ?? null, s.skipped ? 1 : 0,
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

/** Ops to send; parked ones only when `withParked`, for what a pull must not overwrite. */
export function loadOutbox(owner: string, limit = 500, withParked = false): QueuedOp[] {
  return db
    .getAllSync<{ seq: number; op: string }>(
      `select seq, op from outbox where owner = ? ${withParked ? "" : "and parked = 0"} order by seq limit ?`,
      owner, limit,
    )
    .map((r) => ({ seq: r.seq, op: JSON.parse(r.op) as SetOp }));
}

export function dropSent(seqs: number[]) {
  if (!seqs.length) return;
  db.runSync(`delete from outbox where seq in (${seqs.map(() => "?").join(",")})`, ...seqs);
}

export interface SentSet {
  id: string;
  seq: number;
}

/** Ids whose outbox op is still the one that was sent; a newer edit must not be undone. */
function unchanged(owner: string, sets: SentSet[]): string[] {
  return sets
    .filter((s) => db.getFirstSync<{ seq: number }>("select seq from outbox where owner = ? and set_id = ?", owner, s.id)?.seq === s.seq)
    .map((s) => s.id);
}

/** Forget skipped sets the server will never accept, without queueing a delete. */
export function discardSets(owner: string, sets: SentSet[]): string[] {
  const ids = unchanged(owner, sets);
  db.withTransactionSync(() => {
    for (const id of ids) db.runSync("delete from workout_set where id = ? and owner = ?", id, owner);
  });
  return ids;
}

/** Make sets standalone after the server refused their workout, without queueing an op. */
export function detachSets(owner: string, sets: SentSet[]): string[] {
  const ids = unchanged(owner, sets);
  db.withTransactionSync(() => {
    for (const id of ids) db.runSync("update workout_set set workout_id = null where id = ? and owner = ?", id, owner);
  });
  return ids;
}

export function parkOps(seqs: number[]) {
  if (seqs.length) db.runSync(`update outbox set parked = 1 where seq in (${seqs.map(() => "?").join(",")})`, ...seqs);
}

/** Replace the owner's sets with a merged server snapshot. */
export function replaceSets(owner: string, sets: StoredSet[]) {
  db.withTransactionSync(() => {
    db.runSync("delete from workout_set where owner = ?", owner);
    for (const s of sets) insertSet(owner, s);
  });
}

// Plans, workouts and exercise notes: one JSON row each. `dirty` marks a local change the server hasn't
// confirmed; `deleted` keeps a tombstone until the delete is sent.

export type DocTable = "plan" | "workout" | "exercise_note" | "gym" | "exercise_pref" | "session_feedback" | "checkin";

interface DocRecord {
  data: string;
  deleted: number;
}

export function loadDocs<T>(table: DocTable, owner: string): T[] {
  return db
    .getAllSync<DocRecord>(`select data, deleted from ${table} where owner = ? and deleted = 0`, owner)
    .map((r) => JSON.parse(r.data) as T);
}

export function saveDocLocal(table: DocTable, owner: string, doc: { id: string }) {
  db.runSync(`insert or replace into ${table} (id, owner, data, dirty, deleted) values (?, ?, ?, 1, 0)`, doc.id, owner, JSON.stringify(doc));
}

export function deleteDocLocal(table: DocTable, owner: string, id: string) {
  db.runSync(`update ${table} set dirty = 1, deleted = 1 where id = ? and owner = ?`, id, owner);
}

export function loadDirtyDocs<T>(table: DocTable, owner: string): { doc: T; deleted: boolean; data: string }[] {
  return db
    .getAllSync<DocRecord>(`select data, deleted from ${table} where owner = ? and dirty = 1`, owner)
    .map((r) => ({ doc: JSON.parse(r.data) as T, deleted: r.deleted === 1, data: r.data }));
}

/** Confirm a sent change, unless the doc was edited again while it was in flight. */
export function docSent(table: DocTable, id: string, data: string, deleted: boolean) {
  if (deleted) db.runSync(`delete from ${table} where id = ? and deleted = 1`, id);
  else db.runSync(`update ${table} set dirty = 0 where id = ? and data = ? and deleted = 0`, id, data);
}

/** Server snapshot replaces every doc without unsent local changes. `uniqueKey` names docs the server keeps one of (a day's check-in): a server doc sharing the key of an unsent local one is skipped. */
export function replaceDocs<T extends { id: string }>(table: DocTable, owner: string, docs: T[], uniqueKey?: (d: T) => string) {
  db.withTransactionSync(() => {
    db.runSync(`delete from ${table} where owner = ? and dirty = 0`, owner);
    const unsent = new Set(uniqueKey ? loadDirtyDocs<T>(table, owner).map((d) => uniqueKey(d.doc)) : []);
    for (const d of docs) {
      if (uniqueKey && unsent.has(uniqueKey(d))) continue;
      db.runSync(`insert or ignore into ${table} (id, owner, data) values (?, ?, ?)`, d.id, owner, JSON.stringify(d));
    }
  });
}

export function readPref(key: string): string | null {
  return db.getFirstSync<{ value: string }>("select value from pref where key = ?", key)?.value ?? null;
}

export function writePref(key: string, value: string) {
  db.runSync("insert or replace into pref (key, value) values (?, ?)", key, value);
}

/** Remove everything this phone holds for an account (after the account is deleted). */
export function forgetOwner(owner: string) {
  db.withTransactionSync(() => {
    db.runSync("delete from pref where key in (?, ?)", `readiness:${owner}`, `readiness-refresh:${owner}`);
    for (const table of ["workout_set", "outbox", "plan", "workout", "exercise_note", "gym", "exercise_pref", "session_feedback", "checkin"]) {
      db.runSync(`delete from ${table} where owner = ?`, owner);
    }
  });
}
