"use strict";

const assert = require("assert");
const Config = require("../program-config.js");
const Progression = require("../progression.js");

let passed = 0;

function test(name, run) {
  try {
    run();
    passed += 1;
    console.log("✓ " + name);
  } catch (error) {
    console.error("✗ " + name);
    throw error;
  }
}

function record(exerciseId, weight, reps, rpe, completed, date) {
  return {
    id: [exerciseId, date || "2026-08-08", weight, rpe].join("-"),
    exerciseId: exerciseId,
    date: date || "2026-08-08",
    weight: weight,
    sets: reps.length,
    reps: reps,
    rpe: rpe,
    completed: completed
  };
}

test("program configuration exposes keyed exercises and six-step rotation", function () {
  assert.strictEqual(Config.exercises.bench.sets, 4);
  assert.deepStrictEqual(Config.rotation, [
    "upper",
    "lower-squat",
    "cardio",
    "upper",
    "lower-deadlift",
    "cardio"
  ]);
  assert.strictEqual(Config.getWorkout("upper").exerciseIds[0], "bench");
  assert.strictEqual(Config.getRotationWorkout(6).id, "upper");
});

test("roundToIncrement supports whole and fractional equipment increments", function () {
  assert.strictEqual(Progression.roundToIncrement(238.5, 5), 240);
  assert.strictEqual(Progression.roundToIncrement(31.2, 2.5), 30);
  assert.strictEqual(Progression.roundToIncrement(31.4, 0.5), 31.5);
});

test("initial bench 105 lb 4×6 at RPE 9 repeats 105 lb", function () {
  const result = Progression.recommend("bench", [
    record("bench", 105, [6, 6, 6, 6], 9, true)
  ]);
  assert.strictEqual(result.status, "ready");
  assert.strictEqual(result.weight, 105);
  assert.strictEqual(result.repText, "4×6");
  assert.match(result.explanation, /Repeat 105 lb/);
});

test("initial squat 155 lb 3×5 at RPE 8 recommends 165 lb", function () {
  const result = Progression.recommend("squat", [
    record("squat", 155, [5, 5, 5], 8, true)
  ]);
  assert.strictEqual(result.weight, 165);
  assert.strictEqual(result.repText, "3×5");
  assert.match(result.explanation, /Increase to 165 lb/);
});

test("bench 105 lb 4×6 at RPE 8 recommends 110 lb", function () {
  const result = Progression.recommend("bench", [
    record("bench", 105, [6, 6, 6, 6], 8, true)
  ]);
  assert.strictEqual(result.weight, 110);
  assert.deepStrictEqual(result.reps, [6, 6, 6, 6]);
});

test("very easy bench is capped at a 10 lb jump", function () {
  const result = Progression.recommend("bench", [
    record("bench", 105, [6, 6, 6, 6], 5, true)
  ]);
  assert.strictEqual(result.weight, 115);
  assert.ok(result.weight - 105 <= 10);
});

test("a missed compound prescription never increases weight", function () {
  const result = Progression.recommend("bench", [
    record("bench", 105, [6, 6, 5, 4], 7, false)
  ]);
  assert.strictEqual(result.weight, 105);
  assert.match(result.explanation, /first recent miss/);
});

test("two adverse compound sessions trigger a rounded reduction", function () {
  const history = [
    record("bench", 105, [6, 6, 5, 4], 9.5, false, "2026-08-01"),
    record("bench", 105, [6, 5, 5, 4], 10, false, "2026-08-08")
  ];
  const result = Progression.recommend("bench", history);
  assert.strictEqual(result.weight, 100);
  assert.match(result.explanation, /last two sessions/);
});

test("two same-weight bench successes with stable RPE can break an RPE 9 plateau", function () {
  const history = [
    record("bench", 105, [6, 6, 6, 6], 9, true, "2026-08-01"),
    record("bench", 105, [6, 6, 6, 6], 9, true, "2026-08-08")
  ];
  const result = Progression.recommend("bench", history);
  assert.strictEqual(result.weight, 110);
  assert.match(result.explanation, /stable or falling RPE/);
});

test("cable fly 30 lb 2×12 at RPE 8 progresses to 2×13 at the same weight", function () {
  const result = Progression.recommend("cable-fly", [
    record("cable-fly", 30, [12, 12], 8, true)
  ]);
  assert.strictEqual(result.weight, 30);
  assert.deepStrictEqual(result.reps, [13, 13]);
  assert.strictEqual(result.repText, "2×13");
});

test("cable fly 30 lb 2×15 at RPE 8 increases weight and resets reps", function () {
  const result = Progression.recommend("cable-fly", [
    record("cable-fly", 30, [15, 15], 8, true)
  ]);
  assert.strictEqual(result.weight, 35);
  assert.deepStrictEqual(result.reps, [10, 10]);
  assert.strictEqual(result.repText, "2×10");
});

test("accessory progression honors an already-merged context.exercise increment", function () {
  const customExercise = Object.assign({}, Config.getExercise("cable-fly"), { increment: 10 });
  const result = Progression.recommend("cable-fly", [
    record("cable-fly", 30, [15, 15], 8, true)
  ], { exercise: customExercise });
  assert.strictEqual(result.weight, 40);
});

test("deadlift 255×5 at RPE 8 recommends 265 with 240 lb backoffs", function () {
  const result = Progression.recommend("deadlift", [
    record("deadlift", 255, [5], 8, true)
  ]);
  assert.strictEqual(result.weight, 265);
  assert.strictEqual(result.backoffWeight, 240);
  assert.strictEqual(result.backoffSets, 2);
  assert.deepStrictEqual(result.backoffReps, [5, 5]);
  assert.strictEqual(
    Progression.formatPrescription(result),
    "265 lb — 1×5 top; 240 lb — 2×5 backoffs"
  );
});

test("deadlift without history asks for a baseline", function () {
  const result = Progression.recommend("deadlift", []);
  assert.strictEqual(result.status, "baseline");
  assert.strictEqual(result.weight, null);
  assert.match(result.explanation, /establish a baseline/);
});

test("light squat derives from the current heavy-squat recommendation", function () {
  const heavyHistory = [record("squat", 155, [5, 5, 5], 8, true)];
  const result = Progression.recommend("light-squat", heavyHistory);
  assert.strictEqual(result.status, "ready");
  assert.strictEqual(result.heavySquatWeight, 165);
  assert.strictEqual(result.weight, 130);
  assert.ok(result.heavySquatRatio >= 0.75 && result.heavySquatRatio <= 0.8);
  assert.deepStrictEqual(result.targetRpe, { min: 6, max: 7 });
});

test("a boolean manual-target audit flag is not mistaken for a squat weight", function () {
  const heavy = record("squat", 155, [5, 5, 5], 8, true);
  heavy.manualTarget = true;
  const result = Progression.recommend("light-squat", [], { heavySquatHistory: [heavy] });
  assert.strictEqual(result.heavySquatWeight, 165);
  assert.strictEqual(result.weight, 130);
});

test("light squat stays in the easy band after an extremely easy result", function () {
  const history = [
    record("squat", 155, [5, 5, 5], 8, true, "2026-08-01"),
    record("light-squat", 125, [5, 5], 5, true, "2026-08-08")
  ];
  const result = Progression.recommend("light-squat", history);
  assert.ok(result.weight >= result.heavySquatWeight * 0.75);
  assert.ok(result.weight <= result.heavySquatWeight * 0.8);
  assert.ok(result.weight - 125 <= 5);
});

test("recommendations always expose the stable integration fields", function () {
  const result = Progression.recommend("bench", [
    record("bench", 105, [6, 6, 6, 6], 9, true)
  ]);
  ["status", "weight", "sets", "reps", "repText", "explanation", "source"].forEach(function (key) {
    assert.ok(Object.prototype.hasOwnProperty.call(result, key), "missing " + key);
  });
  assert.strictEqual(result.source, "automatic");
});

console.log("\n" + passed + " progression tests passed.");

module.exports = { passed: passed, failed: 0 };
