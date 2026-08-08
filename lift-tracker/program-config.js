(function (root) {
  "use strict";

  /**
   * This file is the single source of truth for the training program. The UI
   * and progression engine both read these values, so a future settings screen
   * can store overrides without duplicating program rules elsewhere.
   */
  const defaults = {
    unit: "lb",
    machineIncrement: 5,
    recentHistoryLimit: 3,
    repeatedIssueWindow: 2,
    compoundReductionPercent: 0.06,
    deadliftBackoffRatio: 0.9,
    lightSquatRatio: {
      min: 0.75,
      target: 0.775,
      max: 0.8
    },
    rpe: {
      min: 5,
      max: 10,
      step: 0.5
    }
  };

  const exercises = {
    bench: {
      id: "bench",
      name: "Barbell bench press",
      shortName: "Bench press",
      type: "compound",
      progression: "bench",
      sets: 4,
      repRange: { min: 6, max: 6 },
      increment: 5,
      maxNormalIncrease: 10,
      targetRpe: { min: 6.5, max: 9 },
      rpeHelp: "Enter the hardest work-set RPE, normally the final set.",
      optional: false,
      enabledByDefault: true
    },
    "cable-fly": {
      id: "cable-fly",
      name: "Cable fly",
      type: "accessory",
      progression: "double",
      sets: 2,
      repRange: { min: 10, max: 15 },
      increment: 5,
      incrementOptions: [2.5, 5, 10, "custom"],
      targetRpe: { min: 7, max: 9 },
      rpeHelp: "Enter the hardest or final-set RPE.",
      optional: false,
      enabledByDefault: true
    },
    "chest-supported-row": {
      id: "chest-supported-row",
      name: "Chest-supported row",
      type: "accessory",
      progression: "double",
      sets: 3,
      repRange: { min: 8, max: 12 },
      increment: 5,
      incrementOptions: [2.5, 5, 10, "custom"],
      targetRpe: { min: 7, max: 9 },
      rpeHelp: "Enter the hardest or final-set RPE.",
      optional: false,
      enabledByDefault: true
    },
    "lat-pulldown": {
      id: "lat-pulldown",
      name: "Lat pulldown",
      type: "accessory",
      progression: "double",
      sets: 3,
      repRange: { min: 8, max: 12 },
      increment: 5,
      incrementOptions: [2.5, 5, 10, "custom"],
      targetRpe: { min: 7, max: 9 },
      rpeHelp: "Enter the hardest or final-set RPE.",
      optional: false,
      enabledByDefault: true
    },
    "lateral-raise": {
      id: "lateral-raise",
      name: "Cable lateral raise",
      type: "accessory",
      progression: "double",
      sets: 3,
      repRange: { min: 12, max: 20 },
      increment: 5,
      incrementOptions: [2.5, 5, 10, "custom"],
      targetRpe: { min: 7, max: 9 },
      rpeHelp: "Enter the hardest or final-set RPE.",
      optional: false,
      enabledByDefault: true
    },
    "triceps-pushdown": {
      id: "triceps-pushdown",
      name: "Triceps pushdown",
      type: "accessory",
      progression: "double",
      sets: 2,
      repRange: { min: 10, max: 15 },
      increment: 5,
      incrementOptions: [2.5, 5, 10, "custom"],
      targetRpe: { min: 7, max: 9 },
      rpeHelp: "Enter the hardest or final-set RPE.",
      supersetGroup: "upper-arms",
      optional: false,
      enabledByDefault: true
    },
    curl: {
      id: "curl",
      name: "Cable or dumbbell curl",
      shortName: "Curl",
      type: "accessory",
      progression: "double",
      sets: 2,
      repRange: { min: 10, max: 15 },
      increment: 5,
      incrementOptions: [2.5, 5, 10, "custom"],
      targetRpe: { min: 7, max: 9 },
      rpeHelp: "Enter the hardest or final-set RPE.",
      supersetGroup: "upper-arms",
      optional: false,
      enabledByDefault: true
    },
    squat: {
      id: "squat",
      name: "Barbell squat",
      shortName: "Squat",
      type: "compound",
      progression: "squat",
      sets: 3,
      repRange: { min: 5, max: 5 },
      increment: 5,
      preferredIncrease: 10,
      maxNormalIncrease: 20,
      targetRpe: { min: 6.5, max: 9 },
      rpeHelp: "Enter the hardest work-set RPE, normally the final set.",
      optional: false,
      enabledByDefault: true
    },
    "romanian-deadlift": {
      id: "romanian-deadlift",
      name: "Romanian deadlift",
      shortName: "Romanian deadlift",
      type: "accessory",
      progression: "double",
      sets: 3,
      repRange: { min: 6, max: 8 },
      increment: 10,
      incrementOptions: [2.5, 5, 10, "custom"],
      targetRpe: { min: 7, max: 9 },
      rpeHelp: "Enter the hardest or final-set RPE.",
      optional: false,
      enabledByDefault: true
    },
    "leg-curl": {
      id: "leg-curl",
      name: "Leg curl",
      type: "accessory",
      progression: "double",
      sets: 2,
      repRange: { min: 8, max: 12 },
      increment: 5,
      incrementOptions: [2.5, 5, 10, "custom"],
      targetRpe: { min: 7, max: 9 },
      rpeHelp: "Enter the hardest or final-set RPE.",
      optional: false,
      enabledByDefault: true
    },
    "calf-raise": {
      id: "calf-raise",
      name: "Calf raise",
      type: "accessory",
      progression: "double",
      sets: 2,
      repRange: { min: 10, max: 15 },
      increment: 5,
      incrementOptions: [2.5, 5, 10, "custom"],
      targetRpe: { min: 7, max: 9 },
      rpeHelp: "Enter the hardest or final-set RPE.",
      optional: true,
      enabledByDefault: false
    },
    deadlift: {
      id: "deadlift",
      name: "Conventional deadlift",
      shortName: "Deadlift",
      type: "compound",
      progression: "deadlift",
      sets: 1,
      repRange: { min: 5, max: 5 },
      increment: 5,
      preferredIncrease: 10,
      maxNormalIncrease: 20,
      backoffSets: 2,
      backoffReps: 5,
      backoffRatio: 0.9,
      targetRpe: { min: 6.5, max: 9 },
      rpeHelp: "Enter the top-set RPE.",
      optional: false,
      enabledByDefault: true
    },
    "light-squat": {
      id: "light-squat",
      name: "Light squat",
      type: "light-compound",
      progression: "light-squat",
      sets: 2,
      repRange: { min: 5, max: 5 },
      increment: 5,
      heavyExerciseId: "squat",
      targetRpe: { min: 6, max: 7 },
      rpeHelp: "Enter the hardest work-set RPE. This day should remain easy.",
      optional: false,
      enabledByDefault: true
    },
    "leg-extension": {
      id: "leg-extension",
      name: "Leg extension",
      type: "accessory",
      progression: "double",
      sets: 2,
      repRange: { min: 10, max: 15 },
      increment: 5,
      incrementOptions: [2.5, 5, 10, "custom"],
      targetRpe: { min: 7, max: 9 },
      rpeHelp: "Enter the hardest or final-set RPE.",
      optional: false,
      enabledByDefault: true
    }
  };

  // Exercise order lives here, independent of record IDs, so assistance work
  // can be reordered later without changing or losing its history.
  const workouts = [
    {
      id: "upper",
      name: "Upper body",
      shortName: "Upper",
      exerciseIds: [
        "bench",
        "cable-fly",
        "chest-supported-row",
        "lat-pulldown",
        "lateral-raise",
        "triceps-pushdown",
        "curl"
      ],
      optionalZone2: true,
      zone2Minutes: { min: 30, max: 40 }
    },
    {
      id: "lower-squat",
      name: "Squat-focused lower body",
      shortName: "Squat day",
      exerciseIds: ["squat", "romanian-deadlift", "leg-curl", "calf-raise"]
    },
    {
      id: "cardio",
      name: "Cardio",
      shortName: "Cardio",
      exerciseIds: [],
      zone2Minutes: { min: 30, max: 60 },
      optionalSprintMinutes: 5
    },
    {
      id: "lower-deadlift",
      name: "Deadlift-focused lower body",
      shortName: "Deadlift day",
      exerciseIds: ["deadlift", "light-squat", "leg-curl", "leg-extension"]
    }
  ];

  const rotation = [
    "upper",
    "lower-squat",
    "cardio",
    "upper",
    "lower-deadlift",
    "cardio"
  ];

  const aliases = {
    "barbell-bench-press": "bench",
    "bench-press": "bench",
    "barbell-squat": "squat",
    "conventional-deadlift": "deadlift",
    "cable-lateral-raise": "lateral-raise",
    "cable-or-dumbbell-curl": "curl",
    "rdl": "romanian-deadlift"
  };

  function normalizeExerciseId(exerciseId) {
    const normalized = String(exerciseId == null ? "" : exerciseId)
      .trim()
      .toLowerCase()
      .replace(/[_\s]+/g, "-");
    return aliases[normalized] || normalized;
  }

  function getExercise(exerciseId) {
    return exercises[normalizeExerciseId(exerciseId)] || null;
  }

  function getWorkout(workoutId) {
    const normalized = String(workoutId == null ? "" : workoutId)
      .trim()
      .toLowerCase()
      .replace(/[_\s]+/g, "-");
    return workouts.find(function (workout) {
      return workout.id === normalized;
    }) || null;
  }

  function getWorkoutExercises(workoutId, options) {
    const workout = typeof workoutId === "object" ? workoutId : getWorkout(workoutId);
    const includeDisabledOptional = Boolean(options && options.includeDisabledOptional);
    if (!workout) return [];
    return workout.exerciseIds
      .map(getExercise)
      .filter(function (exercise) {
        return exercise && (
          includeDisabledOptional ||
          !exercise.optional ||
          exercise.enabledByDefault
        );
      });
  }

  function getRotationWorkout(index) {
    if (!rotation.length) return null;
    const numericIndex = Number.isFinite(Number(index)) ? Math.trunc(Number(index)) : 0;
    const wrappedIndex = ((numericIndex % rotation.length) + rotation.length) % rotation.length;
    return getWorkout(rotation[wrappedIndex]);
  }

  const api = {
    version: 1,
    defaults: defaults,
    exercises: exercises,
    workouts: workouts,
    rotation: rotation,
    aliases: aliases,
    normalizeExerciseId: normalizeExerciseId,
    getExercise: getExercise,
    getWorkout: getWorkout,
    getWorkoutExercises: getWorkoutExercises,
    getRotationWorkout: getRotationWorkout
  };

  root.LiftTrackerConfig = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
