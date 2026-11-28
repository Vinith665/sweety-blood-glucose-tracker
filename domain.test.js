import test from "node:test";
import assert from "node:assert/strict";
import { getReportRange, summarizeReadings, validateReadingInput } from "./domain.js";

test("validates glucose values, slots, and future dates", () => {
  assert.equal(validateReadingInput({ date: "2025-01-02", slot: "morning", value: 40 }), null);
  assert.equal(validateReadingInput({ date: "2025-01-02", slot: "morning", value: 39 }), "Value must be between 40 and 600 mg/dl.");
  assert.equal(validateReadingInput({ date: "2025-01-02", slot: "morning", value: "" }), "Please enter a glucose value.");
  assert.equal(validateReadingInput({ date: "2025-02-30", slot: "morning", value: 100 }), "Please choose a valid date.");
  assert.equal(validateReadingInput({ date: "2025-01-02", slot: "morning", value: 100.5 }), "Value must be between 40 and 600 mg/dl.");
  assert.equal(validateReadingInput({ date: "2025-01-02", slot: "invalid", value: 100 }), "Please choose a valid time slot.");
  assert.equal(validateReadingInput({ date: "2999-01-02", slot: "morning", value: 100 }), "Date cannot be in the future.");
});

test("calculates report date ranges across year boundaries", () => {
  assert.deepEqual(getReportRange("daily", "2026-10-15"), { start: "2026-10-15", end: "2026-10-15" });
  assert.deepEqual(getReportRange("mtd", "2026-10-15"), { start: "2026-10-01", end: "2026-10-15" });
  assert.deepEqual(getReportRange("monthly", "2026-01-15"), { start: "2025-12-01", end: "2025-12-31" });
});

test("summarizes readings and handles an empty report", () => {
  assert.deepEqual(summarizeReadings([{ value: 90 }, { value: 111 }]), {
    highest: 111,
    lowest: 90,
    average: 100.5,
    count: 2,
  });
  assert.deepEqual(summarizeReadings([]), { highest: null, lowest: null, average: null, count: 0 });
});
