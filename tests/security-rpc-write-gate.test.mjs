import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { guestMergeConflicts, mergeGuestIntoAccount, replaceAccountWithGuest, resolveGuestMerge } from "../app/account/sync.mjs";

const alice = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const snapshot = {
  schemaVersion: 3, locale: "zh-CN", passport: null, volumes: [], visits: [], awards: [],
  placements: [], favorites: [], settings: { reminders: false, dietaryPreferences: { halal: false, vegetarian: false } }
};

async function database() {
  const db = new PGlite();
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create role supabase_auth_admin;
    create schema auth;
    create table auth.users (id uuid primary key, email text, raw_app_meta_data jsonb);
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    insert into auth.users values ('${alice}', 'alice@example.invalid', '{}'::jsonb);
  `);
  for (const file of ["20261208002000_account_pilot.sql", "20261209002000_invited_auth_users.sql",
    "20261209004000_public_uid.sql", "20261209005000_account_rpc_allowlist.sql",
    "20261210000000_public_id.sql", "20261210001000_rpc_write_gate.sql",
    "20261211000000_visit_revocation.sql", "20261212010000_first_write_tombstones.sql", "20261220000000_memorial_revocation.sql"]) {
    await db.exec(await readFile(new URL(`../supabase/migrations/${file}`, import.meta.url), "utf8"));
  }
  await db.query("insert into fp_account.invited_emails(email) values ('alice@example.invalid')");
  return db;
}
async function asUser(db, sql, params = []) {
  await db.exec("reset role; set role authenticated;");
  await db.query("select set_config('request.jwt.claim.sub', $1, false)", [alice]);
  return db.query(sql, params);
}
async function metadata(db, value) {
  await db.exec("reset role");
  await db.query("update auth.users set raw_app_meta_data = $1 where id = $2", [value, alice]);
}

test("direct RPC writes cannot bypass pending or password-required gating", async () => {
  const db = await database();
  try {
    await asUser(db, "select public.fp_account_read() result");
    await metadata(db, { food_passport_registration: "pending" });
    await assert.rejects(asUser(db, "select public.fp_account_nickname($1)", ["Alice"]),
      /account setup incomplete/);
    await assert.rejects(asUser(db, "select public.fp_account_write(0, $1::jsonb) result", [JSON.stringify(snapshot)]),
      /account setup incomplete/);
    await assert.rejects(asUser(db, "select public.fp_account_public_id($1)", ["alice_public"]),
      /account setup incomplete/);
    assert.equal((await asUser(db, "select public.fp_account_read() result")).rows[0].result.nickname, null);

    await metadata(db, { food_passport_registration: "complete", food_passport_password_required: true });
    await assert.rejects(asUser(db, "select public.fp_account_nickname($1)", ["Alice"]),
      /account setup incomplete/);
    await assert.rejects(asUser(db, "select public.fp_account_write(0, $1::jsonb) result", [JSON.stringify(snapshot)]),
      /account setup incomplete/);

    await metadata(db, { food_passport_registration: "complete", food_passport_password_required: false });
    const saved = await asUser(db, "select public.fp_account_write(0, $1::jsonb) result", [JSON.stringify(snapshot)]);
    assert.equal(saved.rows[0].result.conflict, false);
    const named = await asUser(db, "select public.fp_account_nickname($1)", ["Alice"]);
    assert.equal(named.rows[0].fp_account_nickname, "Alice");
    const publicId = await asUser(db, "select public.fp_account_public_id($1)", ["alice_public"]);
    assert.equal(publicId.rows[0].fp_account_public_id, "alice_public");
  } finally {
    await db.close();
  }
});

test("a revoked award may remove its restored stamp, but an existing award may not lose it", async () => {
  const db = await database();
  const award = { id: "country:jp", type: "country", subjectId: "jp", continentId: "asia",
    sourceVisitId: "visit-1", title: "Japan", status: "placed", placementId: "placement-1",
    awardedAt: "2026-01-01T00:00:00Z" };
  const special = { id: "journey:begins", type: "journey", subjectId: "journey-begins",
    continentId: "asia", status: "pending", awardedAt: "2026-01-01T00:00:00Z" };
  const visit = { id: "visit-1", restaurantId: "jp-1", visitedOn: "2026-01-01", createdAt: "2026-01-01T00:00:00Z" };
  const placement = { id: "placement-1", awardId: "country:jp", volumeId: "volume-1",
    pageId: "page-1", pageIndex: 0, x: .2, y: .3, placedAt: "2026-01-01T00:00:00Z",
    reprintId: "reprint-1", reprintedAt: "2026-01-02T00:00:00Z" };
  const withStamp = { ...snapshot, visits: [visit], awards: [award, special], placements: [placement] };
  const withoutVisit = { ...withStamp, visits: [], visitTombstones: ["visit-1"] };
  try {
    await metadata(db, { food_passport_registration: "complete", food_passport_password_required: false });
    await asUser(db, "select public.fp_account_write(0,$1::jsonb) result", [JSON.stringify(withStamp)]);
    await assert.rejects(
      asUser(db, "select public.fp_account_write(1,$1::jsonb) result",
        [JSON.stringify({ ...withStamp, placements: [] })]),
      /invalid stamp reconciliation/);
    await assert.rejects(
      asUser(db, "select public.fp_account_write(1,$1::jsonb) result",
        [JSON.stringify({ ...withoutVisit, awards: [], placements: [] })]),
      /invalid award revocation/);
    const revoked = await asUser(db, "select public.fp_account_write(1,$1::jsonb) result",
      [JSON.stringify({ ...withoutVisit, awards: [special], placements: [] })]);
    assert.equal(revoked.rows[0].result.conflict, false);
  } finally {
    await db.close();
  }
});

test("cloud write gate requires an explicit memorial generation revocation and rejects its resurrection", async () => {
  const db = await database();
  const visit = { id: "visit-1", restaurantId: "aa-1", visitedOn: "2026-01-01", createdAt: "2026-01-01T00:00:00Z" };
  const memorial = { id: "geo-region:east-asia", type: "geographic-region", subjectId: "east-asia",
    continentId: "asia", sourceVisitId: "visit-1", status: "pending", awardedAt: "2026-01-01T00:00:00Z" };
  try {
    await metadata(db, { food_passport_registration: "complete", food_passport_password_required: false });
    await asUser(db, "select public.fp_account_write(0,$1::jsonb)", [JSON.stringify({ ...snapshot, visits: [visit], awards: [memorial] })]);
    await assert.rejects(asUser(db, "select public.fp_account_write(1,$1::jsonb)",
      [JSON.stringify({ ...snapshot, visitTombstones: ["visit-1"] })]), /invalid award revocation/);
    const record = { awardId: memorial.id, sourceVisitId: memorial.sourceVisitId, awardedAt: memorial.awardedAt, visitId: visit.id, ruleVersion: 1 };
    const revoked = { ...snapshot, visitTombstones: [visit.id], memorialRevocations: [record] };
    await assert.rejects(asUser(db, "select public.fp_account_write(1,$1::jsonb)", [JSON.stringify({ ...revoked, memorialRevocations: [{ ...record, awardId: "journey:begins" }] })]), /invalid memorial revocation/);
    assert.equal((await asUser(db, "select public.fp_account_write(1,$1::jsonb) result", [JSON.stringify(revoked)])).rows[0].result.conflict, false);
    await assert.rejects(asUser(db, "select public.fp_account_write(2,$1::jsonb)", [JSON.stringify({ ...revoked, awards: [memorial] })]), /invalid memorial revocation/);
  } finally { await db.close(); }
});

test("write gate helper is not executable by API roles", async () => {
  const db = await database();
  try {
    for (const role of ["anon", "authenticated", "service_role"]) {
      const result = await db.query(
        "select has_function_privilege($1, 'public.fp_account_can_write()', 'EXECUTE') allowed", [role]);
      assert.equal(result.rows[0].allowed, false, role);
    }
  } finally {
    await db.close();
  }
});
test("local replacement preserves special awards and produces database-safe tombstones", async () => {
  const db = await database();
  const remote = {
    ...snapshot,
    visits: [{ id: "visit-jp", restaurantId: "jp-1", visitedOn: "2026-01-01", createdAt: "2026-01-01T00:00:00Z" }],
    awards: [
      { id: "country:jp", type: "country", subjectId: "jp", continentId: "asia",
        sourceVisitId: "visit-jp", title: "Japan", status: "placed", placementId: "placement-jp",
        awardedAt: "2026-01-01T00:00:00Z" },
      { id: "journey:begins", type: "journey", subjectId: "journey-begins", continentId: "asia",
        titleKey: "journeyBegins", status: "placed", placementId: "placement-journey",
        awardedAt: "2026-01-01T00:00:00Z" }
    ],
    placements: [
      { id: "placement-jp", awardId: "country:jp", volumeId: "volume-jp", pageId: "page-jp",
        pageIndex: 0, x: .2, y: .3, placedAt: "2026-01-01T00:00:00Z" },
      { id: "placement-journey", awardId: "journey:begins", volumeId: "volume-jp", pageId: "page-jp",
        pageIndex: 0, x: .5, y: .5, placedAt: "2026-01-01T00:00:00Z" }
    ],
    volumes: [{ id: "volume-jp", number: 1, continentId: "asia", themeId: "asia", pageCount: 1,
      pageIds: ["page-jp"], activePage: 0, createdAt: "2026-01-01T00:00:00Z" }],
    passport: { id: "passport", claimedAt: "2026-01-01T00:00:00Z", activeVolumeId: "volume-jp", starterContinentId: "asia" },
    favorites: [{ restaurantId: "jp-1", addedAt: "2026-01-01T00:00:00Z" }]
  };
  const guest = {
    ...snapshot,
    visits: [{ id: "visit-fr", restaurantId: "fr-1", visitedOn: "2026-01-02", createdAt: "2026-01-02T00:00:00Z" }],
    awards: [{ id: "country:fr", type: "country", subjectId: "fr", continentId: "europe",
      sourceVisitId: "visit-fr", title: "France", status: "placed", placementId: "placement-fr",
      awardedAt: "2026-01-02T00:00:00Z" }],
    placements: [{ id: "placement-fr", awardId: "country:fr", volumeId: "volume-fr", pageId: "page-fr",
      pageIndex: 0, x: .1, y: .1, placedAt: "2026-01-02T00:00:00Z" }],
    volumes: [{ id: "volume-fr", number: 1, continentId: "europe", themeId: "europe", pageCount: 1,
      pageIds: ["page-fr"], activePage: 0, createdAt: "2026-01-02T00:00:00Z" }],
    passport: { id: "passport", claimedAt: "2026-01-02T00:00:00Z", activeVolumeId: "volume-fr", starterContinentId: "europe" },
    favorites: [{ restaurantId: "fr-1", addedAt: "2026-01-02T00:00:00Z" }]
  };
  try {
    await metadata(db, { food_passport_registration: "complete", food_passport_password_required: false });
    await asUser(db, "select public.fp_account_write(0,$1::jsonb) result", [JSON.stringify(remote)]);
    const replacement = replaceAccountWithGuest(remote, guest);
    assert.equal(replacement.visitTombstones.includes("visit-jp"), true);
    assert.equal(replacement.visits.some((visit) => visit.id === "visit-jp"), false);
    assert.equal(replacement.awards.some((award) => award.id === "country:jp"), false);
    assert.equal(replacement.awards.some((award) => award.id === "journey:begins"), true);
    assert.equal(replacement.placements.some((placement) => placement.id === "placement-journey"), true);
    const saved = await asUser(db, "select public.fp_account_write(1,$1::jsonb) result", [JSON.stringify(replacement)]);
    assert.equal(saved.rows[0].result.conflict, false);
    const stored = await asUser(db, "select public.fp_account_read() result");
    assert.equal(stored.rows[0].result.snapshot.visits.some((visit) => visit.id === "visit-fr"), true);
    assert.equal(stored.rows[0].result.snapshot.awards.some((award) => award.id === "journey:begins"), true);
  } finally {
    await db.close();
  }
});
test("guest merge keeps both sides and passes the production write gate", async () => {
  const db = await database();
  const remote = {
    ...snapshot,
    visits: [{ id: "visit-jp", restaurantId: "jp-1", visitedOn: "2026-01-01", createdAt: "2026-01-01T00:00:00Z" }],
    awards: [
      { id: "country:jp", type: "country", subjectId: "jp", continentId: "asia", sourceVisitId: "visit-jp",
        title: "Japan", status: "placed", placementId: "placement-jp", awardedAt: "2026-01-01T00:00:00Z" },
      { id: "journey:begins", type: "journey", subjectId: "journey-begins", continentId: "asia",
        titleKey: "journeyBegins", status: "placed", placementId: "placement-journey", awardedAt: "2026-01-01T00:00:00Z" }
    ],
    placements: [
      { id: "placement-jp", awardId: "country:jp", volumeId: "volume-jp", pageId: "page-jp",
        pageIndex: 0, x: .2, y: .3, placedAt: "2026-01-01T00:00:00Z" },
      { id: "placement-journey", awardId: "journey:begins", volumeId: "volume-jp", pageId: "page-jp",
        pageIndex: 0, x: .5, y: .5, placedAt: "2026-01-01T00:00:00Z" }
    ],
    volumes: [{ id: "volume-jp", number: 1, continentId: "asia", themeId: "asia", pageCount: 1,
      pageIds: ["page-jp"], activePage: 0, createdAt: "2026-01-01T00:00:00Z" }],
    passport: { id: "passport", claimedAt: "2026-01-01T00:00:00Z", activeVolumeId: "volume-jp", starterContinentId: "asia" },
    favorites: [{ restaurantId: "jp-1", addedAt: "2026-01-01T00:00:00Z" }]
  };
  const guest = {
    ...snapshot,
    visits: [{ id: "visit-fr", restaurantId: "fr-1", visitedOn: "2026-01-02", createdAt: "2026-01-02T00:00:00Z" }],
    awards: [{ id: "country:fr", type: "country", subjectId: "fr", continentId: "europe",
      sourceVisitId: "visit-fr", title: "France", status: "placed", placementId: "placement-fr",
      awardedAt: "2026-01-02T00:00:00Z" }],
    placements: [{ id: "placement-fr", awardId: "country:fr", volumeId: "volume-fr", pageId: "page-fr",
      pageIndex: 0, x: .1, y: .1, placedAt: "2026-01-02T00:00:00Z" }],
    volumes: [{ id: "volume-fr", number: 1, continentId: "europe", themeId: "europe", pageCount: 1,
      pageIds: ["page-fr"], activePage: 0, createdAt: "2026-01-02T00:00:00Z" }],
    passport: { id: "passport", claimedAt: "2026-01-02T00:00:00Z", activeVolumeId: "volume-fr", starterContinentId: "europe" },
    favorites: [{ restaurantId: "fr-1", addedAt: "2026-01-02T00:00:00Z" }]
  };
  try {
    await metadata(db, { food_passport_registration: "complete", food_passport_password_required: false });
    await asUser(db, "select public.fp_account_write(0,$1::jsonb) result", [JSON.stringify(remote)]);
    const merged = mergeGuestIntoAccount(guest, remote);
    const saved = await asUser(db, "select public.fp_account_write(1,$1::jsonb) result", [JSON.stringify(merged)]);
    assert.equal(saved.rows[0].result.conflict, false);
    assert.equal(merged.visits.some((visit) => visit.id === "visit-jp"), true);
    assert.equal(merged.visits.some((visit) => visit.id === "visit-fr"), true);
    assert.equal(merged.awards.some((award) => award.id === "journey:begins"), true);
    assert.equal(merged.awards.some((award) => award.id === "country:fr"), true);
  } finally {
    await db.close();
  }
});
test("per-item conflict choices produce a database-safe merge", async () => {
  const db = await database();
  const remote = {
    ...snapshot,
    visits: [{ id: "visit-1", restaurantId: "jp-1", visitedOn: "2026-01-01", note: "cloud", createdAt: "2026-01-01T00:00:00Z" }],
    awards: [
      { id: "country:jp", type: "country", subjectId: "jp", continentId: "asia", sourceVisitId: "visit-1",
        title: "Japan", status: "placed", placementId: "placement-jp", awardedAt: "2026-01-01T00:00:00Z" },
      { id: "journey:begins", type: "journey", subjectId: "journey-begins", continentId: "asia",
        titleKey: "journeyBegins", status: "placed", placementId: "placement-journey", awardedAt: "2026-01-01T00:00:00Z" }
    ],
    placements: [
      { id: "placement-jp", awardId: "country:jp", volumeId: "volume", pageId: "page", pageIndex: 0,
        x: .2, y: .3, placedAt: "2026-01-01T00:00:00Z" },
      { id: "placement-journey", awardId: "journey:begins", volumeId: "volume", pageId: "page", pageIndex: 0,
        x: .5, y: .5, placedAt: "2026-01-01T00:00:00Z" }
    ],
    volumes: [{ id: "volume", number: 1, continentId: "asia", themeId: "asia", pageCount: 1,
      pageIds: ["page"], activePage: 0, createdAt: "2026-01-01T00:00:00Z" }],
    passport: { id: "passport", claimedAt: "2026-01-01T00:00:00Z", activeVolumeId: "volume", starterContinentId: "asia" },
    favorites: [], favoriteTombstones: ["jp-1"]
  };
  const guest = {
    ...snapshot,
    visits: [{ id: "visit-1", restaurantId: "jp-1", visitedOn: "2026-01-01", note: "local", createdAt: "2026-01-01T00:00:00Z" }],
    awards: [
      { id: "country:jp", type: "country", subjectId: "jp", continentId: "asia", sourceVisitId: "visit-1",
        title: "Japan", status: "placed", placementId: "placement-jp", awardedAt: "2026-01-01T00:00:00Z" },
      { id: "journey:begins", type: "journey", subjectId: "journey-begins", continentId: "asia",
        titleKey: "journeyBegins", status: "placed", placementId: "placement-journey", awardedAt: "2026-01-01T00:00:00Z" }
    ],
    placements: [
      { id: "placement-jp", awardId: "country:jp", volumeId: "guest-volume", pageId: "guest-page", pageIndex: 0,
        x: .7, y: .7, placedAt: "2026-01-02T00:00:00Z" },
      { id: "placement-journey", awardId: "journey:begins", volumeId: "volume", pageId: "page", pageIndex: 0,
        x: .5, y: .5, placedAt: "2026-01-01T00:00:00Z" }
    ],
    volumes: [{ id: "guest-volume", number: 1, continentId: "asia", themeId: "asia", pageCount: 1,
      pageIds: ["guest-page"], activePage: 0, createdAt: "2026-01-02T00:00:00Z" }],
    passport: { id: "passport", claimedAt: "2026-01-02T00:00:00Z", activeVolumeId: "guest-volume", starterContinentId: "asia" },
    favorites: [{ restaurantId: "jp-1", addedAt: "2026-01-02T00:00:00Z" }]
  };
  try {
    await metadata(db, { food_passport_registration: "complete", food_passport_password_required: false });
    await asUser(db, "select public.fp_account_write(0,$1::jsonb) result", [JSON.stringify(remote)]);
    const conflicts = guestMergeConflicts(guest, remote);
    assert.deepEqual(conflicts.map((conflict) => conflict.kind).sort(), ["favorite", "placement", "visit"]);
    const resolved = resolveGuestMerge(guest, remote, {
      "visit:visit-1": "local",
      "placement:country:jp": "local",
      "favorite:jp-1": "local"
    });
    assert.equal(resolved.visits.find((visit) => visit.id === "visit-1").note, "local");
    assert.equal(resolved.placements.find((placement) => placement.awardId === "country:jp").x, .7);
    assert.equal(resolved.placements.find((placement) => placement.awardId === "country:jp").volumeId, "volume");
    assert.equal(resolved.placements.find((placement) => placement.awardId === "journey:begins").x, .5);
    assert.equal(resolved.favorites.some((favorite) => favorite.restaurantId === "jp-1"), true);
    const saved = await asUser(db, "select public.fp_account_write(1,$1::jsonb) result", [JSON.stringify(resolved)]);
    assert.equal(saved.rows[0].result.conflict, false);
  } finally {
    await db.close();
  }
});
test("an already reprinted cloud stamp conflict keeps the cloud position and never fails the write", async () => {
  const db = await database();
  const base = {
    ...snapshot,
    volumes: [{ id: "volume", number: 1, continentId: "asia", themeId: "asia", pageCount: 1,
      pageIds: ["page"], activePage: 0, createdAt: "2026-01-01T00:00:00Z" }],
    passport: { id: "passport", claimedAt: "2026-01-01T00:00:00Z", activeVolumeId: "volume", starterContinentId: "asia" }
  };
  const remote = {
    ...base,
    visits: [{ id: "visit-1", restaurantId: "jp-1", visitedOn: "2026-01-01", createdAt: "2026-01-01T00:00:00Z" }],
    awards: [{ id: "country:jp", type: "country", subjectId: "jp", continentId: "asia", sourceVisitId: "visit-1",
      title: "Japan", status: "placed", placementId: "placement", awardedAt: "2026-01-01T00:00:00Z" }],
    placements: [{ id: "placement", awardId: "country:jp", volumeId: "volume", pageId: "page", pageIndex: 0,
      x: .2, y: .2, placedAt: "2026-01-01T00:00:00Z", reprintId: "old-reprint", reprintedAt: "2026-02-01T00:00:00Z" }]
  };
  const guest = {
    ...base,
    visits: [{ id: "visit-1", restaurantId: "jp-1", visitedOn: "2026-01-01", createdAt: "2026-01-01T00:00:00Z" }],
    awards: [{ id: "country:jp", type: "country", subjectId: "jp", continentId: "asia", sourceVisitId: "visit-1",
      title: "Japan", status: "placed", placementId: "guest-placement", awardedAt: "2026-01-01T00:00:00Z" }],
    placements: [{ id: "guest-placement", awardId: "country:jp", volumeId: "guest-volume", pageId: "guest-page", pageIndex: 0,
      x: .9, y: .9, placedAt: "2026-01-02T00:00:00Z" }],
    volumes: [{ id: "guest-volume", number: 1, continentId: "asia", themeId: "asia", pageCount: 1,
      pageIds: ["guest-page"], activePage: 0, createdAt: "2026-01-02T00:00:00Z" }],
    passport: { id: "passport", claimedAt: "2026-01-02T00:00:00Z", activeVolumeId: "guest-volume", starterContinentId: "asia" }
  };
  try {
    await metadata(db, { food_passport_registration: "complete", food_passport_password_required: false });
    await asUser(db, "select public.fp_account_write(0,$1::jsonb) result", [JSON.stringify(remote)]);
    const conflicts = guestMergeConflicts(guest, remote);
    assert.equal(conflicts.find((conflict) => conflict.kind === "placement").locked, true);
    const resolved = resolveGuestMerge(guest, remote, { "placement:country:jp": "local" });
    assert.equal(resolved.placements.find((placement) => placement.awardId === "country:jp").x, .2);
    const saved = await asUser(db, "select public.fp_account_write(1,$1::jsonb) result", [JSON.stringify(resolved)]);
    assert.equal(saved.rows[0].result.conflict, false);
  } finally {
    await db.close();
  }
});

test("first cloud write accepts guest visit tombstones and keeps them", async () => {
  const db = await database();
  try {
    await metadata(db, { food_passport_registration: "complete", food_passport_password_required: false });
    const first = { ...snapshot, visitTombstones: ["visit-deleted-before-registration"] };
    const one = await asUser(db, "select public.fp_account_write(0, $1::jsonb) result", [JSON.stringify(first)]);
    assert.equal(one.rows[0].result.conflict, false);
    assert.equal(one.rows[0].result.revision, 1);
    const stored = await asUser(db, "select public.fp_account_read() result");
    assert.deepEqual(stored.rows[0].result.snapshot.visitTombstones, ["visit-deleted-before-registration"]);

    const two = await asUser(db, "select public.fp_account_write(1, $1::jsonb) result", [JSON.stringify({ ...first, locale: "en-US" })]);
    assert.equal(two.rows[0].result.conflict, false);
    assert.equal(two.rows[0].result.revision, 2);

    const arbitrary = { ...first, visitTombstones: ["visit-never-existed"] };
    await assert.rejects(
      asUser(db, "select public.fp_account_write(2, $1::jsonb) result", [JSON.stringify(arbitrary)]),
      /invalid visit tombstone/
    );
  } finally {
    await db.close();
  }
});
test("rolling back the old function after tombstones sync would reject later writes", async () => {
  const db = await database();
  try {
    await metadata(db, { food_passport_registration: "complete", food_passport_password_required: false });
    const synced = { ...snapshot, visitTombstones: ["visit-deleted-before-registration"] };
    await asUser(db, "select public.fp_account_write(0, $1::jsonb) result", [JSON.stringify(synced)]);

    await db.exec("reset role");
    await db.exec(await readFile(new URL("../supabase/migrations/20261211000000_visit_revocation.sql", import.meta.url), "utf8"));
    await assert.rejects(
      asUser(db, "select public.fp_account_write(1, $1::jsonb) result",
        [JSON.stringify({ ...synced, locale: "en-US" })]),
      /invalid visit tombstone/
    );
  } finally {
    await db.close();
  }
});

test("old production write RPC accepts candidate snapshots without active memorial revocations", async () => {
  const db = await database();
  try {
    await db.exec(await readFile(new URL("../supabase/migrations/20261212010000_first_write_tombstones.sql", import.meta.url), "utf8"));
    await metadata(db, { food_passport_registration: "complete", food_passport_password_required: false });
    const first = await asUser(db, "select public.fp_account_write(0,$1::jsonb) result", [JSON.stringify(snapshot)]);
    assert.equal(first.rows[0].result.revision, 1);
    const second = await asUser(db, "select public.fp_account_write(1,$1::jsonb) result", [JSON.stringify({ ...snapshot, memorialRevocations: [] })]);
    assert.equal(second.rows[0].result.revision, 2);
    const third = await asUser(db, "select public.fp_account_write(2,$1::jsonb) result", [JSON.stringify({ ...snapshot, memorialRevocations: [], locale: "en-US" })]);
    assert.equal(third.rows[0].result.revision, 3);
  } finally { await db.close(); }
});
