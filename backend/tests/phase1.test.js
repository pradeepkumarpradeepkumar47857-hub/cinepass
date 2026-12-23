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
import { authorizeAdmin, authorizeRoles } from "../middleware/authMiddleware.js";

describe("CinePass Phase 1 - Backend Data Architecture Tests", () => {
  let isDbConnected = false;
  let testTheatreId;
  let testMovieId;
  let testScreenId;

  before(async () => {
    const uri = process.env.MONGO_URI;
    if (uri) {
      try {
        await mongoose.connect(uri);
        isDbConnected = mongoose.connection.readyState === 1;
        console.log(`[Test Setup]: Connected to MongoDB (${isDbConnected})`);
      } catch (err) {
        console.warn(`[Test Setup Warning]: Could not connect to MongoDB: ${err.message}. Running in schema validation mode.`);
      }
    }
  });

  after(async () => {
    // Clean up any test records created during testing
    if (isDbConnected) {
      if (testScreenId) {
        await SeatLayout.deleteMany({ screen: testScreenId });
        await Screen.deleteMany({ _id: testScreenId });
      }
      if (testTheatreId) {
        await Theatre.deleteMany({ slug: "test-theatre-phase1-temp" });
      }
      if (testMovieId) {
        await Movie.deleteMany({ slug: "test-movie-phase1-temp" });
      }
      await City.deleteMany({ slug: "test-city-phase1-temp" });
      await Show.deleteMany({ screenName: "Phase1 Test Screen" });
      await User.deleteMany({ email: { $in: ["test_superadmin_phase1@cinepass.com", "test_theatreadmin_phase1@cinepass.com"] } });
      await mongoose.disconnect();
      console.log("[Test Teardown]: Database disconnected cleanly.");
    }
  });

  // TEST 1: City Model
  test("1. City Model: Validates schema, slugs, tiers, and default Tamil Nadu state", async () => {
    const city = new City({
      name: "Sivakasi",
      slug: "sivakasi",
      state: "Tamil Nadu",
      tier: 2,
    });

    const validationError = city.validateSync();
    assert.equal(validationError, undefined, "City schema should validate without errors");
    assert.equal(city.name, "Sivakasi");
    assert.equal(city.slug, "sivakasi");
    assert.equal(city.state, "Tamil Nadu");
    assert.equal(city.tier, 2);
    assert.equal(city.isActive, true);

    // Required fields check
    const invalidCity = new City({});
    const err = invalidCity.validateSync();
    assert.ok(err.errors.name, "City name is required");
    assert.ok(err.errors.slug, "City slug is required");
  });

  // TEST 2: Screen-to-Theatre Relationship
  test("2. Screen Model: References Theatre and validates technical specs and virtuals", async () => {
    const dummyTheatreId = new mongoose.Types.ObjectId();
    const screen = new Screen({
      theatre: dummyTheatreId,
      screenNumber: 1,
      screenName: "Screen 1 - Sri Ganesh",
      screenType: "4K Laser",
      soundFormat: "Dolby Atmos",
      projectionType: "4K RGB Laser",
      capacity: 320,
    });

    const validationError = screen.validateSync();
    assert.equal(validationError, undefined, "Screen schema should validate without errors");
    assert.equal(screen.theatre.toString(), dummyTheatreId.toString());
    assert.equal(screen.screenNumber, 1);
    assert.equal(screen.screenName, "Screen 1 - Sri Ganesh");
    assert.equal(screen.capacity, 320);
    assert.equal(screen.soundFormat, "Dolby Atmos");
    assert.equal(screen.isActive, true);

    // Test virtual theatreId getter and setter
    assert.equal(screen.theatreId.toString(), dummyTheatreId.toString(), "screen.theatreId getter should return theatre ObjectId");
    const newTheatreId = new mongoose.Types.ObjectId();
    screen.theatreId = newTheatreId;
    assert.equal(screen.theatre.toString(), newTheatreId.toString(), "screen.theatreId setter should update screen.theatre");
  });

  // TEST 3: Unique Screen Number Per Theatre
  test("3. Screen Model: Enforces unique screenNumber per theatre index specification", async () => {
    const indexes = Screen.schema.indexes();
    const compoundUniqueIndex = indexes.find(
      ([idxDef, opts]) => idxDef.theatre === 1 && idxDef.screenNumber === 1 && opts?.unique === true
    );
    assert.ok(compoundUniqueIndex, "Screen schema must define compound unique index on { theatre: 1, screenNumber: 1 }");

    // If connected to live MongoDB, verify duplicate insertion rejection
    if (isDbConnected) {
      const tempTheatre = await Theatre.create({
        name: "Phase1 Temp Theatre",
        slug: "test-theatre-phase1-temp",
        location: "Chairman Thangaiya Road, Sivakasi",
        city: "Sivakasi",
      });
      testTheatreId = tempTheatre._id;

      const screen1 = await Screen.create({
        theatre: testTheatreId,
        screenNumber: 1,
        screenName: "Sri Ganesh",
        capacity: 300,
      });
      testScreenId = screen1._id;

      // Attempt duplicate screenNumber on same theatre
      await assert.rejects(
        async () => {
          await Screen.create({
            theatre: testTheatreId,
            screenNumber: 1,
            screenName: "Duplicate Screen 1",
            capacity: 250,
          });
        },
        /E11000|duplicate key/i,
        "Creating identical screenNumber in the same theatre must throw a duplicate key error"
      );

      // Verify same screenNumber in a DIFFERENT theatre is allowed
      const otherTheatreId = new mongoose.Types.ObjectId();
      const screenOtherTheatre = new Screen({
        theatre: otherTheatreId,
        screenNumber: 1,
        screenName: "Other Theatre Screen 1",
      });
      assert.equal(screenOtherTheatre.validateSync(), undefined, "Same screenNumber in different theatre must validate");
    }
  });

  // TEST 4: SeatLayout-to-Screen Relationship
  test("4. SeatLayout Model: Validates coordinate-based matrix, rows, aisles, pillars, and accessibility", async () => {
    const dummyScreenId = testScreenId || new mongoose.Types.ObjectId();

    const layout = new SeatLayout({
      screen: dummyScreenId,
      totalRows: 2,
      totalColumns: 4,
      totalSeats: 6,
      rows: [
        {
          rowLabel: "A",
          rowIndex: 1,
          category: "Balcony",
          priceTier: "premium",
          seats: [
            { seatNumber: "A1", colIndex: 1, rowIndex: 1, type: "seat", status: "active", isAccessible: false },
            { seatNumber: "A2", colIndex: 2, rowIndex: 1, type: "seat", status: "active", isAccessible: false },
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
      ],
      version: 1,
    });

    const validationError = layout.validateSync();
    assert.equal(validationError, undefined, "SeatLayout schema must validate without errors");
    assert.equal(layout.screen.toString(), dummyScreenId.toString());
    assert.equal(layout.rows.length, 2);
    assert.equal(layout.rows[0].seats[2].type, "aisle");
    assert.equal(layout.rows[1].seats[1].type, "pillar");
    assert.equal(layout.rows[1].seats[3].status, "maintenance");
    assert.equal(layout.rows[0].seats[3].isAccessible, true);

    // Verify virtual screenId
    assert.equal(layout.screenId.toString(), dummyScreenId.toString(), "layout.screenId virtual getter works");
  });

  // TEST 5: Backward Compatibility of Old Show Documents
  test("5. Show Model: Ensures legacy shows with null screen remain 100% valid and queryable", async () => {
    const dummyMovieId = new mongoose.Types.ObjectId();
    const dummyTheatreId = new mongoose.Types.ObjectId();

    // Legacy show document with no screen property
    const legacyShow = new Show({
      movie: dummyMovieId,
      theatre: dummyTheatreId,
      showDate: "Today",
      showTime: "06:00 PM",
      screenName: "Audi 1 (Dolby Atmos)",
      screenType: "4K Laser",
      pricing: { regular: 180, premium: 220, recliner: 350 },
      bookedSeats: ["A1", "A2"],
      totalSeats: 40,
      status: "Available",
    });

    const validationError = legacyShow.validateSync();
    assert.equal(validationError, undefined, "Legacy Show document without screen must be 100% valid");
    assert.equal(legacyShow.screen, null, "screen should default to null for legacy documents");
    assert.equal(legacyShow.screenId, null, "screenId virtual should return null when screen is null");
    assert.equal(legacyShow.screenName, "Audi 1 (Dolby Atmos)");
    assert.equal(legacyShow.pricing.regular, 180);

    // Enhanced show document with screenId reference and pricingTiers
    const dummyScreenId = new mongoose.Types.ObjectId();
    const modernShow = new Show({
      movie: dummyMovieId,
      theatre: dummyTheatreId,
      screen: dummyScreenId,
      showDate: "Tomorrow",
      showTime: "10:00 PM",
      screenName: "Screen 1 - Sri Ganesh",
      pricing: { regular: 190, premium: 250, recliner: 350 },
      pricingTiers: [
        { category: "Balcony", price: 190 },
        { category: "First Class", price: 150 },
      ],
      totalSeats: 300,
    });

    const modernValidationError = modernShow.validateSync();
    assert.equal(modernValidationError, undefined, "Modern Show document with screen reference must validate");
    assert.equal(modernShow.screen.toString(), dummyScreenId.toString());
    assert.equal(modernShow.screenId.toString(), dummyScreenId.toString());
    assert.equal(modernShow.pricingTiers.length, 2);
  });

  // TEST 6: User Role Hierarchy & Backward Compatibility
  test("6. User Model & RBAC: Validates role hierarchy and backward compatibility of admin accounts", async () => {
    // 1. Existing 'admin' role continues to validate
    const existingAdmin = new User({
      name: "Cinema Administrator",
      email: "admin@gmail.com",
      password: "adminpassword123",
      role: "admin",
    });
    assert.equal(existingAdmin.validateSync(), undefined, "Legacy 'admin' role must remain valid");

    // 2. New enterprise roles validate
    const rolesToTest = ["super_admin", "city_admin", "theatre_admin", "customer"];
    for (const r of rolesToTest) {
      const user = new User({
        name: `User ${r}`,
        email: `${r}@cinepass.com`,
        password: "password123",
        role: r,
        city: new mongoose.Types.ObjectId(),
        theatre: new mongoose.Types.ObjectId(),
      });
      assert.equal(user.validateSync(), undefined, `Role '${r}' with city and theatre must validate`);
      assert.ok(user.cityId, "cityId virtual getter works");
      assert.ok(user.theatreId, "theatreId virtual getter works");
    }

    // 3. Invalid role is rejected
    const invalidUser = new User({
      name: "Bad Role User",
      email: "bad@cinepass.com",
      password: "password123",
      role: "unauthorized_hacker",
    });
    const err = invalidUser.validateSync();
    assert.ok(err.errors.role, "Invalid role must fail enum validation");

    // 4. Test authorizeAdmin middleware with both legacy admin and super_admin
    let nextCalled = false;
    const reqLegacyAdmin = { user: { role: "admin" } };
    const reqSuperAdmin = { user: { role: "super_admin" } };
    const reqCustomer = { user: { role: "customer" } };
    const resForbidden = {
      statusCode: null,
      jsonPayload: null,
      status(code) {
        this.statusCode = code;
        return this;
      },
      json(obj) {
        this.jsonPayload = obj;
      },
    };

    authorizeAdmin(reqLegacyAdmin, {}, () => { nextCalled = true; });
    assert.equal(nextCalled, true, "Legacy 'admin' must pass authorizeAdmin");

    nextCalled = false;
    authorizeAdmin(reqSuperAdmin, {}, () => { nextCalled = true; });
    assert.equal(nextCalled, true, "'super_admin' must pass authorizeAdmin");

    authorizeAdmin(reqCustomer, resForbidden, () => { assert.fail("Customer should not pass authorizeAdmin"); });
    assert.equal(resForbidden.statusCode, 403, "Customer must be rejected with 403 Forbidden");
  });

  // TEST 7: Existing Theatre Schema Backward Compatibility
  test("7. Theatre Model: Preserves default city 'Chennai' while supporting optional cityId", async () => {
    const legacyTheatre = new Theatre({
      name: "PVR Grand Galaxia",
      slug: "pvr-grand-galaxia-legacy",
      location: "Anna Nagar",
    });

    assert.equal(legacyTheatre.validateSync(), undefined, "Legacy Theatre without cityId must validate");
    assert.equal(legacyTheatre.city, "Chennai", "Default city 'Chennai' must be preserved for backward compatibility");
    assert.equal(legacyTheatre.cityId, null, "cityId defaults to null");

    const modernTheatre = new Theatre({
      name: "Sri Ganesh Balaganesh",
      slug: "sri-ganesh-sivakasi",
      location: "Chairman Thangaiya Road, Sivakasi",
      city: "Sivakasi",
      cityId: new mongoose.Types.ObjectId(),
    });

    assert.equal(modernTheatre.validateSync(), undefined, "Modern Theatre with cityId must validate");
    assert.equal(modernTheatre.city, "Sivakasi");
    assert.ok(modernTheatre.cityId);
  });
});

