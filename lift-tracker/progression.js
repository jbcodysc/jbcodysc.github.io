(function (root) {
  "use strict";

  function getConfig() {
    if (!root.LiftTrackerConfig) {
      throw new Error("LiftTrackerConfig must be loaded before progression.js.");
    }
    return root.LiftTrackerConfig;
  }

  function numberOrNull(value) {
    if (value === null || value === undefined || value === "") return null;
    const numeric = Number(value);
    return Number.isFinite(numeric) ? numeric : null;
  }

  function positiveNumber(value, fallback) {
    const numeric = numberOrNull(value);
    return numeric !== null && numeric > 0 ? numeric : fallback;
  }

  function decimalPlaces(value) {
    const text = String(value);
    if (text.indexOf("e-") !== -1) return Number(text.split("e-")[1]) || 0;
    return text.indexOf(".") === -1 ? 0 : text.split(".")[1].length;
  }

  /** Round to the nearest available plate or machine increment. */
  function roundToIncrement(value, increment) {
    const numericValue = numberOrNull(value);
    const numericIncrement = positiveNumber(increment, 1);
    if (numericValue === null) return null;
    const precision = Math.max(decimalPlaces(numericIncrement), 4);
    return Number((Math.round(numericValue / numericIncrement) * numericIncrement).toFixed(precision));
  }

  function floorToIncrement(value, increment) {
    const numericIncrement = positiveNumber(increment, 1);
    const precision = Math.max(decimalPlaces(numericIncrement), 4);
    return Number((Math.floor((Number(value) + 1e-9) / numericIncrement) * numericIncrement).toFixed(precision));
  }

  function ceilToIncrement(value, increment) {
    const numericIncrement = positiveNumber(increment, 1);
    const precision = Math.max(decimalPlaces(numericIncrement), 4);
    return Number((Math.ceil((Number(value) - 1e-9) / numericIncrement) * numericIncrement).toFixed(precision));
  }

  function formatNumber(value) {
    const numeric = numberOrNull(value);
    if (numeric === null) return "—";
    return Number.isInteger(numeric) ? String(numeric) : String(Number(numeric.toFixed(2)));
  }

  function formatRpe(value) {
    const numeric = numberOrNull(value);
    return numeric === null ? "an unrecorded RPE" : "RPE " + formatNumber(numeric);
  }

  function normalizeRepRange(repRange, fallback) {
    let min;
    let max;
    if (Array.isArray(repRange)) {
      min = numberOrNull(repRange[0]);
      max = numberOrNull(repRange[1]);
    } else if (repRange && typeof repRange === "object") {
      min = numberOrNull(repRange.min);
      max = numberOrNull(repRange.max);
    }
    min = min === null || min === undefined ? fallback.min : Math.max(1, Math.trunc(min));
    max = max === null || max === undefined ? fallback.max : Math.max(min, Math.trunc(max));
    return { min: min, max: max };
  }

  function mergeExercise(base, override) {
    if (!override || typeof override !== "object") return Object.assign({}, base, {
      repRange: Object.assign({}, base.repRange),
      targetRpe: Object.assign({}, base.targetRpe)
    });
    const merged = Object.assign({}, base, override);
    merged.repRange = normalizeRepRange(
      override.repRange || {
        min: override.minReps,
        max: override.maxReps
      },
      base.repRange
    );
    merged.targetRpe = Object.assign({}, base.targetRpe, override.targetRpe || {});
    merged.sets = Math.max(1, Math.trunc(positiveNumber(override.sets, base.sets)));
    merged.increment = positiveNumber(override.increment, base.increment);
    return merged;
  }

  /**
   * Return the effective exercise definition. Settings may be supplied either
   * as context.exercise (already merged by the UI) or in one of the keyed
   * exercise-settings objects supported below.
   */
  function getExercise(exerciseId, context) {
    const config = getConfig();
    const normalizedId = config.normalizeExerciseId(exerciseId);
    const base = config.getExercise(normalizedId);
    if (!base) return null;
    const safeContext = context || {};
    const keyedSettings =
      (safeContext.exerciseSettings && safeContext.exerciseSettings[normalizedId]) ||
      (safeContext.settings && safeContext.settings.exerciseSettings && safeContext.settings.exerciseSettings[normalizedId]) ||
      (safeContext.settings && safeContext.settings.exercises && safeContext.settings.exercises[normalizedId]) ||
      null;
    let effective = mergeExercise(base, keyedSettings);
    if (safeContext.exercise && typeof safeContext.exercise === "object") {
      const overrideId = safeContext.exercise.id
        ? config.normalizeExerciseId(safeContext.exercise.id)
        : normalizedId;
      if (overrideId === normalizedId) effective = mergeExercise(effective, safeContext.exercise);
    }
    if (safeContext.increment !== undefined) {
      effective.increment = positiveNumber(safeContext.increment, effective.increment);
    }
    return effective;
  }

  function getWorkout(workoutId) {
    return getConfig().getWorkout(workoutId);
  }

  function getWorkoutExercises(workoutId, options) {
    return getConfig().getWorkoutExercises(workoutId, options);
  }

  function getRotationWorkout(index) {
    return getConfig().getRotationWorkout(index);
  }

  function recordTimestamp(record) {
    const candidates = [record.date, record.performedAt, record.createdAt, record.updatedAt];
    for (let index = 0; index < candidates.length; index += 1) {
      if (!candidates[index]) continue;
      const timestamp = Date.parse(candidates[index]);
      if (Number.isFinite(timestamp)) return timestamp;
    }
    const numericId = numberOrNull(record.id);
    return numericId === null ? 0 : numericId;
  }

  /** Most-recent first; equal-day records preserve insertion order, newest last. */
  function getRecentHistory(exerciseId, history, limit) {
    const config = getConfig();
    const normalizedId = config.normalizeExerciseId(exerciseId);
    const records = Array.isArray(history) ? history : [];
    const decorated = records
      .map(function (record, index) {
        return { record: record, index: index };
      })
      .filter(function (item) {
        if (!item.record || item.record.deleted || item.record.isDeleted) return false;
        if (item.record.exerciseId === null || item.record.exerciseId === undefined || item.record.exerciseId === "") {
          return true;
        }
        return config.normalizeExerciseId(item.record.exerciseId) === normalizedId;
      })
      .filter(function (item) {
        const weight = numberOrNull(item.record.weight);
        return weight !== null && weight > 0;
      })
      .sort(function (left, right) {
        const dateDifference = recordTimestamp(right.record) - recordTimestamp(left.record);
        return dateDifference || right.index - left.index;
      });
    const numericLimit = Math.max(1, Math.trunc(positiveNumber(limit, getConfig().defaults.recentHistoryLimit)));
    return decorated.slice(0, numericLimit).map(function (item) {
      return item.record;
    });
  }

  function repsFromRecord(record, exercise) {
    if (!record) return [];
    let raw = record.reps;
    if (raw === undefined || raw === null || raw === "") raw = record.setReps;
    if ((raw === undefined || raw === null || raw === "") && exercise.progression === "deadlift") {
      raw = record.topSetReps;
    }
    if (Array.isArray(raw)) {
      return raw.map(numberOrNull).filter(function (rep) {
        return rep !== null && rep >= 0;
      }).map(function (rep) {
        return Math.trunc(rep);
      });
    }
    if (typeof raw === "string" && /[\/,]/.test(raw)) {
      return raw.split(/[\/,]/).map(function (rep) {
        return numberOrNull(rep.trim());
      }).filter(function (rep) {
        return rep !== null && rep >= 0;
      }).map(function (rep) {
        return Math.trunc(rep);
      });
    }
    const scalar = numberOrNull(raw);
    if (scalar === null) return [];
    const count = exercise.progression === "deadlift" ? 1 : exercise.sets;
    return Array(count).fill(Math.trunc(scalar));
  }

  function explicitCompleted(record) {
    if (!record || record.completed === undefined || record.completed === null || record.completed === "") return null;
    if (record.completed === false || record.completed === 0 || record.completed === "false") return false;
    if (record.completed === true || record.completed === 1 || record.completed === "true") return true;
    return Boolean(record.completed);
  }

  function isPrescriptionCompleted(record, exercise) {
    const explicit = explicitCompleted(record);
    if (explicit !== null) return explicit;
    const reps = repsFromRecord(record, exercise);
    const requiredSets = exercise.progression === "deadlift" ? 1 : exercise.sets;
    if (reps.length < requiredSets) return false;
    const minimum = exercise.progression === "double"
      ? exercise.repRange.min
      : exercise.repRange.max;
    return reps.slice(0, requiredSets).every(function (rep) {
      return rep >= minimum;
    });
  }

  function makeRepText(sets, reps) {
    const numericSets = Math.max(1, Math.trunc(positiveNumber(sets, 1)));
    const safeReps = Array.isArray(reps) ? reps.slice(0, numericSets) : [];
    while (safeReps.length < numericSets) safeReps.push(safeReps[safeReps.length - 1] || 0);
    const allSame = safeReps.every(function (rep) {
      return rep === safeReps[0];
    });
    return allSame
      ? numericSets + "×" + safeReps[0]
      : numericSets + " sets: " + safeReps.join(" / ");
  }

  function baseRecommendation(exercise, status) {
    const reps = Array(exercise.sets).fill(exercise.repRange.min);
    return {
      status: status || "ready",
      exerciseId: exercise.id,
      weight: null,
      sets: exercise.sets,
      reps: reps,
      repText: makeRepText(exercise.sets, reps),
      targetRpe: Object.assign({}, exercise.targetRpe),
      explanation: "",
      source: "automatic",
      basedOnRecordId: null
    };
  }

  function isIssue(record, exercise) {
    const rpe = numberOrNull(record.rpe);
    return !isPrescriptionCompleted(record, exercise) || (rpe !== null && rpe >= 9.5);
  }

  function hasRepeatedIssue(recent, exercise) {
    return recent.length >= 2 && isIssue(recent[0], exercise) && isIssue(recent[1], exercise);
  }

  function sameWeight(left, right) {
    const leftWeight = numberOrNull(left && left.weight);
    const rightWeight = numberOrNull(right && right.weight);
    return leftWeight !== null && rightWeight !== null && Math.abs(leftWeight - rightWeight) < 0.001;
  }

  function hasStableOrImprovingSuccess(recent, exercise) {
    if (recent.length < 2 || !sameWeight(recent[0], recent[1])) return false;
    if (!isPrescriptionCompleted(recent[0], exercise) || !isPrescriptionCompleted(recent[1], exercise)) return false;
    const latestRpe = numberOrNull(recent[0].rpe);
    const priorRpe = numberOrNull(recent[1].rpe);
    return latestRpe !== null && priorRpe !== null && latestRpe <= 9 && latestRpe <= priorRpe;
  }

  function hasRisingRpeTrend(recent, exercise) {
    if (recent.length < 3) return false;
    const chronological = recent.slice(0, 3).reverse();
    for (let index = 0; index < chronological.length; index += 1) {
      if (!isPrescriptionCompleted(chronological[index], exercise)) return false;
      if (numberOrNull(chronological[index].rpe) === null) return false;
      if (index > 0) {
        if (Number(chronological[index].weight) < Number(chronological[index - 1].weight)) return false;
        if (Number(chronological[index].rpe) <= Number(chronological[index - 1].rpe)) return false;
      }
    }
    return true;
  }

  function compoundJump(strategy, rpe, stableOrImproving) {
    if (rpe === null) return 0;
    if (strategy === "bench") {
      if (rpe <= 6) return 10;
      if (rpe <= 8) return 5;
      if (rpe <= 9 && stableOrImproving) return 5;
      return 0;
    }
    if (strategy === "squat") {
      if (rpe <= 6) return 20;
      if (rpe <= 7) return 15;
      if (rpe <= 8) return 10;
      if (rpe <= 8.5) return 5;
      if (rpe <= 9 && stableOrImproving) return 5;
      return 0;
    }
    if (strategy === "deadlift") {
      if (rpe <= 6) return 20;
      if (rpe <= 7) return 15;
      if (rpe <= 8) return 10;
      if (rpe <= 8.5) return 5;
      return 0;
    }
    return 0;
  }

  function increasedWeight(weight, jump, exercise) {
    const increment = positiveNumber(exercise.increment, 5);
    const cap = positiveNumber(exercise.maxNormalIncrease, jump);
    let target = roundToIncrement(weight + Math.min(jump, cap), increment);
    const maximum = weight + cap;
    if (target > maximum + 1e-9) target = floorToIncrement(maximum, increment);
    return Math.max(weight, target);
  }

  function reducedWeight(weight, exercise, context) {
    const config = getConfig();
    const safeContext = context || {};
    const reduction = positiveNumber(
      safeContext.reductionPercent,
      config.defaults.compoundReductionPercent
    );
    const increment = positiveNumber(exercise.increment, 5);
    let target = roundToIncrement(weight * (1 - reduction), increment);
    if (target >= weight) target = roundToIncrement(weight - increment, increment);
    return Math.max(increment, target);
  }

  function compoundExplanation(details) {
    const exercise = details.exercise;
    const weightText = formatNumber(details.weight) + " lb";
    const targetText = formatNumber(details.target) + " lb";
    const repText = exercise.progression === "deadlift"
      ? "the top set of 5"
      : "all " + exercise.sets + "×" + exercise.repRange.max + " reps";
    const completedClause = exercise.progression === "deadlift"
      ? "the top set of 5 was completed"
      : repText + " were completed";
    const missedClause = exercise.progression === "deadlift"
      ? "the top set of 5 was not completed"
      : "the " + exercise.sets + "×" + exercise.repRange.max + " prescription was not completed";
    let explanation;

    if (details.action === "reduce") {
      explanation = "Reduce to " + targetText + " because the last two sessions showed missed reps or RPE 9.5–10. The roughly 6% reset is rounded to an available increment.";
    } else if (details.action === "miss") {
      explanation = "Repeat " + weightText + " because " + missedClause + ". This is the first recent miss, so the program does not increase the load.";
    } else if (details.action === "increase") {
      explanation = "Increase to " + targetText + " because " + weightText + " for " + (exercise.progression === "deadlift" ? "a set of 5" : exercise.sets + "×" + exercise.repRange.max) + " was completed at " + formatRpe(details.rpe) + ".";
      if (details.stableThreshold) {
        explanation += " Two successful sessions at the same weight with stable or falling RPE support the increase.";
      }
    } else if (details.rpe === null) {
      explanation = "Repeat " + weightText + " because no usable RPE was recorded; holding the load is the conservative default.";
    } else if (details.rpe >= 9.5) {
      explanation = "Repeat " + weightText + " because " + repText + " reached " + formatRpe(details.rpe) + ". A reduction is used only if another recent session also shows a miss or RPE 9.5–10.";
    } else if (details.rpe >= 9) {
      explanation = "Repeat " + weightText + " because " + completedClause + ", but the hardest set reached " + formatRpe(details.rpe) + ". One session at this effort level is not enough to increase yet.";
    } else if (details.exercise.progression === "bench" && details.rpe === 8.5) {
      explanation = "Repeat " + weightText + " because " + repText + " reached RPE 8.5 and there is not yet a stable or improving same-weight trend.";
    } else {
      explanation = "Repeat " + weightText + " based on the most recent completed session and the conservative progression rules.";
    }

    if (details.risingTrend) {
      explanation += " RPE rose across the last three completed sessions, so the usual increase was reduced by one 5 lb step.";
    }
    return explanation;
  }

  function addDeadliftBackoffs(recommendation, exercise) {
    if (recommendation.weight === null) {
      recommendation.backoffWeight = null;
      recommendation.backoffSets = exercise.backoffSets;
      recommendation.backoffReps = Array(exercise.backoffSets).fill(exercise.backoffReps);
      recommendation.repText = "1×5 top + " + exercise.backoffSets + "×" + exercise.backoffReps + " backoffs";
      return recommendation;
    }
    const ratio = positiveNumber(exercise.backoffRatio, getConfig().defaults.deadliftBackoffRatio);
    recommendation.backoffWeight = roundToIncrement(recommendation.weight * ratio, 5);
    recommendation.backoffSets = exercise.backoffSets;
    recommendation.backoffReps = Array(exercise.backoffSets).fill(exercise.backoffReps);
    recommendation.repText = "1×5 top + " + exercise.backoffSets + "×" + exercise.backoffReps + " backoffs";
    recommendation.explanation += " Backoffs are " + Math.round(ratio * 100) + "% of the recommended top set, rounded to the nearest 5 lb.";
    return recommendation;
  }

  function recommendCompound(exercise, history, context) {
    const recent = getRecentHistory(exercise.id, history, getConfig().defaults.recentHistoryLimit);
    const recommendation = baseRecommendation(exercise, recent.length ? "ready" : "baseline");
    if (!recent.length) {
      recommendation.explanation = exercise.progression === "deadlift"
        ? "No deadlift top set is recorded yet. Choose a conservative weight for one set of 5 to establish a baseline; backoffs and the next target will be calculated after it is saved."
        : "No valid history is recorded yet. Choose a conservative weight for " + recommendation.repText + " to establish a baseline.";
      return exercise.progression === "deadlift"
        ? addDeadliftBackoffs(recommendation, exercise)
        : recommendation;
    }

    const latest = recent[0];
    const currentWeight = Number(latest.weight);
    const rpe = numberOrNull(latest.rpe);
    const completed = isPrescriptionCompleted(latest, exercise);
    const repeatedIssue = hasRepeatedIssue(recent, exercise);
    const stableOrImproving = hasStableOrImprovingSuccess(recent, exercise);
    const risingTrend = hasRisingRpeTrend(recent, exercise);
    let target = currentWeight;
    let jump = 0;
    let action = "repeat";
    let stableThreshold = false;

    if (!completed) {
      if (repeatedIssue) {
        target = reducedWeight(currentWeight, exercise, context);
        action = "reduce";
      } else {
        action = "miss";
      }
    } else if (rpe !== null && rpe >= 9.5) {
      if (repeatedIssue) {
        target = reducedWeight(currentWeight, exercise, context);
        action = "reduce";
      }
    } else {
      jump = compoundJump(exercise.progression, rpe, stableOrImproving);
      stableThreshold = jump > 0 && stableOrImproving && rpe !== null && rpe > 8;
      if (risingTrend && jump > 0) jump = Math.max(0, jump - 5);
      if (jump > 0) {
        target = increasedWeight(currentWeight, jump, exercise);
        action = target > currentWeight ? "increase" : "repeat";
      }
    }

    recommendation.weight = target;
    recommendation.basedOnRecordId = latest.id === undefined ? null : latest.id;
    recommendation.explanation = compoundExplanation({
      exercise: exercise,
      weight: currentWeight,
      target: target,
      rpe: rpe,
      action: action,
      stableThreshold: stableThreshold,
      risingTrend: risingTrend
    });
    return exercise.progression === "deadlift"
      ? addDeadliftBackoffs(recommendation, exercise)
      : recommendation;
  }

  function normalizeAccessoryReps(record, exercise) {
    const reps = repsFromRecord(record, exercise).slice(0, exercise.sets);
    while (reps.length < exercise.sets) reps.push(exercise.repRange.min);
    return reps.map(function (rep) {
      return Math.max(exercise.repRange.min, Math.min(exercise.repRange.max, rep));
    });
  }

  function advanceRepsEvenly(reps, totalAdditionalReps, maxReps) {
    const target = reps.slice();
    let remaining = Math.max(0, Math.trunc(totalAdditionalReps));
    while (remaining > 0) {
      let selected = -1;
      let lowest = Infinity;
      for (let index = 0; index < target.length; index += 1) {
        if (target[index] < maxReps && target[index] < lowest) {
          selected = index;
          lowest = target[index];
        }
      }
      if (selected === -1) break;
      target[selected] += 1;
      remaining -= 1;
    }
    return target;
  }

  function recommendAccessory(exercise, history) {
    const recent = getRecentHistory(exercise.id, history, getConfig().defaults.recentHistoryLimit);
    const recommendation = baseRecommendation(exercise, recent.length ? "ready" : "baseline");
    if (!recent.length) {
      recommendation.explanation = "No history is recorded yet. Choose a comfortable starting weight for " + recommendation.repText + " and leave several repetitions in reserve.";
      return recommendation;
    }

    const latest = recent[0];
    const currentWeight = Number(latest.weight);
    const rpe = numberOrNull(latest.rpe);
    const completed = isPrescriptionCompleted(latest, exercise);
    const observedReps = normalizeAccessoryReps(latest, exercise);
    const repeatedIssue = hasRepeatedIssue(recent, exercise);
    const risingTrend = hasRisingRpeTrend(recent, exercise);
    const allAtTop = observedReps.every(function (rep) {
      return rep >= exercise.repRange.max;
    });
    let targetWeight = currentWeight;
    let targetReps = observedReps.slice();
    let explanation;

    if (repeatedIssue) {
      targetWeight = Math.max(
        exercise.increment,
        roundToIncrement(currentWeight - exercise.increment, exercise.increment)
      );
      targetReps = Array(exercise.sets).fill(exercise.repRange.min);
      explanation = "Reduce to " + formatNumber(targetWeight) + " lb and return to " + makeRepText(exercise.sets, targetReps) + " because the last two sessions showed missed reps or RPE 9.5–10.";
    } else if (!completed) {
      targetReps = observedReps.map(function (rep) {
        return Math.max(exercise.repRange.min, rep);
      });
      explanation = "Repeat " + formatNumber(currentWeight) + " lb and aim for " + makeRepText(exercise.sets, targetReps) + " because the previous rep target was not completed. Weight does not increase after an isolated miss.";
    } else if (rpe !== null && rpe >= 9.5) {
      explanation = "Repeat " + formatNumber(currentWeight) + " lb for " + makeRepText(exercise.sets, targetReps) + " because the hardest set reached " + formatRpe(rpe) + ". A second recent high-effort session will trigger a one-increment reduction.";
    } else if (allAtTop && rpe !== null && rpe <= 8.5) {
      targetWeight = roundToIncrement(currentWeight + exercise.increment, exercise.increment);
      targetReps = Array(exercise.sets).fill(exercise.repRange.min);
      explanation = "Increase to " + formatNumber(targetWeight) + " lb and return to " + makeRepText(exercise.sets, targetReps) + " because every set reached the " + exercise.repRange.max + "-rep ceiling at " + formatRpe(rpe) + ".";
    } else if (allAtTop) {
      explanation = "Repeat " + formatNumber(currentWeight) + " lb for " + makeRepText(exercise.sets, targetReps) + " because the top of the rep range was reached at " + formatRpe(rpe) + "; earn the weight increase with a slightly easier performance.";
    } else {
      let additionalReps;
      if (rpe !== null && rpe <= 6) {
        additionalReps = exercise.sets * 2;
      } else if (rpe === null || rpe <= 8.5) {
        additionalReps = exercise.sets;
      } else {
        additionalReps = 1;
      }
      if (risingTrend) additionalReps = Math.min(additionalReps, 1);
      targetReps = advanceRepsEvenly(observedReps, additionalReps, exercise.repRange.max);
      explanation = "Keep " + formatNumber(currentWeight) + " lb and progress to " + makeRepText(exercise.sets, targetReps) + " because the current weight was completed at " + formatRpe(rpe) + "; add repetitions before adding weight.";
      if (risingTrend) {
        explanation += " RPE rose across the last three completed sessions, so only one total repetition was added.";
      }
    }

    recommendation.weight = targetWeight;
    recommendation.reps = targetReps;
    recommendation.repText = makeRepText(exercise.sets, targetReps);
    recommendation.basedOnRecordId = latest.id === undefined ? null : latest.id;
    recommendation.explanation = explanation;
    return recommendation;
  }

  function targetWeightFromObject(value) {
    // Workout records use manualTarget as a boolean audit flag, while callers
    // may also supply an actual target object. Never mistake `true` for 1 lb.
    if (typeof value === "number" || (typeof value === "string" && value.trim() !== "")) {
      return positiveNumber(value, null);
    }
    if (!value || typeof value !== "object") return null;
    return positiveNumber(value.weight, null);
  }

  function resolveHeavySquatWeight(history, context) {
    const safeContext = context || {};
    const direct = positiveNumber(
      safeContext.heavySquatWeight !== undefined
        ? safeContext.heavySquatWeight
        : safeContext.currentHeavySquatWeight,
      null
    );
    if (direct !== null) return direct;
    const suppliedRecommendation = targetWeightFromObject(safeContext.heavySquatRecommendation);
    if (suppliedRecommendation !== null) return suppliedRecommendation;

    const heavyHistory = Array.isArray(safeContext.heavySquatHistory)
      ? safeContext.heavySquatHistory
      : history;
    const squatExercise = getExercise("squat", safeContext);
    const recentHeavy = getRecentHistory("squat", heavyHistory, getConfig().defaults.recentHistoryLimit);
    if (!recentHeavy.length) return null;

    const manualTarget = targetWeightFromObject(recentHeavy[0].manualTarget);
    if (manualTarget !== null) return manualTarget;
    const heavyRecommendation = recommendCompound(squatExercise, heavyHistory, safeContext);
    return heavyRecommendation.weight !== null
      ? heavyRecommendation.weight
      : positiveNumber(recentHeavy[0].weight, null);
  }

  function lightSquatBand(heavyWeight, increment) {
    const ratios = getConfig().defaults.lightSquatRatio;
    const lower = ceilToIncrement(heavyWeight * ratios.min, increment);
    const upper = floorToIncrement(heavyWeight * ratios.max, increment);
    let target = roundToIncrement(heavyWeight * ratios.target, increment);
    if (lower <= upper) target = Math.max(lower, Math.min(upper, target));
    return {
      lower: lower,
      target: target,
      upper: Math.max(lower, upper)
    };
  }

  function recommendLightSquat(exercise, history, context) {
    const recommendation = baseRecommendation(exercise, "baseline");
    const heavyWeight = resolveHeavySquatWeight(history, context);
    if (heavyWeight === null) {
      recommendation.explanation = "A heavy-squat working weight is needed before the light-squat target can be calculated. Record a heavy squat or enter its current working weight.";
      return recommendation;
    }

    const band = lightSquatBand(heavyWeight, exercise.increment);
    const recent = getRecentHistory(exercise.id, history, getConfig().defaults.recentHistoryLimit);
    const latest = recent.length ? recent[0] : null;
    const latestWeight = latest ? Number(latest.weight) : null;
    const latestRpe = latest ? numberOrNull(latest.rpe) : null;
    let target = band.target;
    let detail = "This is approximately 77.5% of the " + formatNumber(heavyWeight) + " lb heavy-squat working weight, rounded to an available increment.";

    if (latest && (!isPrescriptionCompleted(latest, exercise) || (latestRpe !== null && latestRpe > 7.5))) {
      target = Math.max(band.lower, Math.min(band.target, latestWeight - exercise.increment));
      detail = "The previous light squat was missed or exceeded RPE 7.5, so the load moves toward the bottom of the 75–80% easy range.";
    } else if (latest && latestRpe !== null && latestRpe <= 5.5) {
      target = Math.max(band.lower, Math.min(band.upper, band.target, latestWeight + exercise.increment));
      detail = "The previous light squat was very easy, but the increase is capped at one increment and remains inside the 75–80% range so this does not become a second heavy day.";
    }

    recommendation.status = "ready";
    recommendation.weight = roundToIncrement(target, exercise.increment);
    recommendation.basedOnRecordId = latest && latest.id !== undefined ? latest.id : null;
    recommendation.explanation = "Use " + formatNumber(recommendation.weight) + " lb for 2×5 with a target RPE of 6–7. " + detail;
    recommendation.heavySquatWeight = heavyWeight;
    recommendation.heavySquatRatio = recommendation.weight / heavyWeight;
    return recommendation;
  }

  /**
   * Produce the automatic next prescription from the latest 2–3 records.
   * History may be the complete database or an already filtered exercise list.
   */
  function recommend(exerciseId, history, context) {
    const exercise = getExercise(exerciseId, context);
    if (!exercise) throw new Error("Unknown exercise: " + exerciseId);
    if (exercise.progression === "double") return recommendAccessory(exercise, history, context);
    if (exercise.progression === "light-squat") return recommendLightSquat(exercise, history, context);
    if (["bench", "squat", "deadlift"].indexOf(exercise.progression) !== -1) {
      return recommendCompound(exercise, history, context);
    }
    throw new Error("Unsupported progression strategy: " + exercise.progression);
  }

  function formatPrescription(recommendation) {
    if (!recommendation) return "No recommendation";
    if (recommendation.status === "baseline" || recommendation.weight === null) {
      return "Establish a baseline — " + (recommendation.repText || makeRepText(recommendation.sets, recommendation.reps));
    }
    const main = formatNumber(recommendation.weight) + " lb — ";
    if (recommendation.backoffSets && recommendation.backoffWeight !== null && recommendation.backoffWeight !== undefined) {
      const topReps = recommendation.reps && recommendation.reps[0] ? recommendation.reps[0] : 5;
      const backoffRep = recommendation.backoffReps && recommendation.backoffReps[0]
        ? recommendation.backoffReps[0]
        : 5;
      return main + "1×" + topReps + " top; " + formatNumber(recommendation.backoffWeight) + " lb — " + recommendation.backoffSets + "×" + backoffRep + " backoffs";
    }
    return main + (recommendation.repText || makeRepText(recommendation.sets, recommendation.reps));
  }

  const api = {
    recommend: recommend,
    formatPrescription: formatPrescription,
    roundToIncrement: roundToIncrement,
    makeRepText: makeRepText,
    getRecentHistory: getRecentHistory,
    isPrescriptionCompleted: isPrescriptionCompleted,
    getExercise: getExercise,
    getWorkout: getWorkout,
    getWorkoutExercises: getWorkoutExercises,
    getRotationWorkout: getRotationWorkout
  };

  root.Progression = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
