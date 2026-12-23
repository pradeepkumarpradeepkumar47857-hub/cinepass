import { test, describe, before, after } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import "dotenv/config";

import City from "../models/City.js";
import Theatre from "../models/Theatre.js";
import Screen from "../models/Screen.js";
import SeatLayout from "../models/SeatLayout.js";
import Show from "../models/Show.js";
import Movie from "../models/Movie.js";
import User from "../models/User.js";
import Booking from "../models/Booking.js";

import {
  parseDurationMinutes,
  parseTimeString,
  parseShowDateTimeInterval,
  checkIntervalOverlap,
} from "../utils/timeUtils.js";

import {
  createScreen,
  getScreensByTheatre,
  getScreenById,
  updateScreen,
  updateScreenStatus,
  deleteScreen,
  createSeatLayout,
  getSeatLayout,
  updateSeatLayout,
} from "../controllers/screenController.js";

import {
  createShow,
  updateShow,
  getShows,
} from "../controllers/showController.js";

import {
  verifyTheatreAccess,
  verifyScreenAccess,
  verifyShowAccess,
} from "../middleware/rbacMiddleware.js";

// Helper to mock Express req and res
const mockReqRes = (params = {}, body = {}, query = {}, user = null) => {
  const req = {
    params,
    body,
    query,
    user,
    headers: {},
  };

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

describe("CinePass Phase 2 - Screen, Seat Layout & Showtime Conflict Tests", () => {
  let isDbConnected = false;
  let testCityA;
  let testCityB;
  let testTheatre1;
  let testTheatre2;
  let testMovie;
  let testScreen1;
  let testScreen2;

  before(async () => {
    const uri = process.env.MONGO_URI;
    if (uri) {
      try {
        await mongoose.connect(uri);
        isDbConnected = mongoose.connection.readyState === 1;
        console.log(`[Phase 2 Tests]: Connected to MongoDB (${isDbConnected})`);
      } catch (err) {
        console.warn(`[Phase 2 Tests Warning]: MongoDB connection error: ${err.message}`);
      }
    }

    if (isDbConnected) {
      // Create isolated test fixture data
      testCityA = await City.create({
        name: "Test City Sivakasi",
        slug: "test-city-sivakasi-" + Date.now(),
        state: "Tamil Nadu",
      });

      testCityB = await City.create({
        name: "Test City Madurai",
        slug: "test-city-madurai-" + Date.now(),
        state: "Tamil Nadu",
      });

      testTheatre1 = await Theatre.create({
        name: "Test Theatre Alpha",
        slug: "test-theatre-alpha-" + Date.now(),
        location: "Chairman Thangaiya Road",
        city: testCityA.name,
        cityId: testCityA._id,
      });

      testTheatre2 = await Theatre.create({
        name: "Test Theatre Beta",
        slug: "test-theatre-beta-" + Date.now(),
        location: "Kamarajapuram",
        city: testCityB.name,
        cityId: testCityB._id,
      });

      testMovie = await Movie.create({
        title: "Test Blockbuster Movie",
        slug: "test-blockbuster-" + Date.now(),
        duration: "2h 44m",
        price: 180,
      });
    }
  });

  after(async () => {
    if (isDbConnected) {
      // Teardown test fixtures
      if (testTheatre1) {
        const screens = await Screen.find({ theatre: { $in: [testTheatre1._id, testTheatre2._id] } });
        const screenIds = screens.map((s) => s._id);
        await SeatLayout.deleteMany({ screen: { $in: screenIds } });
        await Show.deleteMany({ theatre: { $in: [testTheatre1._id, testTheatre2._id] } });
        await Screen.deleteMany({ _id: { $in: screenIds } });
        await Theatre.deleteMany({ _id: { $in: [testTheatre1._id, testTheatre2._id] } });
      }
      if (testMovie) {
        await Movie.deleteMany({ _id: testMovie._id });
      }
      if (testCityA) {
        await City.deleteMany({ _id: { $in: [testCityA._id, testCityB._id] } });
      }
      await mongoose.disconnect();
      console.log("[Phase 2 Tests Teardown]: Database disconnected.");
    }
  });

  // TEST 1: Time & Interval Utilities
  test("1. Time Utilities: Duration parsing, cleaning buffer, timezone, and midnight crossing", () => {
    // Duration parsing
    assert.equal(parseDurationMinutes("2h 44m"), 164);
    assert.equal(parseDurationMinutes("2h"), 120);
    assert.equal(parseDurationMinutes("150m"), 150);
    assert.equal(parseDurationMinutes("2 hrs 30 mins"), 150);
    assert.equal(parseDurationMinutes(135), 135);

    // Time parsing
    assert.deepEqual(parseTimeString("06:30 PM"), { hours: 18, minutes: 30 });
    assert.deepEqual(parseTimeString("11:45 PM"), { hours: 23, minutes: 45 });
    assert.deepEqual(parseTimeString("12:15 AM"), { hours: 0, minutes: 15 });

    // Show crossing midnight (e.g. 11:30 PM with 150m duration + 20m buffer = 170m)
    const interval = parseShowDateTimeInterval("2026-11-06", "11:30 PM", 150, 20);
    assert.ok(interval.startDateTime instanceof Date);
    assert.ok(interval.endDateTime instanceof Date);
    // End time should be exactly 170 minutes after start time
    const diffMinutes = (interval.endDateTime.getTime() - interval.startDateTime.getTime()) / (60 * 1000);
    assert.equal(diffMinutes, 170);

    // Interval overlap logic
    // Show A: 18:00 - 21:00
    // Show B: 20:30 - 23:30 (Overlaps A)
    // Show C: 21:15 - 23:45 (Does NOT overlap A)
    const tA_start = new Date("2026-11-06T18:00:00Z");
    const tA_end = new Date("2026-11-06T21:00:00Z");
    const tB_start = new Date("2026-11-06T20:30:00Z");
    const tB_end = new Date("2026-11-06T23:30:00Z");
    const tC_start = new Date("2026-11-06T21:15:00Z");
    const tC_end = new Date("2026-11-06T23:45:00Z");

    assert.equal(checkIntervalOverlap(tA_start, tA_end, tB_start, tB_end), true, "A and B must overlap");
    assert.equal(checkIntervalOverlap(tA_start, tA_end, tC_start, tC_end), false, "A and C must not overlap");
  });

  // TEST 2: Screen CRUD & Theatre-to-Screen Relationship
  test("2. Screen CRUD: Create, get by theatre, get by ID, update, toggle status", async () => {
    if (!isDbConnected) return;

    // 1. Create Screen 1
    const { req: req1, res: res1 } = mockReqRes(
      { theatreId: testTheatre1._id.toString() },
      {
        screenNumber: 1,
        screenName: "Screen 1 - Sri Ganesh",
        screenType: "4K Laser",
        soundFormat: "Dolby Atmos",
        capacity: 320,
      }
    );
    await createScreen(req1, res1, (err) => { assert.fail(err); });
    assert.equal(res1.statusCode, 201);
    assert.equal(res1.body.success, true);
    assert.equal(res1.body.screen.screenNumber, 1);
    testScreen1 = res1.body.screen;

    // 2. Create Screen 2 in same theatre
    const { req: req2, res: res2 } = mockReqRes(
      { theatreId: testTheatre1._id.toString() },
      {
        screenNumber: 2,
        screenName: "Screen 2 - Bala Ganesh",
        screenType: "2K",
        soundFormat: "Dolby 7.1",
        capacity: 280,
      }
    );
    await createScreen(req2, res2, (err) => { assert.fail(err); });
    assert.equal(res2.statusCode, 201);
    testScreen2 = res2.body.screen;

    // 3. List Screens belonging to theatre
    const { req: reqList, res: resList } = mockReqRes(
      { theatreId: testTheatre1._id.toString() }
    );
    await getScreensByTheatre(reqList, resList, (err) => { assert.fail(err); });
    assert.equal(resList.statusCode, 200);
    assert.equal(resList.body.count, 2);

    // 4. Get Screen by ID
    const { req: reqGet, res: resGet } = mockReqRes({ screenId: testScreen1._id.toString() });
    await getScreenById(reqGet, resGet, (err) => { assert.fail(err); });
    assert.equal(resGet.statusCode, 200);
    assert.equal(resGet.body.screen.screenName, "Screen 1 - Sri Ganesh");

    // 5. Update Screen details
    const { req: reqUp, res: resUp } = mockReqRes(
      { screenId: testScreen1._id.toString() },
      { screenName: "Screen 1 - Sri Ganesh (Upgraded)" }
    );
    await updateScreen(reqUp, resUp, (err) => { assert.fail(err); });
    assert.equal(resUp.statusCode, 200);
    assert.equal(resUp.body.screen.screenName, "Screen 1 - Sri Ganesh (Upgraded)");

    // 6. Toggle Status
    const { req: reqStat, res: resStat } = mockReqRes(
      { screenId: testScreen1._id.toString() },
      { isActive: false }
    );
    await updateScreenStatus(reqStat, resStat, (err) => { assert.fail(err); });
    assert.equal(resStat.statusCode, 200);
    assert.equal(resStat.body.screen.isActive, false);

    // Re-activate
    const { req: reqStat2, res: resStat2 } = mockReqRes(
      { screenId: testScreen1._id.toString() },
      { isActive: true }
    );
    await updateScreenStatus(reqStat2, resStat2, (err) => { assert.fail(err); });
    assert.equal(resStat2.body.screen.isActive, true);
  });

  // TEST 3: Duplicate Screen Number & Reassignment Rejection
  test("3. Screen Validation: Duplicate screenNumber in same theatre rejected; theatre reassignment blocked", async () => {
    if (!isDbConnected) return;

    // Attempt to create duplicate Screen 1 in testTheatre1
    const { req: reqDup, res: resDup } = mockReqRes(
      { theatreId: testTheatre1._id.toString() },
      {
        screenNumber: 1,
        screenName: "Duplicate Screen 1",
        capacity: 200,
      }
    );
    await createScreen(reqDup, resDup, (err) => { assert.fail(err); });
    assert.equal(resDup.statusCode, 409, "Must return 409 Conflict for duplicate screenNumber");

    // Attempt to reassign screen to testTheatre2
    const { req: reqReassign, res: resReassign } = mockReqRes(
      { screenId: testScreen1._id.toString() },
      { theatreId: testTheatre2._id.toString() }
    );
    await updateScreen(reqReassign, resReassign, (err) => { assert.fail(err); });
    assert.equal(resReassign.statusCode, 400, "Must return 400 Bad Request for theatre reassignment");
  });

  // TEST 4: Seat Layout CRUD & Validation
  test("4. Seat Layout CRUD: Create, coordinate bounds, duplicate seat ID rejection, duplicate coordinate rejection, seat count consistency", async () => {
    if (!isDbConnected) return;

    // 1. Rejection: Duplicate seat ID (two "A1" seats)
    const { req: reqDupSeat, res: resDupSeat } = mockReqRes(
      { screenId: testScreen1._id.toString() },
      {
        totalRows: 1,
        totalColumns: 2,
        totalSeats: 2,
        rows: [
          {
            rowLabel: "A",
            rowIndex: 1,
            seats: [
              { seatNumber: "A1", colIndex: 1, rowIndex: 1, type: "seat" },
              { seatNumber: "A1", colIndex: 2, rowIndex: 1, type: "seat" },
            ],
          },
        ],
      }
    );
    await createSeatLayout(reqDupSeat, resDupSeat, (err) => { assert.fail(err); });
    assert.equal(resDupSeat.statusCode, 400, "Must reject duplicate seatNumber 'A1'");

    // 2. Rejection: Duplicate occupied coordinates (two items at row 1, col 1)
    const { req: reqDupCoord, res: resDupCoord } = mockReqRes(
      { screenId: testScreen1._id.toString() },
      {
        totalRows: 1,
        totalColumns: 2,
        totalSeats: 2,
        rows: [
          {
            rowLabel: "A",
            rowIndex: 1,
            seats: [
              { seatNumber: "A1", colIndex: 1, rowIndex: 1, type: "seat" },
              { seatNumber: "A2", colIndex: 1, rowIndex: 1, type: "seat" },
            ],
          },
        ],
      }
    );
    await createSeatLayout(reqDupCoord, resDupCoord, (err) => { assert.fail(err); });
    assert.equal(resDupCoord.statusCode, 400, "Must reject duplicate coordinate (1, 1)");

    // 3. Rejection: Seat count inconsistency (totalSeats: 50 declared, but only 2 bookable seats)
    const { req: reqCountMismatch, res: resCountMismatch } = mockReqRes(
      { screenId: testScreen1._id.toString() },
      {
        totalRows: 1,
        totalColumns: 2,
        totalSeats: 50,
        rows: [
          {
            rowLabel: "A",
            rowIndex: 1,
            seats: [
              { seatNumber: "A1", colIndex: 1, rowIndex: 1, type: "seat" },
              { seatNumber: "A2", colIndex: 2, rowIndex: 1, type: "seat" },
            ],
          },
        ],
      }
    );
    await createSeatLayout(reqCountMismatch, resCountMismatch, (err) => { assert.fail(err); });
    assert.equal(resCountMismatch.statusCode, 400, "Must reject totalSeats mismatch");

    // 4. Valid Layout Creation: Rows, seats, aisles, pillars, and accessible seat
    const validRows = [
      {
        rowLabel: "A",
        rowIndex: 1,
        category: "Balcony",
        priceTier: "premium",
        seats: [
          { seatNumber: "A1", colIndex: 1, rowIndex: 1, type: "seat", status: "active" },
          { seatNumber: "A2", colIndex: 2, rowIndex: 1, type: "seat", status: "active" },
          { seatNumber: "AISLE_1", colIndex: 3, rowIndex: 1, type: "aisle", status: "active" },
          { seatNumber: "A3", colIndex: 4, rowIndex: 1, type: "seat", status: "active", isAccessible: true },
        ],
      },
      {
        rowLabel: "B",
        rowIndex: 2,
        category: "First Class",
        priceTier: "regular",
        seats: [
          { seatNumber: "B1", colIndex: 1, rowIndex: 2, type: "seat", status: "active" },
          { seatNumber: "PILLAR_1", colIndex: 2, rowIndex: 2, type: "pillar", status: "blocked" },
          { seatNumber: "AISLE_2", colIndex: 3, rowIndex: 2, type: "aisle", status: "active" },
          { seatNumber: "B2", colIndex: 4, rowIndex: 2, type: "seat", status: "maintenance" },
        ],
      },
    ];

    const { req: reqValid, res: resValid } = mockReqRes(
      { screenId: testScreen1._id.toString() },
      {
        totalRows: 2,
        totalColumns: 4,
        totalSeats: 5, // A1, A2, A3, B1, B2 = 5 bookable seats
        rows: validRows,
      }
    );
    await createSeatLayout(reqValid, resValid, (err) => { assert.fail(err); });
    assert.equal(resValid.statusCode, 201);
    assert.equal(resValid.body.layout.version, 1);
    assert.equal(resValid.body.layout.totalSeats, 5);

    // 5. Get Layout
    const { req: reqGetLay, res: resGetLay } = mockReqRes({ screenId: testScreen1._id.toString() });
    await getSeatLayout(reqGetLay, resGetLay, (err) => { assert.fail(err); });
    assert.equal(resGetLay.statusCode, 200);
    assert.equal(resGetLay.body.layout.rows.length, 2);

    // 6. Safe Update: Increments version to 2
    const { req: reqUpLay, res: resUpLay } = mockReqRes(
      { screenId: testScreen1._id.toString() },
      {
        totalRows: 2,
        totalColumns: 4,
        totalSeats: 5,
        rows: validRows,
      }
    );
    await updateSeatLayout(reqUpLay, resUpLay, (err) => { assert.fail(err); });
    assert.equal(resUpLay.statusCode, 200);
    assert.equal(resUpLay.body.layout.version, 2, "Layout version must increment to 2");
  });

  // TEST 5: Active-Show Protection on Layout Modification
  test("5. Seat Layout Safety Guard: Rejects layout modification when active shows have booked seats", async () => {
    if (!isDbConnected) return;

    // Create a show on testScreen1 with booked seats
    const showWithBookings = await Show.create({
      movie: testMovie._id,
      theatre: testTheatre1._id,
      screen: testScreen1._id,
      showDate: "2026-11-20",
      showTime: "06:00 PM",
      screenName: testScreen1.screenName,
      bookedSeats: ["A1", "A2"],
      totalSeats: 5,
      status: "Available",
    });

    // Attempt to update layout
    const { req: reqGuard, res: resGuard } = mockReqRes(
      { screenId: testScreen1._id.toString() },
      {
        totalRows: 2,
        totalColumns: 4,
        totalSeats: 5,
        rows: [],
      }
    );
    await updateSeatLayout(reqGuard, resGuard, (err) => { assert.fail(err); });
    assert.equal(resGuard.statusCode, 409, "Must return 409 Conflict when active shows have booked customer seats");

    // Clean up show
    await Show.findByIdAndDelete(showWithBookings._id);
  });

  // TEST 6: Showtime Screen Assignment & Overlap Conflict Validation
  test("6. Showtime Conflict Guard: Rejects overlapping shows on same screen; accepts simultaneous shows on different screens", async () => {
    if (!isDbConnected) return;

    // 1. Create Show 1 on Screen 1 at 06:00 PM (Duration 2h 44m = 164m + 20m buffer = 184m -> ends ~09:04 PM)
    const { req: reqShow1, res: resShow1 } = mockReqRes(
      {},
      {
        movie: testMovie._id.toString(),
        theatre: testTheatre1._id.toString(),
        screen: testScreen1._id.toString(),
        showDate: "2026-11-25",
        showTime: "06:00 PM",
      }
    );
    await createShow(reqShow1, resShow1, (err) => { assert.fail(err); });
    assert.equal(resShow1.statusCode, 201);
    const createdShow1 = resShow1.body.show;
    assert.ok(createdShow1.startDateTime);
    assert.ok(createdShow1.endDateTime);

    // 2. Attempt Overlapping Show 2 on SAME Screen 1 at 07:30 PM (inside 06:00 PM - 09:04 PM window)
    const { req: reqOverlap, res: resOverlap } = mockReqRes(
      {},
      {
        movie: testMovie._id.toString(),
        theatre: testTheatre1._id.toString(),
        screen: testScreen1._id.toString(),
        showDate: "2026-11-25",
        showTime: "07:30 PM",
      }
    );
    await createShow(reqOverlap, resOverlap, (err) => { assert.fail(err); });
    assert.equal(resOverlap.statusCode, 409, "Must return 409 Conflict for overlapping show on same screen");
    assert.ok(resOverlap.body.conflict);

    // 3. Simultaneous Show on DIFFERENT Screen (Screen 2) at 06:00 PM -> Must SUCCEED!
    const { req: reqDiffScreen, res: resDiffScreen } = mockReqRes(
      {},
      {
        movie: testMovie._id.toString(),
        theatre: testTheatre1._id.toString(),
        screen: testScreen2._id.toString(),
        showDate: "2026-11-25",
        showTime: "06:00 PM",
      }
    );
    await createShow(reqDiffScreen, resDiffScreen, (err) => { assert.fail(err); });
    assert.equal(resDiffScreen.statusCode, 201, "Simultaneous show on different screen must succeed");

    // 4. Non-overlapping show on Screen 1 at 09:30 PM (after 09:04 PM) -> Must SUCCEED!
    const { req: reqAfter, res: resAfter } = mockReqRes(
      {},
      {
        movie: testMovie._id.toString(),
        theatre: testTheatre1._id.toString(),
        screen: testScreen1._id.toString(),
        showDate: "2026-11-25",
        showTime: "09:30 PM",
      }
    );
    await createShow(reqAfter, resAfter, (err) => { assert.fail(err); });
    assert.equal(resAfter.statusCode, 201, "Show after cleaning buffer must succeed");
  });

  // TEST 7: Theatre / Screen Mismatch Rejection
  test("7. Theatre/Screen Mismatch: Rejects show if screen does not belong to the theatre", async () => {
    if (!isDbConnected) return;

    // testScreen1 belongs to testTheatre1. Attempting to schedule in testTheatre2 must fail.
    const { req: reqMismatch, res: resMismatch } = mockReqRes(
      {},
      {
        movie: testMovie._id.toString(),
        theatre: testTheatre2._id.toString(),
        screen: testScreen1._id.toString(),
        showDate: "2026-11-28",
        showTime: "10:00 AM",
      }
    );
    await createShow(reqMismatch, resMismatch, (err) => { assert.fail(err); });
    assert.equal(resMismatch.statusCode, 400, "Must return 400 Bad Request for Theatre/Screen mismatch");
    assert.match(resMismatch.body.message, /mismatch/i);
  });

  // TEST 8: Role-based Authorization (RBAC)
  test("8. Role Authorization: super_admin, legacy admin, city_admin, theatre_admin, customer scoping", async () => {
    if (!isDbConnected) return;

    const superAdminUser = { role: "super_admin" };
    const legacyAdminUser = { role: "admin" };
    const cityAdminUser = { role: "city_admin", city: testCityA._id };
    const theatreAdminUser = { role: "theatre_admin", theatre: testTheatre1._id };
    const customerUser = { role: "customer" };

    const middleware = verifyTheatreAccess("theatreId");

    // 1. Super Admin: Allowed
    let next1 = false;
    await middleware({ user: superAdminUser, params: { theatreId: testTheatre1._id.toString() } }, {}, () => { next1 = true; });
    assert.equal(next1, true, "super_admin must be allowed");

    // 2. Legacy Admin: Allowed
    let next2 = false;
    await middleware({ user: legacyAdminUser, params: { theatreId: testTheatre1._id.toString() } }, {}, () => { next2 = true; });
    assert.equal(next2, true, "legacy admin must be allowed");

    // 3. City Admin: Allowed for testTheatre1 in testCityA
    let next3 = false;
    await middleware({ user: cityAdminUser, params: { theatreId: testTheatre1._id.toString() } }, {}, () => { next3 = true; });
    assert.equal(next3, true, "city_admin must be allowed for theatre in their assigned city");

    // 4. City Admin: Rejected for testTheatre2 in testCityB
    let resCityBlock = mockReqRes().res;
    await middleware({ user: cityAdminUser, params: { theatreId: testTheatre2._id.toString() } }, resCityBlock, () => {
      assert.fail("city_admin should be rejected for theatre outside assigned city");
    });
    assert.equal(resCityBlock.statusCode, 403, "city_admin must receive 403 for other city theatre");

    // 5. Theatre Admin: Allowed for testTheatre1
    let next5 = false;
    await middleware({ user: theatreAdminUser, params: { theatreId: testTheatre1._id.toString() } }, {}, () => { next5 = true; });
    assert.equal(next5, true, "theatre_admin must be allowed for assigned theatre");

    // 6. Theatre Admin: Rejected for testTheatre2
    let resTheatreBlock = mockReqRes().res;
    await middleware({ user: theatreAdminUser, params: { theatreId: testTheatre2._id.toString() } }, resTheatreBlock, () => {
      assert.fail("theatre_admin should be rejected for different theatre");
    });
    assert.equal(resTheatreBlock.statusCode, 403, "theatre_admin must receive 403 for different theatre");

    // 7. Customer: Rejected
    let resCustBlock = mockReqRes().res;
    await middleware({ user: customerUser, params: { theatreId: testTheatre1._id.toString() } }, resCustBlock, () => {
      assert.fail("customer should be rejected from management access");
    });
    assert.equal(resCustBlock.statusCode, 403, "customer must receive 403");
  });

  // TEST 9: Legacy Shows & Backward Compatibility
  test("9. Backward Compatibility: Legacy shows with screen=null remain queryable and valid", async () => {
    if (!isDbConnected) return;

    // Create legacy show with screen=null
    const legacyShow = await Show.create({
      movie: testMovie._id,
      theatre: testTheatre1._id,
      screen: null,
      showDate: "2026-11-30",
      showTime: "06:00 PM",
      screenName: "Legacy Screen (Atmos)",
      pricing: { regular: 180, premium: 220, recliner: 350 },
      bookedSeats: [],
      totalSeats: 40,
      status: "Available",
    });

    assert.equal(legacyShow.screen, null);
    assert.equal(legacyShow.screenId, null);

    // Query shows via API
    const { req: reqQuery, res: resQuery } = mockReqRes({}, {}, { theatreId: testTheatre1._id.toString() });
    await getShows(reqQuery, resQuery, (err) => { assert.fail(err); });
    assert.equal(resQuery.statusCode, 200);
    const foundLegacy = resQuery.body.shows.find((s) => s._id.toString() === legacyShow._id.toString());
    assert.ok(foundLegacy, "Legacy show without screen must be returned in show listing");
  });

  // TEST 10: Step 6A Movie and Theatre CRUD Regression
  test("10. Step 6A Regression: Movie and Theatre models, endpoints, and fields remain fully functional", async () => {
    if (!isDbConnected) return;

    // 1. Movie Query & Fields
    const movies = await Movie.find().limit(5);
    assert.ok(movies.length > 0, "Must have movies in database");
    const firstMovie = movies[0];
    assert.ok(firstMovie.title, "Movie has title");
    assert.ok(firstMovie.slug, "Movie has slug");
    assert.ok(firstMovie.price !== undefined, "Movie has price");

    // 2. Theatre Query & Fields
    const theatres = await Theatre.find().limit(5);
    assert.ok(theatres.length > 0, "Must have theatres in database");
    const firstTheatre = theatres[0];
    assert.ok(firstTheatre.name, "Theatre has name");
    assert.ok(firstTheatre.city, "Theatre has city");
    assert.ok(Array.isArray(firstTheatre.amenities), "Theatre has amenities array");

    // 3. Create, update and delete a regression check theatre
    const tempRegTheatre = await Theatre.create({
      name: "Regression Test Venue",
      slug: "regression-test-venue-" + Date.now(),
      location: "Anna Nagar, Chennai",
      city: "Chennai",
      amenities: ["Dolby Atmos", "4K Laser"],
    });
    assert.ok(tempRegTheatre._id);

    tempRegTheatre.name = "Regression Test Venue Updated";
    await tempRegTheatre.save();
    assert.equal(tempRegTheatre.name, "Regression Test Venue Updated");

    await Theatre.findByIdAndDelete(tempRegTheatre._id);
    const deletedCheck = await Theatre.findById(tempRegTheatre._id);
    assert.equal(deletedCheck, null, "Regression test theatre deleted cleanly");
  });
});
