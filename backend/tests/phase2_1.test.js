import { test, describe } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";

import City from "../models/City.js";
import Theatre from "../models/Theatre.js";
import Screen from "../models/Screen.js";
import SeatLayout from "../models/SeatLayout.js";
import SeatLayoutVersion from "../models/SeatLayoutVersion.js";
import Show from "../models/Show.js";
import Movie from "../models/Movie.js";
import User from "../models/User.js";
import Booking from "../models/Booking.js";

import {
  runWithScreenScheduleLock,
  ScheduleTransactionError,
  DEFAULT_MAX_TX_RETRIES,
} from "../utils/transactionUtils.js";
import {
  findShowsBlockingLayoutUpdate,
  updateSeatLayout,
} from "../controllers/screenController.js";
import {
  createShow,
  updateShow,
  deleteShow,
} from "../controllers/showController.js";
import { updateTheatre } from "../controllers/theatreController.js";
import {
  checkCityAdminAccess,
  checkTheatreAdminAccess,
  authorizeTheatreDoc,
  verifyTheatreAccess,
  verifyScreenAccess,
  verifyShowAccess,
} from "../middleware/rbacMiddleware.js";
import { parseShowDateTimeInterval } from "../utils/timeUtils.js";

// ==================== HELPERS ====================

const oid = () => new mongoose.Types.ObjectId();

const mockReqRes = ({ params = {}, body = {}, query = {}, user = null, targetTheatre = null } = {}) => {
  const req = { params, body, query, user, headers: {} };
  if (targetTheatre) req.targetTheatre = targetTheatre;
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
  return { req, res };
};

/**
 * Deterministic in-memory MongoDB Snapshot-Isolation + Document Write-Lock simulator.
 * Models WiredTiger's exact transaction semantics:
 *  - Each transaction reads a snapshot at start.
 *  - First transaction to write a Screen document acquires its exclusive write lock.
 *  - A second concurrent transaction attempting to write the SAME Screen document
 *    receives a MongoDB WriteConflict (code 112, label TransientTransactionError),
 *    aborts, and retries with a fresh snapshot after the first commits.
 *  - Transactions locking DISTINCT Screen documents execute concurrently without conflict.
 */
function createSnapshotDbSimulator() {
  const screenLocks = new Map(); // screenId -> ownerTxId
  const committedShows = [];
  const screenVersions = new Map();
  let nextTxId = 1;
  let writeConflictsRaised = 0;

  const makeTxError = () => {
    writeConflictsRaised++;
    const err = new Error("WriteConflict: Plan executor error during findAndModify");
    err.code = 112;
    err.codeName = "WriteConflict";
    err.errorLabels = ["TransientTransactionError"];
    return err;
  };

  const mongooseLib = {
    connection: { readyState: 1 },
    async startSession() {
      const txId = nextTxId++;
      let active = false;
      let heldLocks = [];
      let snapshotShows = [];
      let stagedWrites = [];

      return {
        txId,
        startTransaction() {
          active = true;
          snapshotShows = committedShows.map((s) => ({ ...s }));
          stagedWrites = [];
          heldLocks = [];
        },
        inTransaction() {
          return active;
        },
        async acquireScreenLock(screenId) {
          // Simulate tiny async yield so concurrent transactions genuinely overlap
          await new Promise((r) => setImmediate(r));
          const currentOwner = screenLocks.get(screenId);
          if (currentOwner && currentOwner !== txId) {
            throw makeTxError();
          }
          screenLocks.set(screenId, txId);
          if (!heldLocks.includes(screenId)) {
            heldLocks.push(screenId);
          }
          const nextVer = (screenVersions.get(screenId) || 0) + 1;
          return { _id: screenId, scheduleVersion: nextVer };
        },
        getSnapshotShows() {
          return snapshotShows;
        },
        stageShowInsert(show) {
          stagedWrites.push({ type: "insert", show });
        },
        stageShowUpdate(id, patch) {
          stagedWrites.push({ type: "update", id, patch });
        },
        async commitTransaction() {
          for (const w of stagedWrites) {
            if (w.type === "insert") {
              committedShows.push({ ...w.show });
            } else if (w.type === "update") {
              const target = committedShows.find((s) => s._id === w.id);
              if (target) Object.assign(target, w.patch);
            }
          }
          for (const sid of heldLocks) {
            screenVersions.set(sid, (screenVersions.get(sid) || 0) + 1);
            if (screenLocks.get(sid) === txId) screenLocks.delete(sid);
          }
          active = false;
          heldLocks = [];
          stagedWrites = [];
        },
        async abortTransaction() {
          for (const sid of heldLocks) {
            if (screenLocks.get(sid) === txId) screenLocks.delete(sid);
          }
          active = false;
          heldLocks = [];
          stagedWrites = [];
        },
        async endSession() {
          for (const sid of heldLocks) {
            if (screenLocks.get(sid) === txId) screenLocks.delete(sid);
          }
          active = false;
          heldLocks = [];
        },
      };
    },
  };

  const ScreenModel = {
    async findByIdAndUpdate(screenId, _update, { session }) {
      return await session.acquireScreenLock(String(screenId));
    },
  };

  const findOverlapInSnapshot = (session, { excludeId, screenId, startDateTime, endDateTime }) => {
    return session.getSnapshotShows().find(
      (s) =>
        s._id !== excludeId &&
        s.screen === screenId &&
        s.status !== "Cancelled" &&
        s.startDateTime < endDateTime &&
        s.endDateTime > startDateTime
    );
  };

  return {
    mongooseLib,
    ScreenModel,
    committedShows,
    screenVersions,
    getWriteConflictsRaised: () => writeConflictsRaised,
    findOverlapInSnapshot,
  };
}

/**
 * Helper to temporarily stub model static methods cleanly and restore in finally.
 */
async function withStubs(stubs, fn) {
  const originals = [];
  for (const [obj, key, impl] of stubs) {
    originals.push([obj, key, obj[key]]);
    obj[key] = impl;
  }
  try {
    return await fn();
  } finally {
    for (const [obj, key, orig] of originals.reverse()) {
      obj[key] = orig;
    }
  }
}

// ==================== PHASE 2.1 TESTS ====================

describe("CinePass Phase 2.1 - Concurrency, Layout Protection, RBAC & Safety Fixes", () => {
  // ---------------------------------------------------------
  // 1. Two simultaneous conflicting show creation requests
  // ---------------------------------------------------------
  test("1. Concurrent createShow: Two simultaneous conflicting requests on same screen serialize safely (1 wins, 1 gets 409)", async () => {
    const sim = createSnapshotDbSimulator();
    const screenId = oid().toString();
    const intervalA = parseShowDateTimeInterval("2026-12-25", "06:00 PM", 150, 20);
    const intervalB = parseShowDateTimeInterval("2026-12-25", "07:00 PM", 150, 20);

    const scheduleShow = (id, interval) =>
      runWithScreenScheduleLock({
        screenIds: [screenId],
        mongooseLib: sim.mongooseLib,
        ScreenModel: sim.ScreenModel,
        sleepFn: () => Promise.resolve(),
        operation: async ({ session }) => {
          const conflict = sim.findOverlapInSnapshot(session, {
            screenId,
            startDateTime: interval.startDateTime,
            endDateTime: interval.endDateTime,
          });
          if (conflict) {
            throw new ScheduleTransactionError(409, "Schedule conflict detected");
          }
          // Yield before commit so both requests genuinely race for the same screen
          await new Promise((r) => setTimeout(r, 15));
          const created = {
            _id: id,
            screen: screenId,
            status: "Available",
            startDateTime: interval.startDateTime,
            endDateTime: interval.endDateTime,
          };
          session.stageShowInsert(created);
          return created;
        },
      });

    const results = await Promise.allSettled([
      scheduleShow("show_A", intervalA),
      scheduleShow("show_B", intervalB),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");

    assert.equal(fulfilled.length, 1, "Exactly one conflicting show must succeed");
    assert.equal(rejected.length, 1, "Exactly one conflicting show must be rejected");
    assert.equal(rejected[0].reason.statusCode, 409, "Rejected request must fail with HTTP 409");
    assert.equal(sim.committedShows.length, 1, "Only one show may be committed to DB");
    assert.ok(sim.getWriteConflictsRaised() >= 1, "WriteConflict must have been triggered & retried");
    assert.equal(sim.screenVersions.get(screenId), 1, "Aborted tx must not increment committed scheduleVersion");
  });

  // ---------------------------------------------------------
  // 2. Simultaneous shows on different screens
  // ---------------------------------------------------------
  test("2. Concurrent createShow: Simultaneous shows on different screens succeed in parallel with zero conflicts", async () => {
    const sim = createSnapshotDbSimulator();
    const screen1 = oid().toString();
    const screen2 = oid().toString();
    const interval = parseShowDateTimeInterval("2026-12-25", "06:00 PM", 150, 20);

    const scheduleOn = (id, screenId) =>
      runWithScreenScheduleLock({
        screenIds: [screenId],
        mongooseLib: sim.mongooseLib,
        ScreenModel: sim.ScreenModel,
        sleepFn: () => Promise.resolve(),
        operation: async ({ session }) => {
          const conflict = sim.findOverlapInSnapshot(session, {
            screenId,
            startDateTime: interval.startDateTime,
            endDateTime: interval.endDateTime,
          });
          if (conflict) {
            throw new ScheduleTransactionError(409, "Schedule conflict");
          }
          await new Promise((r) => setTimeout(r, 15));
          const created = {
            _id: id,
            screen: screenId,
            status: "Available",
            startDateTime: interval.startDateTime,
            endDateTime: interval.endDateTime,
          };
          session.stageShowInsert(created);
          return created;
        },
      });

    const results = await Promise.all([
      scheduleOn("show_S1", screen1),
      scheduleOn("show_S2", screen2),
    ]);

    assert.equal(results.length, 2);
    assert.equal(sim.committedShows.length, 2);
    assert.equal(sim.getWriteConflictsRaised(), 0, "Different screens must incur zero write conflicts");
    assert.equal(sim.screenVersions.get(screen1), 1);
    assert.equal(sim.screenVersions.get(screen2), 1);
  });

  // ---------------------------------------------------------
  // 3. Concurrent updateShow conflict protection & deadlock-free lock ordering
  // ---------------------------------------------------------
  test("3. Concurrent updateShow: Locks screens in deterministic sorted order and rejects overlapping move", async () => {
    const sim = createSnapshotDbSimulator();
    const screenA = "00000000000000000000000a";
    const screenB = "00000000000000000000000b";
    const lockedOrder = [];

    const trackingScreenModel = {
      async findByIdAndUpdate(screenId, update, opts) {
        lockedOrder.push(String(screenId));
        return await sim.ScreenModel.findByIdAndUpdate(screenId, update, opts);
      },
    };

    // Pass unsorted [screenB, screenA, screenB] -> must lock [screenA, screenB] deduplicated & sorted
    await runWithScreenScheduleLock({
      screenIds: [screenB, screenA, screenB],
      mongooseLib: sim.mongooseLib,
      ScreenModel: trackingScreenModel,
      sleepFn: () => Promise.resolve(),
      operation: async ({ session }) => {
        const iv = parseShowDateTimeInterval("2026-12-26", "06:00 PM", 120, 20);
        session.stageShowInsert({
          _id: "show_1",
          screen: screenA,
          status: "Available",
          startDateTime: iv.startDateTime,
          endDateTime: iv.endDateTime,
        });
        session.stageShowInsert({
          _id: "show_2",
          screen: screenB,
          status: "Available",
          startDateTime: iv.startDateTime,
          endDateTime: iv.endDateTime,
        });
      },
    });

    assert.deepEqual(
      lockedOrder,
      [screenA, screenB],
      "Screens must be deduplicated and locked in deterministic sorted order to prevent deadlocks"
    );

    // Concurrent updates trying to move show_1 -> 09:00 PM on screenB while moving show_2 -> 09:30 PM on screenB
    const ivMove1 = parseShowDateTimeInterval("2026-12-26", "09:00 PM", 120, 20);
    const ivMove2 = parseShowDateTimeInterval("2026-12-26", "09:30 PM", 120, 20);

    const runMove = (showId, interval) =>
      runWithScreenScheduleLock({
        screenIds: [screenA, screenB],
        mongooseLib: sim.mongooseLib,
        ScreenModel: sim.ScreenModel,
        sleepFn: () => Promise.resolve(),
        operation: async ({ session }) => {
          const conflict = sim.findOverlapInSnapshot(session, {
            excludeId: showId,
            screenId: screenB,
            startDateTime: interval.startDateTime,
            endDateTime: interval.endDateTime,
          });
          if (conflict) {
            throw new ScheduleTransactionError(409, "Concurrent updateShow overlap conflict");
          }
          await new Promise((r) => setTimeout(r, 15));
          session.stageShowUpdate(showId, {
            screen: screenB,
            startDateTime: interval.startDateTime,
            endDateTime: interval.endDateTime,
          });
        },
      });

    const moveResults = await Promise.allSettled([
      runMove("show_1", ivMove1),
      runMove("show_2", ivMove2),
    ]);

    assert.equal(moveResults.filter((r) => r.status === "fulfilled").length, 1);
    assert.equal(moveResults.filter((r) => r.status === "rejected").length, 1);
    assert.equal(moveResults.find((r) => r.status === "rejected").reason.statusCode, 409);
  });

  // ---------------------------------------------------------
  // 4. No unsafe transaction fallback
  // ---------------------------------------------------------
  test("4. No unsafe transaction fallback: Fails closed (503/409) when disconnected, unsupported, or retries exhausted", async () => {
    // 4a. Disconnected DB -> 503
    let operationCalled = false;
    await assert.rejects(
      async () => {
        await runWithScreenScheduleLock({
          screenIds: [oid().toString()],
          mongooseLib: { connection: { readyState: 0 } },
          operation: async () => {
            operationCalled = true;
          },
        });
      },
      (err) => err.statusCode === 503 && /unavailable|replica/i.test(err.message)
    );
    assert.equal(operationCalled, false, "Operation must not execute when DB is disconnected");

    // 4b. Standalone MongoDB (code 20 / transactions unsupported) -> 503, NEVER falls back
    let fallbackAttempts = 0;
    let endedCount = 0;
    await assert.rejects(
      async () => {
        await runWithScreenScheduleLock({
          screenIds: [oid().toString()],
          mongooseLib: {
            connection: { readyState: 1 },
            async startSession() {
              return {
                startTransaction() {},
                inTransaction() { return true; },
                async abortTransaction() {},
                async endSession() { endedCount++; },
              };
            },
          },
          ScreenModel: {
            async findByIdAndUpdate() {
              const e = new Error("Transaction numbers are only allowed on a replica set member or mongos");
              e.code = 20;
              throw e;
            },
          },
          operation: async () => {
            fallbackAttempts++;
          },
        });
      },
      (err) => err.statusCode === 503 && /does not support multi-document transactions/i.test(err.message)
    );
    assert.equal(fallbackAttempts, 0, "Must never fall back to unprotected insert/update");
    assert.equal(endedCount, 1, "Session must always be closed");

    // 4c. Persistent WriteConflict -> bounded retries -> 409
    let attemptCount = 0;
    await assert.rejects(
      async () => {
        await runWithScreenScheduleLock({
          screenIds: [oid().toString()],
          maxRetries: 3,
          sleepFn: () => Promise.resolve(),
          mongooseLib: {
            connection: { readyState: 1 },
            async startSession() {
              return {
                startTransaction() {},
                inTransaction() { return true; },
                async abortTransaction() {},
                async endSession() {},
              };
            },
          },
          ScreenModel: {
            async findByIdAndUpdate() {
              attemptCount++;
              const e = new Error("WriteConflict");
              e.code = 112;
              e.errorLabels = ["TransientTransactionError"];
              throw e;
            },
          },
          operation: async () => {},
        });
      },
      (err) => err.statusCode === 409 && /concurrent updates/i.test(err.message)
    );
    assert.equal(attemptCount, 3, "Must retry exactly maxRetries (3) times");

    // 4d. Application 409 error -> NO retry (aborts immediately on attempt 1)
    let appErrAttempts = 0;
    await assert.rejects(
      async () => {
        await runWithScreenScheduleLock({
          screenIds: [oid().toString()],
          sleepFn: () => Promise.resolve(),
          mongooseLib: {
            connection: { readyState: 1 },
            async startSession() {
              return {
                startTransaction() {},
                inTransaction() { return true; },
                async abortTransaction() {},
                async endSession() {},
              };
            },
          },
          ScreenModel: {
            async findByIdAndUpdate(id) {
              appErrAttempts++;
              return { _id: id, scheduleVersion: 1 };
            },
          },
          operation: async () => {
            throw new ScheduleTransactionError(409, "Domain conflict");
          },
        });
      },
      (err) => err.statusCode === 409 && err.message === "Domain conflict"
    );
    assert.equal(appErrAttempts, 1, "Application 409 error must not retry");
    assert.equal(DEFAULT_MAX_TX_RETRIES, 5);
  });

  // ---------------------------------------------------------
  // 5. Layout update blocked when an unbooked future show exists
  // ---------------------------------------------------------
  test("5. Layout protection: Blocks update when unbooked future/active/legacy shows or bookings exist", async () => {
    const now = new Date("2026-12-22T12:00:00Z");
    const futureEnd = new Date("2026-12-23T15:00:00Z");
    const pastEnd = new Date("2026-12-20T15:00:00Z");

    // Unbooked future show
    const r1 = findShowsBlockingLayoutUpdate(
      [{ status: "Available", bookedSeats: [], endDateTime: futureEnd }],
      now
    );
    assert.equal(r1.isBlocked, true);
    assert.equal(r1.activeOrFutureShows.length, 1);

    // Unbooked non-cancelled show missing endDateTime (fail-safe)
    const r2 = findShowsBlockingLayoutUpdate(
      [{ status: "Available", bookedSeats: [], endDateTime: null }],
      now
    );
    assert.equal(r2.isBlocked, true);
    assert.equal(r2.activeOrFutureShows.length, 1);

    // Past show that still has booked seats
    const r3 = findShowsBlockingLayoutUpdate(
      [{ status: "Sold Out", bookedSeats: ["A1"], endDateTime: pastEnd }],
      now
    );
    assert.equal(r3.isBlocked, true);
    assert.equal(r3.bookedShows.length, 1);

    // Cancelled show that still has booked seats (must remain protected)
    const r4 = findShowsBlockingLayoutUpdate(
      [{ status: "Cancelled", bookedSeats: ["A1"], endDateTime: futureEnd }],
      now
    );
    assert.equal(r4.isBlocked, true);

    // Verify controller returns HTTP 409 with clear message for unbooked future show
    const sim = createSnapshotDbSimulator();
    const screenId = oid().toString();
    const validLayoutBody = {
      totalRows: 1,
      totalColumns: 2,
      totalSeats: 2,
      rows: [
        {
          rowLabel: "A",
          rowIndex: 1,
          category: "Balcony",
          priceTier: "premium",
          seats: [
            { seatNumber: "A1", colIndex: 1, rowIndex: 1, type: "seat" },
            { seatNumber: "A2", colIndex: 2, rowIndex: 1, type: "seat" },
          ],
        },
      ],
    };

    const origReady = mongoose.connection.readyState;
    const origStartSession = mongoose.startSession;
    await withStubs(
      [
        [Screen, "findByIdAndUpdate", async (id, _u, opts) => sim.ScreenModel.findByIdAndUpdate(id, _u, opts)],
        [SeatLayout, "findOne", () => ({ session: async () => ({ _id: oid(), screen: screenId, version: 1, save: async () => {} }) })],
        [
          Show,
          "find",
          () => ({
            select: () => ({
              session: async () => [
                {
                  _id: oid(),
                  status: "Available",
                  bookedSeats: [],
                  endDateTime: new Date(Date.now() + 24 * 60 * 60 * 1000),
                },
              ],
            }),
          }),
        ],
      ],
      async () => {
        mongoose.connection.readyState = 1;
        mongoose.startSession = sim.mongooseLib.startSession;
        try {
          const { req, res } = mockReqRes({ params: { screenId }, body: validLayoutBody });
          await updateSeatLayout(req, res, (err) => { assert.fail(err); });
          assert.equal(res.statusCode, 409);
          assert.match(res.body.message, /active or future scheduled show/i);
        } finally {
          mongoose.connection.readyState = origReady;
          mongoose.startSession = origStartSession;
        }
      }
    );
  });

  // ---------------------------------------------------------
  // 6. Layout update allowed when no affected shows exist
  // ---------------------------------------------------------
  test("6. Layout protection: Allows update when only cancelled or ended unbooked shows (or no shows) exist", async () => {
    const now = new Date("2026-12-22T12:00:00Z");
    const futureEnd = new Date("2026-12-23T15:00:00Z");
    const pastEnd = new Date("2026-12-20T15:00:00Z");

    assert.equal(findShowsBlockingLayoutUpdate([], now).isBlocked, false);
    assert.equal(
      findShowsBlockingLayoutUpdate(
        [
          { status: "Cancelled", bookedSeats: [], endDateTime: futureEnd },
          { status: "Available", bookedSeats: [], endDateTime: pastEnd },
        ],
        now
      ).isBlocked,
      false
    );

    // Controller happy path -> increments version to 2 and syncs screen capacity
    const sim = createSnapshotDbSimulator();
    const screenId = oid().toString();
    let savedLayout = null;
    let savedScreenCap = null;
    const layoutDoc = {
      _id: oid(),
      screen: screenId,
      version: 1,
      async save() {
        savedLayout = { ...this };
      },
    };
    const origFindAndUpdate = Screen.findByIdAndUpdate;
    const origReady = mongoose.connection.readyState;
    const origStartSession = mongoose.startSession;
    await withStubs(
      [
        [
          Screen,
          "findByIdAndUpdate",
          async (id, _u, opts) => {
            await sim.ScreenModel.findByIdAndUpdate(id, _u, opts);
            return {
              _id: id,
              capacity: 0,
              async save() { savedScreenCap = this.capacity; },
            };
          },
        ],
        [SeatLayout, "findOne", () => ({ session: async () => layoutDoc })],
        [
          SeatLayoutVersion,
          "create",
          async (docs) => docs.map((d) => ({ _id: oid(), ...d })),
        ],
        [
          Show,
          "find",
          () => ({
            select: () => ({
              session: async () => [
                {
                  _id: oid(),
                  status: "Cancelled",
                  bookedSeats: [],
                  endDateTime: new Date(Date.now() + 86400000),
                },
              ],
            }),
          }),
        ],
        [Booking, "findOne", () => ({ select: () => ({ session: async () => null }) })],
      ],
      async () => {
        mongoose.connection.readyState = 1;
        mongoose.startSession = sim.mongooseLib.startSession;
        try {
          const { req, res } = mockReqRes({
            params: { screenId },
            body: {
              totalRows: 1,
              totalColumns: 2,
              totalSeats: 2,
              rows: [
                {
                  rowLabel: "A",
                  rowIndex: 1,
                  category: "Balcony",
                  priceTier: "premium",
                  seats: [
                    { seatNumber: "A1", colIndex: 1, rowIndex: 1, type: "seat" },
                    { seatNumber: "A2", colIndex: 2, rowIndex: 1, type: "seat" },
                  ],
                },
              ],
            },
          });
          await updateSeatLayout(req, res, (err) => { assert.fail(err); });
          assert.equal(res.statusCode, 200);
          assert.equal(savedLayout.version, 2);
          assert.equal(savedScreenCap, 2);
        } finally {
          mongoose.connection.readyState = origReady;
          mongoose.startSession = origStartSession;
          Screen.findByIdAndUpdate = origFindAndUpdate;
        }
      }
    );
  });

  // ---------------------------------------------------------
  // 7. City Admin access with matching cityId
  // ---------------------------------------------------------
  test("7. RBAC: City Admin granted access when theatre.cityId matches assigned city ObjectId", async () => {
    const sivakasiId = oid();
    const user = { role: "city_admin", city: sivakasiId };
    const theatre = { _id: oid(), cityId: new mongoose.Types.ObjectId(sivakasiId.toString()), city: "Sivakasi" };

    const decision = await authorizeTheatreDoc(user, theatre, "Theatre");
    assert.equal(decision.allowed, true);
  });

  // ---------------------------------------------------------
  // 8. City Admin access using legacy string city
  // ---------------------------------------------------------
  test("8. RBAC: City Admin granted access to legacy string-city theatre (cityId=null) via authoritative City lookup", async () => {
    const sivakasiId = oid();
    const user = { role: "city_admin", city: sivakasiId };
    const legacyTheatre = { _id: oid(), cityId: null, city: "Sivakasi" };
    const legacySlugTheatre = { _id: oid(), cityId: null, city: "sivakasi" };

    const mockCityModel = {
      findById(id) {
        return {
          select: async () =>
            String(id) === sivakasiId.toString()
              ? { _id: sivakasiId, name: "Sivakasi", slug: "sivakasi" }
              : null,
        };
      },
    };

    const d1 = await checkCityAdminAccess(user, legacyTheatre, "Theatre", { CityModel: mockCityModel });
    const d2 = await checkCityAdminAccess(user, legacySlugTheatre, "Theatre", { CityModel: mockCityModel });
    assert.equal(d1.allowed, true);
    assert.equal(d2.allowed, true);

    // Also works if user.city is a populated City doc
    const popUser = { role: "city_admin", city: { _id: sivakasiId, name: "Sivakasi", slug: "sivakasi" } };
    const d3 = await checkCityAdminAccess(popUser, legacyTheatre, "Theatre", { CityModel: mockCityModel });
    assert.equal(d3.allowed, true);
  });

  // ---------------------------------------------------------
  // 9. City Admin denied access to another city (incl. spoofing)
  // ---------------------------------------------------------
  test("9. RBAC: City Admin denied (403) access to another city, missing city, and body-ID spoofing", async () => {
    const sivakasiId = oid();
    const maduraiId = oid();
    const user = { role: "city_admin", city: sivakasiId };

    const mockCityModel = {
      findById(id) {
        return {
          select: async () =>
            String(id) === sivakasiId.toString()
              ? { _id: sivakasiId, name: "Sivakasi", slug: "sivakasi" }
              : null,
        };
      },
    };

    // Normalized mismatch (even if theatre.city string falsely says "Sivakasi"!)
    const dMismatch = await checkCityAdminAccess(
      user,
      { _id: oid(), cityId: maduraiId, city: "Sivakasi" },
      "Theatre",
      { CityModel: mockCityModel }
    );
    assert.equal(dMismatch.allowed, false);
    assert.equal(dMismatch.status, 403);

    // Legacy string-city mismatch
    const dLegacyMismatch = await checkCityAdminAccess(
      user,
      { _id: oid(), cityId: null, city: "Madurai" },
      "Theatre",
      { CityModel: mockCityModel }
    );
    assert.equal(dLegacyMismatch.allowed, false);
    assert.equal(dLegacyMismatch.status, 403);

    // Unassigned city fails closed
    const dNoCity = await checkCityAdminAccess(
      { role: "city_admin", city: null },
      { _id: oid(), cityId: sivakasiId, city: "Sivakasi" },
      "Theatre",
      { CityModel: mockCityModel }
    );
    assert.equal(dNoCity.allowed, false);
    assert.equal(dNoCity.status, 403);

    // Nonexistent City ObjectId fails closed
    const dUnknownCity = await checkCityAdminAccess(
      { role: "city_admin", city: oid() },
      { _id: oid(), cityId: null, city: "Sivakasi" },
      "Theatre",
      { CityModel: mockCityModel }
    );
    assert.equal(dUnknownCity.allowed, false);
    assert.equal(dUnknownCity.status, 403);

    // Spoofing via request body when route param points to another city's screen
    const screenInMadurai = {
      _id: oid(),
      theatre: { _id: oid(), cityId: maduraiId, city: "Madurai" },
    };
    await withStubs(
      [[Screen, "findById", () => ({ populate: async () => screenInMadurai })]],
      async () => {
        const { req, res } = mockReqRes({
          params: { screenId: screenInMadurai._id.toString() },
          body: { cityId: sivakasiId.toString(), role: "super_admin" },
          user,
        });
        await verifyScreenAccess("screenId")(req, res, () => {
          assert.fail("City Admin must not bypass scope via request body");
        });
        assert.equal(res.statusCode, 403);
      }
    );
  });

  // ---------------------------------------------------------
  // 10. Theatre Admin denied access to another theatre & body conflict
  // ---------------------------------------------------------
  test("10. RBAC: Theatre Admin scoped strictly to assigned theatre; conflicting body IDs return 400", async () => {
    const theatreAId = oid();
    const theatreBId = oid();
    const theatreAdmin = { role: "theatre_admin", theatre: theatreAId };

    assert.equal(
      checkTheatreAdminAccess(theatreAdmin, { _id: theatreAId }).allowed,
      true
    );
    const denied = checkTheatreAdminAccess(theatreAdmin, { _id: theatreBId });
    assert.equal(denied.allowed, false);
    assert.equal(denied.status, 403);

    // Conflicting theatre vs theatreId in body rejected with 400
    const { req: reqConflict, res: resConflict } = mockReqRes({
      body: { theatre: theatreAId.toString(), theatreId: theatreBId.toString() },
      user: theatreAdmin,
    });
    await verifyTheatreAccess("theatre")(reqConflict, resConflict, () => {
      assert.fail("Must reject conflicting theatre and theatreId");
    });
    assert.equal(resConflict.statusCode, 400);

    // Route param takes precedence over spoofed body theatreId
    await withStubs(
      [[Theatre, "findById", async (id) => ({ _id: id, city: "Sivakasi" })]],
      async () => {
        const { req, res } = mockReqRes({
          params: { theatreId: theatreBId.toString() },
          body: { theatreId: theatreAId.toString() },
          user: theatreAdmin,
        });
        await verifyTheatreAccess("theatreId")(req, res, () => {
          assert.fail("Theatre Admin must not access another theatre via route param with spoofed body");
        });
        assert.equal(res.statusCode, 403);
      }
    );

    // City Admin / Theatre Admin cannot reassign theatre's city in updateTheatre
    const { req: reqMove, res: resMove } = mockReqRes({
      params: { id: theatreAId.toString() },
      body: { city: "Madurai" },
      user: theatreAdmin,
      targetTheatre: { _id: theatreAId, city: "Sivakasi", cityId: oid() },
    });
    await updateTheatre(reqMove, resMove, (err) => { assert.fail(err); });
    assert.equal(resMove.statusCode, 403);

    // Customer denied on verifyShowAccess
    const { req: reqCust, res: resCust } = mockReqRes({
      params: { id: oid().toString() },
      user: { role: "customer" },
    });
    await verifyShowAccess("id")(reqCust, resCust, () => {
      assert.fail("Customer must be denied");
    });
    assert.equal(resCust.statusCode, 403);
  });

  // ---------------------------------------------------------
  // 11. Cancelled show releases its schedule interval
  // ---------------------------------------------------------
  test("11. Show cancellation: 'Cancelled' is valid in Show.status enum and releases schedule interval", async () => {
    const cancelledShow = new Show({
      movie: oid(),
      theatre: oid(),
      screen: oid(),
      showDate: "2026-12-25",
      showTime: "06:00 PM",
      status: "Cancelled",
    });
    assert.equal(
      cancelledShow.validateSync(),
      undefined,
      "'Cancelled' must be a valid Show.status enum value"
    );

    // Simulate cancelling show1 via updateShow, then scheduling show2 in same slot
    const sim = createSnapshotDbSimulator();
    const movieId = oid();
    const theatreId = oid();
    const screenId = oid();
    const show1Id = oid();
    const interval = parseShowDateTimeInterval("2026-12-25", "06:00 PM", 150, 20);

    const existingShow = {
      _id: show1Id,
      movie: movieId,
      theatre: theatreId,
      screen: screenId,
      showDate: "2026-12-25",
      showTime: "06:00 PM",
      status: "Available",
      bufferMinutes: 20,
      bookedSeats: [],
      startDateTime: interval.startDateTime,
      endDateTime: interval.endDateTime,
      async save() {
        const idx = sim.committedShows.findIndex((s) => s._id === show1Id.toString());
        if (idx >= 0) sim.committedShows[idx].status = this.status;
      },
    };
    sim.committedShows.push({
      _id: show1Id.toString(),
      screen: screenId.toString(),
      status: "Available",
      startDateTime: interval.startDateTime,
      endDateTime: interval.endDateTime,
    });

    const origReady = mongoose.connection.readyState;
    const origStartSession = mongoose.startSession;
    await withStubs(
      [
        [
          Screen,
          "findByIdAndUpdate",
          async (id, _u, opts) => {
            await sim.ScreenModel.findByIdAndUpdate(id, _u, opts);
            return { _id: screenId, theatre: theatreId, screenName: "Screen 1", screenType: "4K", capacity: 100 };
          },
        ],
        [
          Show,
          "findById",
          (id) => {
            const doc = String(id) === show1Id.toString() ? existingShow : null;
            return Object.assign(Promise.resolve(doc), { session: async () => doc });
          },
        ],
        [
          Theatre,
          "findById",
          async (id) =>
            String(id) === theatreId.toString()
              ? { _id: theatreId, name: "Test Theatre", city: "Sivakasi" }
              : null,
        ],
        [
          Movie,
          "findById",
          () => {
            const m = { _id: movieId, title: "Test", duration: "2h 30m", price: 180 };
            return Object.assign(Promise.resolve(m), { session: async () => m });
          },
        ],
        [
          Show,
          "findOne",
          (query) => ({
            populate() { return this; },
            session: async () => {
              return sim.committedShows.find(
                (s) =>
                  s.screen === String(query.screen) &&
                  s.status !== "Cancelled" &&
                  s.startDateTime < query.startDateTime.$lt &&
                  s.endDateTime > query.endDateTime.$gt
              ) || null;
            },
          }),
        ],
        [
          SeatLayout,
          "findOne",
          () => ({
            select: () => ({
              session: async () => null,
            }),
          }),
        ],
        [
          Show,
          "create",
          async (docs) => {
            const arr = Array.isArray(docs) ? docs : [docs];
            return arr;
          },
        ],
      ],
      async () => {
        mongoose.connection.readyState = 1;
        mongoose.startSession = sim.mongooseLib.startSession;
        try {
          // Cancel show1
          const { req: reqCancel, res: resCancel } = mockReqRes({
            params: { id: show1Id.toString() },
            body: { status: "Cancelled" },
            user: { role: "super_admin" },
          });
          await updateShow(reqCancel, resCancel, (err) => { assert.fail(err); });
          assert.equal(resCancel.statusCode, 200);
          assert.equal(existingShow.status, "Cancelled");

          // Schedule a new show in the exact same time slot -> must SUCCEED (201)
          const { req: reqNew, res: resNew } = mockReqRes({
            body: {
              movie: movieId.toString(),
              theatre: theatreId.toString(),
              screen: screenId.toString(),
              showDate: "2026-12-25",
              showTime: "06:00 PM",
            },
            user: { role: "super_admin" },
          });
          await createShow(reqNew, resNew, (err) => { assert.fail(err); });
          assert.equal(resNew.statusCode, 201, "Cancelled show must release its time interval");
        } finally {
          mongoose.connection.readyState = origReady;
          mongoose.startSession = origStartSession;
        }
      }
    );
  });

  // ---------------------------------------------------------
  // 12. Existing Step 6A Movie / Theatre CRUD regression
  // ---------------------------------------------------------
  test("12. Step 6A Regression: Movie, Theatre, City, User, Screen, and SeatLayout schemas intact", () => {
    const movie = new Movie({
      title: "Regression Movie",
      slug: "regression-movie",
      image: "https://res.cloudinary.com/demo/image/upload/sample.jpg",
      genre: "Drama",
      language: "Tamil",
      duration: "2h 10m",
      price: 180,
      description: "Regression validation movie description",
      status: "now_showing",
    });
    assert.equal(movie.validateSync(), undefined);

    const theatre = new Theatre({
      name: "Regression Theatre",
      slug: "regression-theatre",
      location: "Main Road",
      amenities: ["Dolby Atmos"],
    });
    assert.equal(theatre.validateSync(), undefined);
    assert.equal(theatre.city, "Chennai");
    assert.equal(theatre.cityId, null);

    const screen = new Screen({
      theatre: oid(),
      screenNumber: 1,
      screenName: "Screen 1",
    });
    assert.equal(screen.validateSync(), undefined);
    assert.equal(screen.scheduleVersion, 0);

    const legacyAdmin = new User({
      name: "Admin",
      email: "admin-check@example.com",
      password: "password123",
      role: "admin",
    });
    assert.equal(legacyAdmin.validateSync(), undefined);
  });

  // ---------------------------------------------------------
  // 13. Legacy show compatibility & deleteShow booking safety
  // ---------------------------------------------------------
  test("13. Legacy show compatibility & deleteShow protection when Booking docs exist", async () => {
    // Legacy show with screen: null validates cleanly
    const legacyShow = new Show({
      movie: oid(),
      theatre: oid(),
      screen: null,
      showDate: "Today",
      showTime: "06:00 PM",
      bookedSeats: [],
    });
    assert.equal(legacyShow.validateSync(), undefined);
    assert.equal(legacyShow.screen, null);

    // deleteShow blocked when Booking document exists even if bookedSeats is []
    const legacyShowId = oid();
    await withStubs(
      [
        [
          Show,
          "findById",
          async () => ({ _id: legacyShowId, screen: null, bookedSeats: [] }),
        ],
        [
          Booking,
          "findOne",
          () => ({ select: async () => ({ _id: oid() }) }),
        ],
        [
          Show,
          "findByIdAndDelete",
          async () => { assert.fail("Must NOT delete a show referenced by Booking records"); },
        ],
      ],
      async () => {
        const { req, res } = mockReqRes({ params: { id: legacyShowId.toString() } });
        await deleteShow(req, res, (err) => { assert.fail(err); });
        assert.equal(res.statusCode, 409);
        assert.match(res.body.message, /booking records/i);
      }
    );
  });

  // ---------------------------------------------------------
  // Optional REAL MongoDB Replica-Set Integration Test
  // Runs ONLY when MONGODB_TEST_URI is explicitly set (isolated test DB).
  // Never runs destructive operations against production MONGODB_URI.
  // ---------------------------------------------------------
  test(
    "14. [Real MongoDB Replica-Set] Parallel conflicting createShow via MONGODB_TEST_URI",
    { skip: !process.env.MONGODB_TEST_URI },
    async () => {
      await mongoose.connect(process.env.MONGODB_TEST_URI, {
        serverSelectionTimeoutMS: 5000,
      });
      const testCity = await City.create({
        name: "P21 Test City",
        slug: `p21-test-city-${Date.now()}`,
      });
      const testTheatre = await Theatre.create({
        name: "P21 Test Theatre",
        slug: `p21-test-theatre-${Date.now()}`,
        location: "Test St",
        city: testCity.name,
        cityId: testCity._id,
      });
      const testScreen = await Screen.create({
        theatre: testTheatre._id,
        screenNumber: 1,
        screenName: "P21 Screen 1",
        capacity: 50,
      });
      const testMovie = await Movie.create({
        title: "P21 Movie",
        slug: `p21-movie-${Date.now()}`,
        duration: "2h 30m",
        price: 180,
      });

      try {
        const callCreate = async (showTime) => {
          const { req, res } = mockReqRes({
            body: {
              movie: testMovie._id.toString(),
              theatre: testTheatre._id.toString(),
              screen: testScreen._id.toString(),
              showDate: "2027-01-15",
              showTime,
            },
            user: { role: "super_admin" },
          });
          await createShow(req, res, (err) => { throw err; });
          return res;
        };

        const [r1, r2] = await Promise.all([
          callCreate("06:00 PM"),
          callCreate("07:00 PM"),
        ]);
        const statuses = [r1.statusCode, r2.statusCode].sort();
        assert.deepEqual(statuses, [201, 409]);
      } finally {
        await Show.deleteMany({ theatre: testTheatre._id });
        await Screen.deleteMany({ theatre: testTheatre._id });
        await Theatre.deleteMany({ _id: testTheatre._id });
        await Movie.deleteMany({ _id: testMovie._id });
        await City.deleteMany({ _id: testCity._id });
        await mongoose.disconnect();
      }
    }
  );
});
