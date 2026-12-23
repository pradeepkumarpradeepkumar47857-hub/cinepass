import { test, describe } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";

import SeatLock, {
  DEFAULT_LOCK_DURATION_MINUTES,
  MAX_SEATS_PER_BOOKING,
} from "../models/SeatLock.js";
import SeatLayoutVersion from "../models/SeatLayoutVersion.js";
import Show from "../models/Show.js";
import Movie from "../models/Movie.js";
import Theatre from "../models/Theatre.js";
import Booking from "../models/Booking.js";
import SeatLayout from "../models/SeatLayout.js";

import {
  resolveSeatPrice,
  normalizeRequestedSeats,
  buildAuthoritativePricing,
  synthesizeLegacyRows,
  getShowSeatMap,
  lockSeats,
  releaseSeats,
} from "../controllers/seatController.js";
import { confirmBooking } from "../controllers/bookingController.js";
import {
  runWithShowLock,
  ScheduleTransactionError,
} from "../utils/transactionUtils.js";

const oid = () => new mongoose.Types.ObjectId();

const mockReqRes = ({ params = {}, body = {}, query = {}, user = null } = {}) => {
  const req = { params, body, query, user, headers: {} };
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(data) {
      this.body = data;
      return this;
    },
  };
  return { req, res };
};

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

function createShowLockSimulator() {
  const showLocks = new Map();
  let nextTxId = 1;
  let conflicts = 0;

  const mongooseLib = {
    connection: { readyState: 1 },
    async startSession() {
      const txId = nextTxId++;
      let active = false;
      let held = [];
      return {
        txId,
        startTransaction() { active = true; held = []; },
        inTransaction() { return active; },
        async lockShow(showId) {
          await new Promise((r) => setImmediate(r));
          const owner = showLocks.get(showId);
          if (owner && owner !== txId) {
            conflicts++;
            const e = new Error("WriteConflict");
            e.code = 112;
            e.errorLabels = ["TransientTransactionError"];
            throw e;
          }
          showLocks.set(showId, txId);
          if (!held.includes(showId)) held.push(showId);
        },
        async commitTransaction() {
          for (const s of held) {
            if (showLocks.get(s) === txId) showLocks.delete(s);
          }
          active = false;
          held = [];
        },
        async abortTransaction() {
          for (const s of held) {
            if (showLocks.get(s) === txId) showLocks.delete(s);
          }
          active = false;
          held = [];
        },
        async endSession() {
          for (const s of held) {
            if (showLocks.get(s) === txId) showLocks.delete(s);
          }
          active = false;
          held = [];
        },
      };
    },
  };

  return {
    mongooseLib,
    getConflicts: () => conflicts,
  };
}

const sampleLayoutDoc = {
  _id: oid(),
  version: 2,
  totalRows: 2,
  totalColumns: 4,
  totalSeats: 5,
  rows: [
    {
      rowLabel: "A",
      rowIndex: 1,
      category: "Balcony",
      priceTier: "premium",
      seats: [
        { seatNumber: "A1", rowIndex: 1, colIndex: 1, type: "seat", category: "Balcony", status: "active", isAccessible: false },
        { seatNumber: "A2", rowIndex: 1, colIndex: 2, type: "seat", category: "Balcony", status: "active", isAccessible: true },
        { seatNumber: "AISLE_A_3", rowIndex: 1, colIndex: 3, type: "aisle", status: "active" },
        { seatNumber: "A3", rowIndex: 1, colIndex: 4, type: "seat", category: "Balcony", status: "maintenance" },
      ],
    },
    {
      rowLabel: "B",
      rowIndex: 2,
      category: "First Class",
      priceTier: "regular",
      seats: [
        { seatNumber: "B1", rowIndex: 2, colIndex: 1, type: "seat", category: "First Class", status: "active" },
        { seatNumber: "PILLAR_B_2", rowIndex: 2, colIndex: 2, type: "pillar", status: "blocked" },
        { seatNumber: "AISLE_B_3", rowIndex: 2, colIndex: 3, type: "aisle", status: "active" },
        { seatNumber: "B2", rowIndex: 2, colIndex: 4, type: "seat", category: "First Class", status: "blocked" },
      ],
    },
  ],
};

describe("CinePass Phase 4 - Seat Locking, Layout Versioning & Atomic Booking Confirmation", () => {
  test("1. SeatLock schema defines TTL index, default 8-min duration, and max 10 seats cap", () => {
    assert.equal(DEFAULT_LOCK_DURATION_MINUTES, 8);
    assert.equal(MAX_SEATS_PER_BOOKING, 10);

    const indexes = SeatLock.schema.indexes();
    const ttl = indexes.find(([def, opts]) => def.expiresAt === 1 && opts?.expireAfterSeconds === 0);
    assert.ok(ttl, "SeatLock must define TTL index on expiresAt with expireAfterSeconds: 0");

    const invalid = new SeatLock({
      show: oid(),
      user: oid(),
      seats: Array.from({ length: 11 }, (_, i) => `A${i + 1}`),
      expiresAt: new Date(Date.now() + 60000),
    });
    assert.ok(invalid.validateSync()?.errors?.seats, "Must reject >10 seats per lock");
  });

  test("2. SeatLayoutVersion schema enforces unique (screen, version) index", () => {
    const indexes = SeatLayoutVersion.schema.indexes();
    const uniqueIdx = indexes.find(
      ([def, opts]) => def.screen === 1 && def.version === 1 && opts?.unique === true
    );
    assert.ok(uniqueIdx, "SeatLayoutVersion must enforce unique { screen: 1, version: 1 }");

    const snap = new SeatLayoutVersion({
      screen: oid(),
      version: 1,
      totalRows: 1,
      totalColumns: 2,
      totalSeats: 2,
      rows: [],
    });
    assert.equal(snap.validateSync(), undefined);
  });

  test("3. Seat normalization & authoritative pricing reject invalid, aisle, pillar, maintenance, and blocked seats", () => {
    assert.equal(normalizeRequestedSeats([]).valid, false);
    assert.equal(
      normalizeRequestedSeats(Array.from({ length: 11 }, (_, i) => `A${i + 1}`)).valid,
      false
    );
    assert.deepEqual(normalizeRequestedSeats(["a1", " A1 ", "b1"]), {
      valid: true,
      seats: ["A1", "B1"],
    });

    const show = {
      pricing: { regular: 150, premium: 200, recliner: 350 },
      pricingTiers: [{ category: "Balcony", price: 190 }],
    };

    // pricingTiers wins over pricing.premium
    assert.equal(resolveSeatPrice(show, { category: "Balcony", priceTier: "premium" }), 190);
    assert.equal(resolveSeatPrice(show, { category: "First Class", priceTier: "regular" }), 150);

    // Valid active seats
    const ok = buildAuthoritativePricing(show, sampleLayoutDoc, ["A1", "B1"]);
    assert.equal(ok.valid, true);
    assert.equal(ok.subtotal, 340); // 190 + 150
    assert.equal(ok.totalAmount, 340);
    assert.equal(ok.seatSnapshots.length, 2);

    // Reject non-existent, aisle, pillar, maintenance, blocked
    assert.equal(buildAuthoritativePricing(show, sampleLayoutDoc, ["Z9"]).valid, false);
    assert.equal(buildAuthoritativePricing(show, sampleLayoutDoc, ["AISLE_A_3"]).valid, false);
    assert.equal(buildAuthoritativePricing(show, sampleLayoutDoc, ["PILLAR_B_2"]).valid, false);
    assert.equal(buildAuthoritativePricing(show, sampleLayoutDoc, ["A3"]).valid, false);
    assert.equal(buildAuthoritativePricing(show, sampleLayoutDoc, ["B2"]).valid, false);
  });

  test("4. Concurrent lockSeats: Two customers racing for overlapping seat A2 serialize safely (1 wins, 1 gets 409)", async () => {
    const sim = createShowLockSimulator();
    const showId = oid().toString();
    const activeLocks = [];

    const tryLock = (userId, seats) =>
      runWithShowLock({
        showId,
        mongooseLib: sim.mongooseLib,
        sleepFn: () => Promise.resolve(),
        ShowModel: {
          async findByIdAndUpdate(id, _u, { session }) {
            await session.lockShow(String(id));
            return { _id: id, status: "Available", bookedSeats: [] };
          },
        },
        operation: async ({ session }) => {
          const conflict = activeLocks.some(
            (l) => l.user !== userId && l.seats.some((s) => seats.includes(s))
          );
          if (conflict) {
            throw new ScheduleTransactionError(409, "Seat already locked");
          }
          await new Promise((r) => setTimeout(r, 15));
          activeLocks.push({ user: userId, seats });
          return { userId, seats };
        },
      });

    const results = await Promise.allSettled([
      tryLock("user_1", ["A1", "A2"]),
      tryLock("user_2", ["A2", "B1"]),
    ]);

    assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
    assert.equal(results.filter((r) => r.status === "rejected").length, 1);
    assert.equal(results.find((r) => r.status === "rejected").reason.statusCode, 409);
    assert.equal(activeLocks.length, 1);
    assert.ok(sim.getConflicts() >= 1);
  });

  test("5. confirmBooking: Payment failure immediately releases held seats and returns 402", async () => {
    let deletedFilter = null;
    await withStubs(
      [
        [
          SeatLock,
          "deleteMany",
          async (filter) => {
            deletedFilter = filter;
            return { deletedCount: 1 };
          },
        ],
      ],
      async () => {
        const showId = oid().toString();
        const userId = oid();
        const { req, res } = mockReqRes({
          body: { showId, seats: ["A1"], paymentStatus: "failed" },
          user: { _id: userId, name: "Alice", email: "a@example.com" },
        });
        await confirmBooking(req, res, (err) => { assert.fail(err); });
        assert.equal(res.statusCode, 402);
        assert.equal(deletedFilter.show, showId);
        assert.equal(deletedFilter.user.toString(), userId.toString());
      }
    );
  });

  test("6. confirmBooking: Rejects expired/missing lock with 409 and never touches bookedSeats", async () => {
    const sim = createShowLockSimulator();
    const showId = oid().toString();
    const origReady = mongoose.connection.readyState;
    const origStart = mongoose.startSession;

    await withStubs(
      [
        [
          Show,
          "findByIdAndUpdate",
          async (id, _u, { session }) => {
            await session.lockShow(String(id));
            return { _id: id, status: "Available", bookedSeats: [] };
          },
        ],
        [SeatLock, "findOne", () => ({ session: async () => null })],
      ],
      async () => {
        mongoose.connection.readyState = 1;
        mongoose.startSession = sim.mongooseLib.startSession;
        try {
          const { req, res } = mockReqRes({
            body: { showId, seats: ["A1"], paymentMethod: "UPI" },
            user: { _id: oid(), name: "Bob", email: "b@example.com" },
          });
          await confirmBooking(req, res, (err) => { assert.fail(err); });
          assert.equal(res.statusCode, 409);
          assert.match(res.body.message, /expired/i);
        } finally {
          mongoose.connection.readyState = origReady;
          mongoose.startSession = origStart;
        }
      }
    );
  });

  test("7. confirmBooking: Uses authoritative server-side pricing and stores layoutVersionId + seatSnapshots", async () => {
    const sim = createShowLockSimulator();
    const showId = oid();
    const screenId = oid();
    const movieId = oid();
    const theatreId = oid();
    const userId = oid();
    const lockExpires = new Date(Date.now() + 8 * 60 * 1000);
    let createdBookingDoc = null;
    let showUpdateDoc = null;
    let lockDeleted = false;

    const showDoc = {
      _id: showId,
      movie: movieId,
      theatre: theatreId,
      screen: screenId,
      screenName: "Screen 1 - Sri Ganesh",
      showDate: "2026-12-25",
      showTime: "06:00 PM",
      status: "Available",
      pricing: { regular: 150, premium: 200, recliner: 350 },
      pricingTiers: [{ category: "Balcony", price: 190 }],
      bookedSeats: [],
      layoutVersionId: sampleLayoutDoc._id,
      layoutVersion: 2,
      totalSeats: 5,
    };

    const origReady = mongoose.connection.readyState;
    const origStart = mongoose.startSession;

    await withStubs(
      [
        [
          Show,
          "findByIdAndUpdate",
          async (id, update, { session }) => {
            if (update?.$inc?.lockVersion) {
              await session.lockShow(String(id));
              return showDoc;
            }
            showUpdateDoc = update;
            return showDoc;
          },
        ],
        [
          SeatLock,
          "findOne",
          () => ({
            session: async () => ({
              _id: oid(),
              show: showId,
              user: userId,
              seats: ["A1", "B1"],
              expiresAt: lockExpires,
            }),
          }),
        ],
        [SeatLock, "deleteMany", async () => { lockDeleted = true; return { deletedCount: 1 }; }],
        [SeatLayoutVersion, "findById", () => ({ session: async () => sampleLayoutDoc })],
        [Movie, "findById", () => ({ session: async () => ({ _id: movieId, title: "Leo", image: "leo.jpg" }) })],
        [Theatre, "findById", () => ({ session: async () => ({ _id: theatreId, name: "Sri Ganesh", location: "Sivakasi" }) })],
        [
          Booking,
          "create",
          async (docs) => {
            createdBookingDoc = docs[0];
            return docs;
          },
        ],
      ],
      async () => {
        mongoose.connection.readyState = 1;
        mongoose.startSession = sim.mongooseLib.startSession;
        try {
          // Send tampered totalAmount: 1 — backend must ignore and compute 190 + 150 = 340
          const { req, res } = mockReqRes({
            body: {
              showId: showId.toString(),
              seats: ["A1", "B1"],
              paymentMethod: "UPI",
              totalAmount: 1,
            },
            user: { _id: userId, name: "Priya", email: "priya@example.com", phone: "9999999999" },
          });
          await confirmBooking(req, res, (err) => { assert.fail(err); });
          assert.equal(res.statusCode, 201);
          assert.equal(createdBookingDoc.totalAmount, 340, "Server must enforce authoritative pricing");
          assert.equal(createdBookingDoc.layoutVersion, 2);
          assert.equal(createdBookingDoc.layoutVersionId.toString(), sampleLayoutDoc._id.toString());
          assert.equal(createdBookingDoc.screen.toString(), screenId.toString());
          assert.equal(createdBookingDoc.seatSnapshots.length, 2);
          assert.equal(lockDeleted, true);
          assert.deepEqual(showUpdateDoc.$addToSet.bookedSeats.$each, ["A1", "B1"]);
          const qr = JSON.parse(createdBookingDoc.qrData);
          assert.equal(qr.layoutVersion, 2);
          assert.equal(qr.amount, 340);
        } finally {
          mongoose.connection.readyState = origReady;
          mongoose.startSession = origStart;
        }
      }
    );
  });

  test("8. getShowSeatMap: Reports booked, locked, locked_by_me, maintenance, blocked, aisle, pillar accurately", async () => {
    const showId = oid();
    const myUserId = oid();
    const otherUserId = oid();
    const showDoc = {
      _id: showId,
      screen: oid(),
      screenName: "Screen 1",
      showDate: "2026-12-25",
      showTime: "06:00 PM",
      status: "Available",
      pricing: { regular: 150, premium: 200, recliner: 350 },
      pricingTiers: [{ category: "Balcony", price: 190 }],
      bookedSeats: ["A1"],
      layoutVersionId: sampleLayoutDoc._id,
      totalSeats: 5,
    };

    const populateChain = (doc) => ({
      populate() { return this; },
      then(resolve, reject) { return Promise.resolve(doc).then(resolve, reject); },
    });

    await withStubs(
      [
        [Show, "findById", () => populateChain(showDoc)],
        [SeatLayoutVersion, "findById", async () => sampleLayoutDoc],
        [
          SeatLock,
          "find",
          async () => [
            { user: myUserId, seats: ["A2"], expiresAt: new Date(Date.now() + 300000) },
            { user: otherUserId, seats: ["B1"], expiresAt: new Date(Date.now() + 300000) },
          ],
        ],
      ],
      async () => {
        const { req, res } = mockReqRes({
          params: { showId: showId.toString() },
          user: { _id: myUserId },
        });
        await getShowSeatMap(req, res, (err) => { assert.fail(err); });
        assert.equal(res.statusCode, 200);
        const byId = new Map();
        for (const r of res.body.layout.rows) {
          for (const s of r.seats) byId.set(s.seatNumber, s.seatStatus);
        }
        assert.equal(byId.get("A1"), "booked");
        assert.equal(byId.get("A2"), "locked_by_me");
        assert.equal(byId.get("A3"), "maintenance");
        assert.equal(byId.get("AISLE_A_3"), "aisle");
        assert.equal(byId.get("B1"), "locked");
        assert.equal(byId.get("B2"), "blocked");
        assert.equal(byId.get("PILLAR_B_2"), "pillar");
        assert.ok(res.body.myLockExpiresAt);
        assert.equal(res.body.lockDurationMinutes, 8);
      }
    );
  });

  test("9. synthesizeLegacyRows & releaseSeats work cleanly for legacy shows and idempotent unlock", async () => {
    const legacy = synthesizeLegacyRows(40);
    assert.equal(legacy.totalRows, 5);
    assert.equal(legacy.totalColumns, 8);
    assert.equal(legacy.totalSeats, 40);

    await withStubs(
      [[SeatLock, "deleteMany", async () => ({ deletedCount: 0 })]],
      async () => {
        const { req, res } = mockReqRes({
          params: { showId: oid().toString() },
          user: { _id: oid() },
        });
        await releaseSeats(req, res, (err) => { assert.fail(err); });
        assert.equal(res.statusCode, 200);
        assert.equal(res.body.releasedCount, 0);
      }
    );
  });

  test("10. lockSeats fails closed (503) when database is disconnected", async () => {
    const origReady = mongoose.connection.readyState;
    mongoose.connection.readyState = 0;
    try {
      const { req, res } = mockReqRes({
        params: { showId: oid().toString() },
        body: { seats: ["A1"] },
        user: { _id: oid() },
      });
      await lockSeats(req, res, (err) => { assert.fail(err); });
      assert.equal(res.statusCode, 503);
    } finally {
      mongoose.connection.readyState = origReady;
    }
  });
});
