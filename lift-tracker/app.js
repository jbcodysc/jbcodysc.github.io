(function () {
  "use strict";

  const Config = globalThis.LiftTrackerConfig;
  const Progression = globalThis.Progression;
  const DB = globalThis.LiftDB;

  const DEFAULT_SETTINGS = {
    exerciseSettings: {},
    exerciseOrder: {},
    manualTargets: {}
  };

  const state = {
    records: [],
    settings: structuredCloneSafe(DEFAULT_SETTINGS),
    selectedWorkoutId: "upper",
    nextRotationIndex: 0,
    historyNewestFirst: true,
    installPrompt: null,
    serviceWorkerRegistration: null,
    updateRequested: false,
    statusTimer: null,
    ready: false
  };

  const views = ["home", "workout", "history", "manage"];

  document.addEventListener("DOMContentLoaded", initialize);

  async function initialize() {
    try {
      if (!Config || !Progression || !DB) {
        throw new Error("One or more application files did not load. Check that every file is in the lift-tracker folder.");
      }

      fillRpeSelects();
      bindStaticEvents();
      updateConnectionStatus();
      await DB.init();
      await seedStartingData();
      await refreshState();
      await ensureStoredRecommendations();
      await refreshState();
      await registerServiceWorker();
      requestPersistentStorage();
      state.ready = true;
      renderAll();
    } catch (error) {
      console.error(error);
      showStatus(error.message || "Lift Tracker could not start.", "error", 12000);
      document.getElementById("next-workout-card").textContent = "The app could not load its local database. See README troubleshooting.";
    }
  }

  function bindStaticEvents() {
    document.querySelectorAll(".nav-button").forEach((button) => {
      button.addEventListener("click", () => showView(button.dataset.view));
    });
    document.querySelectorAll("[data-view-target]").forEach((button) => {
      button.addEventListener("click", () => showView(button.dataset.viewTarget));
    });

    document.getElementById("change-workout").addEventListener("click", () => showView("home"));
    document.getElementById("finish-workout").addEventListener("click", finishWorkout);
    document.getElementById("history-sort").addEventListener("click", toggleHistorySort);
    document.getElementById("history-exercise").addEventListener("change", renderHistory);
    document.getElementById("export-json").addEventListener("click", exportJson);
    document.getElementById("export-csv").addEventListener("click", exportCsv);
    document.getElementById("choose-import").addEventListener("click", () => document.getElementById("import-file").click());
    document.getElementById("import-file").addEventListener("change", importJson);
    document.getElementById("install-app").addEventListener("click", installApp);
    document.getElementById("install-help").addEventListener("click", () => document.getElementById("help-dialog").showModal());
    document.getElementById("reload-update").addEventListener("click", activateWaitingWorker);
    document.getElementById("edit-form").addEventListener("submit", saveEditedRecord);

    window.addEventListener("online", updateConnectionStatus);
    window.addEventListener("offline", updateConnectionStatus);
    window.addEventListener("beforeinstallprompt", (event) => {
      event.preventDefault();
      state.installPrompt = event;
      document.getElementById("install-app").hidden = false;
    });
    window.addEventListener("appinstalled", () => {
      state.installPrompt = null;
      document.getElementById("install-app").hidden = true;
      showStatus("Lift Tracker installed.", "success");
    });
  }

  async function seedStartingData() {
    const now = new Date();
    const date = localDate(now);
    const createdAt = now.toISOString();
    const seeds = [
      {
        id: "seed-bench-105",
        exerciseId: findExerciseId(["bench", "barbell-bench-press", "bench-press"]),
        workoutId: "upper",
        date,
        createdAt,
        weight: 105,
        sets: 4,
        reps: [6, 6, 6, 6],
        rpe: 9,
        completed: true,
        notes: "Starting result supplied when Lift Tracker was created. You can edit or delete this entry.",
        seeded: true,
        manualTarget: false
      },
      {
        id: "seed-squat-155",
        exerciseId: findExerciseId(["squat", "barbell-squat", "heavy-squat"]),
        workoutId: "lower-squat",
        date,
        createdAt: new Date(now.getTime() + 1).toISOString(),
        weight: 155,
        sets: 3,
        reps: [5, 5, 5],
        rpe: 8,
        completed: true,
        notes: "Starting result supplied when Lift Tracker was created. You can edit or delete this entry.",
        seeded: true,
        manualTarget: false
      }
    ].filter((record) => record.exerciseId);

    if (typeof DB.seedIfEmpty === "function") {
      await DB.seedIfEmpty(seeds, DEFAULT_SETTINGS);
    } else {
      const records = await DB.getAllRecords();
      if (!records.length) {
        for (const record of seeds) await DB.saveRecord(record);
        await DB.saveSettings(DEFAULT_SETTINGS);
      }
    }
  }

  async function refreshState() {
    state.records = await DB.getAllRecords();
    const savedSettings = await DB.getSettings(DEFAULT_SETTINGS);
    state.settings = deepMerge(structuredCloneSafe(DEFAULT_SETTINGS), savedSettings || {});
    const rotationIndex = Number(await DB.getMeta("nextRotationIndex"));
    state.nextRotationIndex = Number.isInteger(rotationIndex) && rotationIndex >= 0 ? rotationIndex % rotation().length : 0;
    state.selectedWorkoutId = state.selectedWorkoutId || rotation()[state.nextRotationIndex] || "upper";
  }

  function renderAll() {
    renderHome();
    renderWorkoutPicker();
    renderWorkout();
    renderHistorySelect();
    renderHistory();
    renderSettings();
    renderBackupStatus();
  }

  function showView(name) {
    if (!views.includes(name)) return;
    views.forEach((view) => {
      document.getElementById(`${view}-view`).hidden = view !== name;
    });
    document.querySelectorAll(".nav-button").forEach((button) => {
      const active = button.dataset.view === name;
      button.classList.toggle("active", active);
      if (active) button.setAttribute("aria-current", "page");
      else button.removeAttribute("aria-current");
    });
    if (name === "history") renderHistory();
    if (name === "workout") renderWorkout();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function renderHome() {
    const workoutId = rotation()[state.nextRotationIndex] || "upper";
    const workout = getWorkout(workoutId);
    const card = document.getElementById("next-workout-card");
    clear(card);

    const title = document.createElement("h3");
    title.textContent = workout?.name || titleCase(workoutId);
    const step = document.createElement("p");
    step.className = "eyebrow";
    step.textContent = `Step ${state.nextRotationIndex + 1} of ${rotation().length}`;
    const summary = document.createElement("p");
    summary.className = "muted";
    summary.textContent = workoutSummary(workoutId);
    const button = document.createElement("button");
    button.className = "button primary";
    button.textContent = "Open this workout";
    button.addEventListener("click", () => selectWorkout(workoutId));
    card.append(step, title, summary, button);
  }

  function renderWorkoutPicker() {
    const picker = document.getElementById("workout-picker");
    clear(picker);
    uniqueWorkoutIds().forEach((id) => {
      const workout = getWorkout(id);
      const button = document.createElement("button");
      button.className = "button secondary";
      button.textContent = workout?.name || titleCase(id);
      button.addEventListener("click", () => selectWorkout(id));
      picker.append(button);
    });
  }

  function selectWorkout(workoutId) {
    state.selectedWorkoutId = workoutId;
    renderWorkout();
    showView("workout");
  }

  function renderWorkout() {
    const workout = getWorkout(state.selectedWorkoutId);
    document.getElementById("workout-heading").textContent = workout?.name || titleCase(state.selectedWorkoutId);
    document.getElementById("workout-guidance").textContent = workoutGuidance(state.selectedWorkoutId);
    const list = document.getElementById("exercise-list");
    const cardioPanel = document.getElementById("cardio-panel");
    clear(list);
    clear(cardioPanel);

    if (state.selectedWorkoutId === "cardio" || workout?.type === "cardio") {
      list.hidden = true;
      cardioPanel.hidden = false;
      renderCardio(cardioPanel);
      return;
    }

    list.hidden = false;
    cardioPanel.hidden = true;
    orderedExerciseIds(workout).forEach((exerciseId, index) => {
      const exercise = effectiveExercise(exerciseId);
      if (!exercise || exercise.enabled === false) return;
      list.append(createExerciseCard(exerciseId, index + 1));
    });
  }

  function createExerciseCard(exerciseId, position) {
    const template = document.getElementById("exercise-card-template");
    const card = template.content.firstElementChild.cloneNode(true);
    const exercise = effectiveExercise(exerciseId);
    const history = recordsFor(exerciseId);
    const previous = history.at(-1);
    const automatic = automaticTarget(exerciseId, history);
    const manual = state.settings.manualTargets?.[exerciseId];
    const target = manual ? { ...manual, status: "ready", source: "manual", explanation: "You manually overrode the automatic target." } : automatic;

    card.dataset.exerciseId = exerciseId;
    card.querySelector(".exercise-number").textContent = `Exercise ${position}`;
    card.querySelector(".exercise-name").textContent = exercise.name || titleCase(exerciseId);
    card.querySelector(".previous-result").textContent = previous ? formatRecord(previous) : "No result saved yet.";
    card.querySelector(".today-target").textContent = formatTarget(target);
    card.querySelector(".target-reason").textContent = target.explanation || "Enter a starting weight that feels conservative.";

    const badge = card.querySelector(".override-badge");
    const autoButton = card.querySelector(".auto-button");
    badge.hidden = !manual;
    autoButton.hidden = !manual;

    const weight = card.querySelector(".entry-weight");
    const sets = card.querySelector(".entry-sets");
    const reps = card.querySelector(".entry-reps");
    const rpe = card.querySelector(".entry-rpe");
    populateRpeSelect(rpe);
    weight.value = target.weight ?? "";
    sets.value = target.sets ?? exerciseSets(exercise);
    reps.value = firstRep(target.reps) ?? exerciseRepMin(exercise);
    rpe.value = String(exercisePreferredRpe(exercise));

    const backoffFields = card.querySelector(".deadlift-backoff-fields");
    if (exercise.progression === "deadlift") {
      backoffFields.hidden = false;
      const backoffWeight = backoffFields.querySelector(".entry-backoff-weight");
      const backoffSets = backoffFields.querySelector(".entry-backoff-sets");
      const backoffReps = backoffFields.querySelector(".entry-backoff-reps");
      backoffWeight.value = target.backoffWeight ?? (target.weight ? Progression.roundToIncrement(target.weight * 0.9, 5) : "");
      backoffSets.value = target.backoffSets ?? exercise.backoffSets ?? 2;
      backoffReps.value = firstRep(target.backoffReps) ?? exercise.backoffReps ?? 5;
      backoffWeight.dataset.automatic = "true";
      backoffWeight.addEventListener("input", () => { backoffWeight.dataset.automatic = "false"; });
      weight.addEventListener("input", () => {
        if (backoffWeight.dataset.automatic === "true") {
          const topWeight = numberValue(weight.value, null);
          backoffWeight.value = topWeight == null ? "" : Progression.roundToIncrement(topWeight * 0.9, 5);
        }
      });
    }

    const completed = card.querySelector(".entry-completed");
    const missed = card.querySelector(".missed-details");
    const setReps = card.querySelector(".entry-set-reps");
    completed.addEventListener("change", () => {
      missed.open = !completed.checked;
      if (!completed.checked && !setReps.value) {
        setReps.value = Array.from({ length: numberValue(sets.value, 1) }, () => numberValue(reps.value, 1)).join(" / ");
      }
    });

    card.querySelector(".history-button").addEventListener("click", () => openExerciseHistory(exerciseId));
    card.querySelector(".override-button").addEventListener("click", () => toggleOverrideFields(card, target));
    autoButton.addEventListener("click", () => clearManualTarget(exerciseId));
    card.querySelector(".save-override").addEventListener("click", () => saveManualTarget(card, exerciseId));
    card.querySelector(".entry-form").addEventListener("submit", (event) => saveEntry(event, exerciseId, target));

    if (previous?.recommendation) {
      card.querySelector(".next-recommendation").textContent = formatTarget(previous.recommendation);
      card.querySelector(".recommendation-reason").textContent = previous.recommendation.explanation || "";
    }
    return card;
  }

  function renderCardio(container) {
    const last = recordsFor("cardio").at(-1);
    const card = document.createElement("article");
    card.className = "exercise-card";
    const head = document.createElement("div");
    head.className = "exercise-title-row";
    const headingWrap = document.createElement("div");
    const eyebrow = document.createElement("p");
    eyebrow.className = "exercise-number";
    eyebrow.textContent = "Simple cardio log";
    const heading = document.createElement("h3");
    heading.textContent = "Cardio session";
    headingWrap.append(eyebrow, heading);
    head.append(headingWrap);

    const section = document.createElement("section");
    section.className = "card-section entry-section";
    const previous = document.createElement("p");
    previous.className = "muted";
    previous.textContent = last ? `Previous: ${last.duration || 0} minutes${last.zone2 ? ", Zone 2" : ""}${last.sprint ? ", plus sprint" : ""}.` : "No cardio session saved yet.";
    const form = document.createElement("form");
    form.className = "entry-form";
    form.innerHTML = `
      <label>Duration (minutes)<input class="input cardio-duration" type="number" inputmode="numeric" min="1" max="300" value="45" required></label>
      <label class="check-row"><input class="cardio-zone2" type="checkbox" checked> Zone 2</label>
      <label class="check-row"><input class="cardio-sprint" type="checkbox"> Optional five-minute sprint</label>
      <label>Notes (optional)<textarea class="input cardio-notes" rows="3" maxlength="500"></textarea></label>
      <button class="button primary full-width" type="submit">Save cardio</button>`;
    form.addEventListener("submit", saveCardio);
    section.append(previous, form);
    card.append(head, section);
    container.append(card);
  }

  async function saveEntry(event, exerciseId, target) {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector(".save-entry");
    button.disabled = true;
    try {
      const weight = numberValue(form.querySelector(".entry-weight").value, NaN);
      const sets = numberValue(form.querySelector(".entry-sets").value, NaN);
      const commonReps = numberValue(form.querySelector(".entry-reps").value, NaN);
      const rpe = numberValue(form.querySelector(".entry-rpe").value, NaN);
      const completed = form.querySelector(".entry-completed").checked;
      if (!Number.isFinite(weight) || weight < 0 || !Number.isInteger(sets) || sets < 1 || !Number.isInteger(commonReps) || commonReps < 1 || rpe < 5 || rpe > 10) {
        throw new Error("Enter a valid weight, sets, repetitions, and RPE from 5 to 10.");
      }
      let reps = Array.from({ length: sets }, () => commonReps);
      if (!completed) {
        reps = parseSetReps(form.querySelector(".entry-set-reps").value);
        if (reps.length !== sets) throw new Error(`Enter exactly ${sets} set results, separated by slashes.`);
      }

      const record = {
        exerciseId,
        workoutId: state.selectedWorkoutId,
        date: localDate(new Date()),
        createdAt: new Date().toISOString(),
        weight,
        sets,
        reps,
        rpe,
        completed,
        notes: form.querySelector(".entry-notes").value.trim(),
        targetPrescription: copyPrescription(target),
        manualTarget: target.source === "manual"
      };
      const backoffFields = form.querySelector(".deadlift-backoff-fields");
      if (!backoffFields.hidden) {
        const backoffWeight = numberValue(backoffFields.querySelector(".entry-backoff-weight").value, NaN);
        const backoffSets = numberValue(backoffFields.querySelector(".entry-backoff-sets").value, NaN);
        const backoffRep = numberValue(backoffFields.querySelector(".entry-backoff-reps").value, NaN);
        if (!Number.isFinite(backoffWeight) || backoffWeight < 0 || !Number.isInteger(backoffSets) || backoffSets < 1 || !Number.isInteger(backoffRep) || backoffRep < 1) {
          throw new Error("Enter a valid deadlift backoff weight, set count, and repetitions.");
        }
        record.backoffWeight = backoffWeight;
        record.backoffSets = backoffSets;
        record.backoffReps = Array.from({ length: backoffSets }, () => backoffRep);
        record.backoffsCompleted = backoffFields.querySelector(".entry-backoffs-completed").checked;
      }
      const historyWithRecord = [...recordsFor(exerciseId), record];
      record.recommendation = automaticTarget(exerciseId, historyWithRecord);
      await DB.saveRecord(record);

      if (record.manualTarget) {
        delete state.settings.manualTargets[exerciseId];
        await DB.saveSettings(state.settings);
      }

      await refreshState();
      await recalculateExercise(exerciseId);
      await refreshState();
      renderAll();
      showStatus(`${effectiveExercise(exerciseId).name} saved.`, "success");
    } catch (error) {
      showStatus(error.message || "Could not save this result.", "error", 7000);
    } finally {
      button.disabled = false;
    }
  }

  async function saveCardio(event) {
    event.preventDefault();
    const form = event.currentTarget;
    try {
      await DB.saveRecord({
        exerciseId: "cardio",
        workoutId: "cardio",
        date: localDate(new Date()),
        createdAt: new Date().toISOString(),
        duration: numberValue(form.querySelector(".cardio-duration").value, 0),
        zone2: form.querySelector(".cardio-zone2").checked,
        sprint: form.querySelector(".cardio-sprint").checked,
        notes: form.querySelector(".cardio-notes").value.trim(),
        completed: true,
        sets: 1,
        reps: [1]
      });
      await refreshState();
      renderAll();
      showStatus("Cardio session saved.", "success");
    } catch (error) {
      showStatus(error.message || "Could not save cardio.", "error");
    }
  }

  async function finishWorkout() {
    const sequence = rotation();
    let completedIndex = -1;
    for (let offset = 0; offset < sequence.length; offset += 1) {
      const candidate = (state.nextRotationIndex + offset) % sequence.length;
      if (sequence[candidate] === state.selectedWorkoutId) {
        completedIndex = candidate;
        break;
      }
    }
    if (completedIndex < 0) completedIndex = state.nextRotationIndex;
    state.nextRotationIndex = (completedIndex + 1) % sequence.length;
    await DB.setMeta("nextRotationIndex", state.nextRotationIndex);
    await DB.setMeta("lastCompletedWorkout", { workoutId: state.selectedWorkoutId, date: new Date().toISOString() });
    renderHome();
    showView("home");
    showStatus("Workout marked complete. Rotation advanced.", "success");
  }

  function toggleOverrideFields(card, target) {
    const fields = card.querySelector(".override-fields");
    fields.hidden = !fields.hidden;
    if (!fields.hidden) {
      fields.querySelector(".override-weight").value = target.weight ?? "";
      fields.querySelector(".override-sets").value = target.sets ?? 1;
      fields.querySelector(".override-reps").value = firstRep(target.reps) ?? 1;
    }
  }

  async function saveManualTarget(card, exerciseId) {
    const fields = card.querySelector(".override-fields");
    const weight = numberValue(fields.querySelector(".override-weight").value, NaN);
    const sets = numberValue(fields.querySelector(".override-sets").value, NaN);
    const reps = numberValue(fields.querySelector(".override-reps").value, NaN);
    if (!Number.isFinite(weight) || weight < 0 || !Number.isInteger(sets) || sets < 1 || !Number.isInteger(reps) || reps < 1) {
      showStatus("Enter a valid manual weight, set count, and repetitions.", "error");
      return;
    }
    state.settings.manualTargets[exerciseId] = {
      weight,
      sets,
      reps: Array.from({ length: sets }, () => reps),
      repText: `${sets}×${reps}`,
      source: "manual",
      explanation: "You manually overrode the automatic target.",
      updatedAt: new Date().toISOString()
    };
    if (effectiveExercise(exerciseId).progression === "deadlift") {
      state.settings.manualTargets[exerciseId].backoffWeight = Progression.roundToIncrement(weight * 0.9, 5);
      state.settings.manualTargets[exerciseId].backoffSets = effectiveExercise(exerciseId).backoffSets ?? 2;
      state.settings.manualTargets[exerciseId].backoffReps = Array.from(
        { length: state.settings.manualTargets[exerciseId].backoffSets },
        () => effectiveExercise(exerciseId).backoffReps ?? 5
      );
    }
    await DB.saveSettings(state.settings);
    renderWorkout();
    showStatus("Manual target saved. Past records were not changed.", "success");
  }

  async function clearManualTarget(exerciseId) {
    delete state.settings.manualTargets[exerciseId];
    await DB.saveSettings(state.settings);
    renderWorkout();
    showStatus("Automatic recommendation restored.", "success");
  }

  function renderHistorySelect() {
    const select = document.getElementById("history-exercise");
    const selected = select.value;
    clear(select);
    exerciseEntries().forEach(([id, exercise]) => {
      const option = document.createElement("option");
      option.value = id;
      option.textContent = exercise.name || titleCase(id);
      select.append(option);
    });
    const cardio = document.createElement("option");
    cardio.value = "cardio";
    cardio.textContent = "Cardio";
    select.append(cardio);
    const firstWithHistory = state.records.find((record) => record.exerciseId)?.exerciseId;
    select.value = [...select.options].some((option) => option.value === selected) ? selected : (firstWithHistory || select.options[0]?.value || "");
  }

  function renderHistory() {
    const container = document.getElementById("history-content");
    const exerciseId = document.getElementById("history-exercise").value;
    if (!exerciseId) return;
    clear(container);
    const records = recordsFor(exerciseId);
    const ordered = state.historyNewestFirst ? [...records].reverse() : records;
    if (!ordered.length) {
      const empty = document.createElement("div");
      empty.className = "empty-state";
      empty.textContent = "No records for this exercise yet.";
      container.append(empty);
      return;
    }

    ordered.forEach((record) => {
      const card = document.createElement("article");
      card.className = "history-card";
      const header = document.createElement("header");
      const date = document.createElement("h3");
      date.textContent = displayDate(record.date);
      const status = document.createElement("span");
      status.className = "pill";
      status.textContent = record.completed ? "Completed" : "Missed reps";
      header.append(date, status);
      const result = document.createElement("p");
      result.textContent = formatRecord(record);
      const next = document.createElement("p");
      const strong = document.createElement("strong");
      strong.textContent = "Next: ";
      next.append(strong, document.createTextNode(record.recommendation ? formatTarget(record.recommendation) : "Not available"));
      const reason = document.createElement("p");
      reason.className = "muted";
      reason.textContent = record.recommendation?.explanation || "";
      card.append(header, result, next, reason);
      if (record.notes) {
        const notes = document.createElement("p");
        notes.textContent = `Notes: ${record.notes}`;
        card.append(notes);
      }
      if (record.manualTarget) {
        const manual = document.createElement("p");
        manual.className = "muted";
        manual.textContent = "This session used a manually overridden target.";
        card.append(manual);
      }
      const actions = document.createElement("div");
      actions.className = "history-actions";
      const edit = document.createElement("button");
      edit.className = "button secondary compact";
      edit.textContent = "Edit";
      edit.addEventListener("click", () => openEditDialog(record.id));
      const remove = document.createElement("button");
      remove.className = "button ghost compact";
      remove.textContent = "Delete";
      remove.addEventListener("click", () => deleteRecord(record));
      actions.append(edit, remove);
      card.append(actions);
      container.append(card);
    });
  }

  function openExerciseHistory(exerciseId) {
    showView("history");
    document.getElementById("history-exercise").value = exerciseId;
    renderHistory();
  }

  function toggleHistorySort() {
    state.historyNewestFirst = !state.historyNewestFirst;
    const button = document.getElementById("history-sort");
    button.textContent = state.historyNewestFirst ? "Newest first" : "Oldest first";
    button.setAttribute("aria-pressed", String(state.historyNewestFirst));
    renderHistory();
  }

  function openEditDialog(id) {
    const record = state.records.find((item) => item.id === id);
    if (!record) return;
    const cardio = record.exerciseId === "cardio";
    const deadlift = record.exerciseId === findExerciseId(["deadlift", "conventional-deadlift"]);
    document.getElementById("edit-lifting-fields").hidden = cardio;
    document.getElementById("edit-cardio-fields").hidden = !cardio;
    document.getElementById("edit-backoff-fields").hidden = !deadlift;
    document.getElementById("edit-id").value = record.id;
    document.getElementById("edit-date").value = record.date;
    document.getElementById("edit-weight").value = record.weight ?? "";
    document.getElementById("edit-sets").value = record.sets ?? record.reps?.length ?? 1;
    document.getElementById("edit-reps").value = (record.reps || []).join(" / ");
    document.getElementById("edit-rpe").value = String(record.rpe ?? 8);
    document.getElementById("edit-completed").checked = Boolean(record.completed);
    document.getElementById("edit-duration").value = record.duration ?? "";
    document.getElementById("edit-zone2").checked = Boolean(record.zone2);
    document.getElementById("edit-sprint").checked = Boolean(record.sprint);
    document.getElementById("edit-backoff-weight").value = record.backoffWeight ?? "";
    document.getElementById("edit-backoff-sets").value = record.backoffSets ?? 2;
    document.getElementById("edit-backoff-reps").value = firstRep(record.backoffReps) ?? 5;
    document.getElementById("edit-backoffs-completed").checked = record.backoffsCompleted !== false;
    document.getElementById("edit-notes").value = record.notes || "";
    document.getElementById("edit-dialog").showModal();
  }

  async function saveEditedRecord(event) {
    event.preventDefault();
    try {
      const id = document.getElementById("edit-id").value;
      const record = state.records.find((item) => item.id === id);
      if (!record) throw new Error("That record no longer exists.");
      if (record.exerciseId === "cardio") {
        const duration = numberValue(document.getElementById("edit-duration").value, NaN);
        if (!Number.isFinite(duration) || duration < 1) throw new Error("Enter a valid cardio duration.");
        await DB.saveRecord({
          ...record,
          date: document.getElementById("edit-date").value,
          duration,
          zone2: document.getElementById("edit-zone2").checked,
          sprint: document.getElementById("edit-sprint").checked,
          notes: document.getElementById("edit-notes").value.trim(),
          updatedAt: new Date().toISOString()
        });
        await refreshState();
        document.getElementById("edit-dialog").close();
        renderAll();
        showStatus("Cardio record updated.", "success");
        return;
      }
      const reps = parseSetReps(document.getElementById("edit-reps").value);
      const sets = numberValue(document.getElementById("edit-sets").value, NaN);
      if (!Number.isInteger(sets) || sets < 1 || reps.length !== sets) throw new Error(`Enter exactly ${sets || "the selected number of"} set results.`);
      const updated = {
        ...record,
        date: document.getElementById("edit-date").value,
        weight: numberValue(document.getElementById("edit-weight").value, 0),
        sets,
        reps,
        rpe: numberValue(document.getElementById("edit-rpe").value, 8),
        completed: document.getElementById("edit-completed").checked,
        notes: document.getElementById("edit-notes").value.trim(),
        updatedAt: new Date().toISOString()
      };
      if (record.exerciseId === findExerciseId(["deadlift", "conventional-deadlift"])) {
        const backoffWeight = numberValue(document.getElementById("edit-backoff-weight").value, NaN);
        const backoffSets = numberValue(document.getElementById("edit-backoff-sets").value, NaN);
        const backoffRep = numberValue(document.getElementById("edit-backoff-reps").value, NaN);
        if (!Number.isFinite(backoffWeight) || backoffWeight < 0 || !Number.isInteger(backoffSets) || backoffSets < 1 || !Number.isInteger(backoffRep) || backoffRep < 1) {
          throw new Error("Enter valid deadlift backoff values.");
        }
        updated.backoffWeight = backoffWeight;
        updated.backoffSets = backoffSets;
        updated.backoffReps = Array.from({ length: backoffSets }, () => backoffRep);
        updated.backoffsCompleted = document.getElementById("edit-backoffs-completed").checked;
      }
      await DB.saveRecord(updated);
      await refreshState();
      await recalculateExercise(record.exerciseId);
      await refreshState();
      document.getElementById("edit-dialog").close();
      renderAll();
      showStatus("Record updated and later recommendations recalculated.", "success");
    } catch (error) {
      showStatus(error.message || "Could not update that record.", "error", 7000);
    }
  }

  async function deleteRecord(record) {
    const confirmed = await confirmAction(
      "Delete this record?",
      `${displayDate(record.date)} — ${formatRecord(record)}. This cannot be undone.`,
      "Delete"
    );
    if (!confirmed) return;
    await DB.deleteRecord(record.id);
    await refreshState();
    if (record.exerciseId !== "cardio") await recalculateExercise(record.exerciseId);
    await refreshState();
    renderAll();
    showStatus("Record deleted and recommendations recalculated.", "success");
  }

  async function recalculateExercise(exerciseId) {
    const history = recordsFor(exerciseId);
    for (let index = 0; index < history.length; index += 1) {
      const record = history[index];
      record.recommendation = automaticTarget(exerciseId, history.slice(0, index + 1));
      await DB.saveRecord(record);
    }
  }

  async function ensureStoredRecommendations() {
    const exerciseIds = [...new Set(state.records.map((record) => record.exerciseId).filter((id) => id !== "cardio"))];
    for (const exerciseId of exerciseIds) {
      const history = recordsFor(exerciseId);
      if (history.some((record) => !record.recommendation)) await recalculateExercise(exerciseId);
    }
  }

  function renderSettings() {
    const container = document.getElementById("exercise-settings");
    clear(container);
    exerciseEntries().forEach(([id]) => {
      const exercise = effectiveExercise(id);
      const section = document.createElement("section");
      section.className = "exercise-setting";
      const heading = document.createElement("h4");
      heading.textContent = exercise.name || titleCase(id);
      section.append(heading);

      const grid = document.createElement("div");
      grid.className = "form-grid";
      const increment = labeledNumber("Increment (lb)", exercise.increment ?? 5, 0.5, 100);
      increment.input.dataset.setting = "increment";
      increment.input.setAttribute("list", "increment-suggestions");
      const sets = labeledNumber("Working sets", exerciseSets(exercise), 1, 20);
      sets.input.dataset.setting = "sets";
      const minReps = labeledNumber("Minimum reps", exerciseRepMin(exercise), 1, 50);
      minReps.input.dataset.setting = "repMin";
      const maxReps = labeledNumber("Maximum reps", exerciseRepMax(exercise), 1, 50);
      maxReps.input.dataset.setting = "repMax";
      const targetRpeMin = labeledSelect("Target RPE low", rpeValues(), exerciseTargetRpeMin(exercise));
      targetRpeMin.input.dataset.setting = "targetRpeMin";
      const targetRpeMax = labeledSelect("Target RPE high", rpeValues(), exerciseTargetRpeMax(exercise));
      targetRpeMax.input.dataset.setting = "targetRpeMax";
      grid.append(increment.label, sets.label, minReps.label, maxReps.label, targetRpeMin.label, targetRpeMax.label);
      section.append(grid);

      const actions = document.createElement("div");
      actions.className = "setting-actions";
      if (exercise.optional || baseExercise(id).optional) {
        const enabled = document.createElement("button");
        enabled.className = "button ghost compact";
        enabled.textContent = exercise.enabled === false ? "Enable exercise" : "Disable optional exercise";
        enabled.addEventListener("click", () => toggleExercise(id));
        actions.append(enabled);
      }
      const save = document.createElement("button");
      save.className = "button secondary compact";
      save.textContent = "Save exercise settings";
      save.addEventListener("click", () => saveExerciseSettings(id, section));
      actions.append(save);

      workouts().filter((candidate) => workoutExerciseIds(candidate).includes(id) && workoutExerciseIds(candidate).length > 1).forEach((workout) => {
        const up = document.createElement("button");
        up.className = "button ghost compact";
        up.textContent = `Earlier · ${workout.shortName || workout.name}`;
        up.addEventListener("click", () => moveExercise(workout.id, id, -1));
        const down = document.createElement("button");
        down.className = "button ghost compact";
        down.textContent = `Later · ${workout.shortName || workout.name}`;
        down.addEventListener("click", () => moveExercise(workout.id, id, 1));
        actions.append(up, down);
      });
      section.append(actions);
      container.append(section);
    });
  }

  async function saveExerciseSettings(id, section) {
    const values = {};
    section.querySelectorAll("[data-setting]").forEach((input) => {
      values[input.dataset.setting] = numberValue(input.value, null);
    });
    if (!(values.increment > 0) || !(values.sets > 0) || !(values.repMin > 0) || values.repMax < values.repMin || values.targetRpeMin < 5 || values.targetRpeMax > 10 || values.targetRpeMax < values.targetRpeMin) {
      showStatus("Check the increment, rep range, and target RPE values.", "error");
      return;
    }
    state.settings.exerciseSettings[id] = { ...(state.settings.exerciseSettings[id] || {}), ...values };
    await DB.saveSettings(state.settings);
    renderAll();
    showStatus("Exercise settings saved. Past records were not changed.", "success");
  }

  async function toggleExercise(id) {
    const exercise = effectiveExercise(id);
    state.settings.exerciseSettings[id] = { ...(state.settings.exerciseSettings[id] || {}), enabled: exercise.enabled === false };
    await DB.saveSettings(state.settings);
    renderAll();
    showStatus(`${exercise.name} ${exercise.enabled === false ? "enabled" : "disabled"}.`, "success");
  }

  async function moveExercise(workoutId, exerciseId, direction) {
    const workout = getWorkout(workoutId);
    const order = orderedExerciseIds(workout);
    const index = order.indexOf(exerciseId);
    const next = index + direction;
    if (index < 0 || next < 0 || next >= order.length) {
      showStatus("That exercise is already at the end of the list.", "error");
      return;
    }
    [order[index], order[next]] = [order[next], order[index]];
    state.settings.exerciseOrder[workoutId] = order;
    await DB.saveSettings(state.settings);
    renderAll();
    showStatus("Exercise order updated; history stayed attached to each exercise.", "success");
  }

  async function exportJson() {
    try {
      const stamp = new Date().toISOString();
      await DB.setMeta("lastBackupAt", stamp);
      const snapshot = await DB.exportSnapshot();
      downloadBlob(JSON.stringify(snapshot, null, 2), `lift-tracker-backup-${localDate(new Date())}.json`, "application/json");
      renderBackupStatus(stamp);
      showStatus("Full JSON backup exported. Keep it somewhere safe.", "success");
    } catch (error) {
      showStatus(error.message || "Could not export the backup.", "error");
    }
  }

  async function exportCsv() {
    const headers = ["date", "exercise", "weight_lb", "sets", "set_reps", "rpe", "completed", "backoff_weight_lb", "backoff_sets", "backoff_reps", "backoffs_completed", "next_recommendation", "manual_target", "duration_minutes", "zone_2", "sprint", "notes"];
    const rows = state.records.map((record) => [
      record.date,
      record.exerciseId === "cardio" ? "Cardio" : (effectiveExercise(record.exerciseId)?.name || record.exerciseId),
      record.weight ?? "",
      record.sets ?? "",
      (record.reps || []).join("/"),
      record.rpe ?? "",
      record.completed ? "yes" : "no",
      record.backoffWeight ?? "",
      record.backoffSets ?? "",
      (record.backoffReps || []).join("/"),
      record.backoffSets ? (record.backoffsCompleted === false ? "no" : "yes") : "",
      record.recommendation ? formatTarget(record.recommendation) : "",
      record.manualTarget ? "yes" : "no",
      record.duration ?? "",
      record.zone2 ? "yes" : "no",
      record.sprint ? "yes" : "no",
      record.notes || ""
    ]);
    const csv = [headers, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
    downloadBlob(`\uFEFF${csv}`, `lift-tracker-history-${localDate(new Date())}.csv`, "text/csv;charset=utf-8");
    showStatus("CSV history exported.", "success");
  }

  async function importJson(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      if (file.size > 20 * 1024 * 1024) throw new Error("That backup is unexpectedly large (over 20 MB).");
      const snapshot = JSON.parse(await file.text());
      const mode = await chooseImportMode();
      if (!mode) return;
      if (mode === "replace") {
        const confirmed = await confirmAction(
          "Replace all local data?",
          "This deletes the current Lift Tracker records and settings on this device before restoring the backup.",
          "Replace everything"
        );
        if (!confirmed) return;
      }
      await DB.importSnapshot(snapshot, mode);
      await refreshState();
      await ensureStoredRecommendations();
      await refreshState();
      renderAll();
      showStatus(`Backup ${mode === "merge" ? "merged" : "restored"} successfully.`, "success", 7000);
    } catch (error) {
      showStatus(`Import failed: ${error.message || "invalid backup file"}`, "error", 10000);
    }
  }

  function chooseImportMode() {
    const dialog = document.getElementById("import-dialog");
    return new Promise((resolve) => {
      const onClose = () => resolve(["merge", "replace"].includes(dialog.returnValue) ? dialog.returnValue : null);
      dialog.addEventListener("close", onClose, { once: true });
      dialog.showModal();
    });
  }

  async function renderBackupStatus(knownStamp) {
    const stamp = knownStamp || await DB.getMeta("lastBackupAt");
    const text = stamp ? `Most recent JSON backup: ${new Date(stamp).toLocaleString()}.` : "No JSON backup has been exported yet.";
    document.getElementById("backup-summary").textContent = text;
    document.getElementById("backup-detail").textContent = `${text} Backups are not synchronized automatically.`;
  }

  async function registerServiceWorker() {
    if (!("serviceWorker" in navigator)) {
      document.getElementById("offline-status").textContent = "This browser does not support service workers; offline mode is unavailable.";
      return;
    }
    try {
      const registration = await navigator.serviceWorker.register("./service-worker.js", { scope: "./" });
      state.serviceWorkerRegistration = registration;
      if (registration.waiting) showUpdateBanner();
      registration.addEventListener("updatefound", () => {
        const worker = registration.installing;
        if (!worker) return;
        worker.addEventListener("statechange", () => {
          if (worker.state === "installed" && navigator.serviceWorker.controller) showUpdateBanner();
        });
      });
      navigator.serviceWorker.addEventListener("controllerchange", () => {
        if (state.updateRequested) window.location.reload();
        else updateConnectionStatus();
      });
      await navigator.serviceWorker.ready;
      document.getElementById("offline-status").textContent = "Ready offline. Test after this first online load finishes.";
      updateConnectionStatus();
    } catch (error) {
      console.error(error);
      document.getElementById("offline-status").textContent = "Offline setup failed. The app must be served over HTTPS (or localhost), not opened as a local file.";
    }
  }

  function showUpdateBanner() {
    document.getElementById("update-banner").hidden = false;
  }

  function activateWaitingWorker() {
    const worker = state.serviceWorkerRegistration?.waiting;
    state.updateRequested = true;
    if (worker) worker.postMessage({ type: "SKIP_WAITING" });
    else window.location.reload();
  }

  async function installApp() {
    if (!state.installPrompt) {
      document.getElementById("help-dialog").showModal();
      return;
    }
    state.installPrompt.prompt();
    await state.installPrompt.userChoice;
    state.installPrompt = null;
    document.getElementById("install-app").hidden = true;
  }

  function updateConnectionStatus() {
    const pill = document.getElementById("connection-pill");
    const online = navigator.onLine;
    const offlineReady = Boolean(navigator.serviceWorker?.controller);
    pill.textContent = online ? (offlineReady ? "Ready offline" : "Online") : "Offline";
    pill.className = `pill ${online ? "online" : "offline"}`;
  }

  function automaticTarget(exerciseId, history) {
    const exercise = effectiveExercise(exerciseId);
    try {
      return Progression.recommend(exerciseId, history, {
        exercise,
        settings: state.settings,
        heavySquatHistory: recordsFor(findExerciseId(["squat", "barbell-squat", "heavy-squat"])),
        allRecords: state.records
      });
    } catch (error) {
      console.error(`Recommendation error for ${exerciseId}`, error);
      return {
        status: "baseline",
        weight: null,
        sets: exerciseSets(exercise),
        reps: Array.from({ length: exerciseSets(exercise) }, () => exerciseRepMin(exercise)),
        explanation: "Enter a conservative baseline result to start recommendations.",
        source: "automatic"
      };
    }
  }

  function effectiveExercise(id) {
    const base = baseExercise(id);
    if (!base) return null;
    const override = state.settings.exerciseSettings?.[id] || {};
    const merged = { ...base, ...override };
    merged.enabled = override.enabled ?? base.enabledByDefault !== false;
    if (override.repMin != null || override.repMax != null) {
      merged.repRange = [override.repMin ?? exerciseRepMin(base), override.repMax ?? exerciseRepMax(base)];
      merged.minReps = merged.repRange[0];
      merged.maxReps = merged.repRange[1];
    }
    if (override.targetRpeMin != null || override.targetRpeMax != null) {
      merged.targetRpe = {
        min: override.targetRpeMin ?? exerciseTargetRpeMin(base),
        max: override.targetRpeMax ?? exerciseTargetRpeMax(base)
      };
    }
    return merged;
  }

  function formatTarget(target) {
    if (!target || target.status === "baseline" || target.weight == null) {
      if (target?.backoffSets) {
        return `Baseline must be established — 1×5 top set; then ${target.backoffSets}×${firstRep(target.backoffReps) ?? 5} backoffs calculated at about 90%`;
      }
      const setRep = target?.sets ? ` (${target.sets} set${target.sets === 1 ? "" : "s"} planned)` : "";
      return `Baseline must be established${setRep}`;
    }
    if (typeof Progression.formatPrescription === "function") {
      try { return Progression.formatPrescription(target); } catch (_) { /* fallback below */ }
    }
    const reps = normalizeReps(target.reps, target.sets);
    let text = `${formatNumber(target.weight)} lb — ${formatSetsReps(target.sets, reps)}`;
    if (target.backoffWeight != null) {
      const backoffSets = target.backoffSets ?? 2;
      const backoffReps = target.backoffReps ?? 5;
      text += `; then ${formatNumber(target.backoffWeight)} lb for ${backoffSets}×${backoffReps} backoffs`;
    }
    return text;
  }

  function formatRecord(record) {
    if (record.exerciseId === "cardio") {
      return `${record.duration || 0} min${record.zone2 ? " — Zone 2" : ""}${record.sprint ? " — 5-min sprint" : ""}`;
    }
    const weight = record.weight == null ? "Weight not entered" : `${formatNumber(record.weight)} lb`;
    const rpe = record.rpe == null ? "" : ` — RPE ${formatNumber(record.rpe)}`;
    let text = `${weight} — ${formatSetsReps(record.sets, record.reps)}${rpe}`;
    if (record.backoffWeight != null && record.backoffSets) {
      text += `; backoffs ${formatNumber(record.backoffWeight)} lb — ${formatSetsReps(record.backoffSets, record.backoffReps)}`;
      if (record.backoffsCompleted === false) text += " (not completed as prescribed)";
    }
    return text;
  }

  function formatSetsReps(sets, reps) {
    const list = normalizeReps(reps, sets);
    if (!list.length) return `${sets || 0} sets`;
    if (list.every((value) => value === list[0])) return `${sets || list.length}×${list[0]}`;
    return list.join(" / ");
  }

  function renderBackupStatusSoon() { renderBackupStatus().catch(console.error); }

  function workouts() {
    const value = Config.workouts || [];
    return Array.isArray(value) ? value : Object.entries(value).map(([id, workout]) => ({ id, ...workout }));
  }

  function getWorkout(id) {
    return workouts().find((workout) => workout.id === id) || (id === "cardio" ? { id: "cardio", name: "Cardio", type: "cardio", exerciseIds: [] } : null);
  }

  function rotation() {
    const value = Config.rotation || ["upper", "lower-squat", "cardio", "upper", "lower-deadlift", "cardio"];
    return value.map((item) => typeof item === "string" ? item : item.workoutId || item.id);
  }

  function uniqueWorkoutIds() {
    return [...new Set(rotation())];
  }

  function workoutExerciseIds(workout) {
    return workout?.exerciseIds || workout?.exercises || [];
  }

  function orderedExerciseIds(workout) {
    const base = workoutExerciseIds(workout);
    const saved = state.settings.exerciseOrder?.[workout?.id];
    if (!Array.isArray(saved)) return [...base];
    return [...saved.filter((id) => base.includes(id)), ...base.filter((id) => !saved.includes(id))];
  }

  function exerciseEntries() {
    const value = Config.exercises || {};
    return Array.isArray(value) ? value.map((exercise) => [exercise.id, exercise]) : Object.entries(value);
  }

  function baseExercise(id) {
    return exerciseEntries().find(([exerciseId]) => exerciseId === id)?.[1] || null;
  }

  function findExerciseId(candidates) {
    const entries = exerciseEntries();
    for (const candidate of candidates) {
      const exact = entries.find(([id]) => id === candidate);
      if (exact) return exact[0];
    }
    for (const candidate of candidates) {
      const fuzzy = entries.find(([id, exercise]) => id.includes(candidate) || String(exercise.name || "").toLowerCase().includes(candidate.replaceAll("-", " ")));
      if (fuzzy) return fuzzy[0];
    }
    return null;
  }

  function recordsFor(exerciseId) {
    return state.records.filter((record) => record.exerciseId === exerciseId).sort(compareRecords);
  }

  function compareRecords(a, b) {
    return String(a.date || a.createdAt || "").localeCompare(String(b.date || b.createdAt || "")) || String(a.createdAt || "").localeCompare(String(b.createdAt || "")) || String(a.id || "").localeCompare(String(b.id || ""));
  }

  function exerciseSets(exercise) {
    return numberValue(exercise?.sets ?? exercise?.prescription?.sets, 1);
  }

  function exerciseRepMin(exercise) {
    return numberValue(exercise?.repMin ?? exercise?.minReps ?? exercise?.repRange?.min ?? exercise?.repRange?.[0] ?? exercise?.reps?.[0] ?? exercise?.reps, 1);
  }

  function exerciseRepMax(exercise) {
    return numberValue(exercise?.repMax ?? exercise?.maxReps ?? exercise?.repRange?.max ?? exercise?.repRange?.[1] ?? exercise?.reps?.[1] ?? exercise?.reps, exerciseRepMin(exercise));
  }

  function exercisePreferredRpe(exercise) {
    const explicit = numberValue(exercise?.preferredRpe, null);
    if (explicit != null) return explicit;
    const direct = numberValue(exercise?.targetRpe, null);
    if (direct != null) return direct;
    const min = numberValue(exercise?.targetRpe?.min, 7);
    const max = numberValue(exercise?.targetRpe?.max, 9);
    return Math.round(((min + max) / 2) * 2) / 2;
  }

  function exerciseTargetRpeMin(exercise) {
    return numberValue(exercise?.targetRpe?.min ?? exercise?.targetRpeMin ?? exercise?.targetRpe, 7);
  }

  function exerciseTargetRpeMax(exercise) {
    return numberValue(exercise?.targetRpe?.max ?? exercise?.targetRpeMax ?? exercise?.targetRpe, 9);
  }

  function firstRep(reps) {
    return Array.isArray(reps) ? reps[0] : numberValue(reps, null);
  }

  function normalizeReps(reps, sets) {
    if (Array.isArray(reps)) return reps.map(Number).filter(Number.isFinite);
    const value = Number(reps);
    return Number.isFinite(value) ? Array.from({ length: Number(sets) || 1 }, () => value) : [];
  }

  function parseSetReps(text) {
    return String(text || "").split(/[\/,,\s]+/).filter(Boolean).map(Number).filter((value) => Number.isInteger(value) && value >= 0);
  }

  function copyPrescription(value) {
    return value ? JSON.parse(JSON.stringify(value)) : null;
  }

  function workoutSummary(id) {
    if (id === "upper") return "Bench plus upper-body assistance. Optional Zone 2 can be added separately.";
    if (id === "lower-squat") return "Heavy squat, Romanian deadlift, leg curl, and optional calves.";
    if (id === "lower-deadlift") return "Deadlift top set and backoffs, easy light squat, leg curl, and leg extension.";
    return "Approximately 30–60 minutes of Zone 2, with an optional five-minute sprint.";
  }

  function workoutGuidance(id) {
    if (id === "upper") return "For bench, enter the hardest work-set RPE—normally the final set. Assistance RPE is the hardest or final set.";
    if (id === "lower-squat") return "For squat, enter the hardest work-set RPE—normally the final set. Keep progression productive and conservative.";
    if (id === "lower-deadlift") return "Deadlift RPE refers to the top set. Backoffs are about 90%. Light squat should remain intentionally easy at RPE 6–7.";
    return "Keep cardio logging simple: duration, Zone 2, optional sprint, and notes.";
  }

  function fillRpeSelects() {
    document.querySelectorAll("select.entry-rpe, #edit-rpe").forEach((select) => {
      populateRpeSelect(select);
      select.value = "8";
    });
  }

  function populateRpeSelect(select) {
    clear(select);
    rpeValues().forEach((value) => {
      const option = document.createElement("option");
      option.value = String(value);
      option.textContent = String(value);
      select.append(option);
    });
  }

  function rpeValues() {
    return Array.from({ length: 11 }, (_, index) => 5 + index * 0.5);
  }

  function labeledNumber(text, value, min, max) {
    const label = document.createElement("label");
    label.append(document.createTextNode(text));
    const input = document.createElement("input");
    input.className = "input";
    input.type = "number";
    input.inputMode = "decimal";
    input.min = String(min);
    input.max = String(max);
    input.step = min < 1 ? "0.5" : "1";
    input.value = String(value);
    label.append(input);
    return { label, input };
  }

  function labeledSelect(text, values, selected) {
    const label = document.createElement("label");
    label.append(document.createTextNode(text));
    const input = document.createElement("select");
    input.className = "input";
    values.forEach((value) => {
      const option = document.createElement("option");
      option.value = String(value);
      option.textContent = String(value);
      input.append(option);
    });
    input.value = String(selected);
    label.append(input);
    return { label, input };
  }

  function confirmAction(title, message, actionLabel) {
    const dialog = document.getElementById("confirm-dialog");
    document.getElementById("confirm-title").textContent = title;
    document.getElementById("confirm-message").textContent = message;
    document.getElementById("confirm-action").textContent = actionLabel;
    return new Promise((resolve) => {
      dialog.addEventListener("close", () => resolve(dialog.returnValue === "confirm"), { once: true });
      dialog.showModal();
    });
  }

  function showStatus(message, type = "success", duration = 4200) {
    const element = document.getElementById("status-message");
    clearTimeout(state.statusTimer);
    element.textContent = message;
    element.className = `status-message ${type}`;
    element.hidden = false;
    state.statusTimer = setTimeout(() => { element.hidden = true; }, duration);
  }

  function downloadBlob(content, filename, type) {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  function csvCell(value) {
    const text = String(value ?? "");
    // Prevent notes beginning with spreadsheet formula characters from being
    // interpreted as formulas when the CSV is opened in Excel or Sheets.
    const safe = /^[=+\-@]/.test(text) ? `'${text}` : text;
    return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
  }

  function localDate(date) {
    const offset = date.getTimezoneOffset() * 60000;
    return new Date(date.getTime() - offset).toISOString().slice(0, 10);
  }

  function displayDate(value) {
    if (!value) return "Unknown date";
    const date = new Date(`${value}T12:00:00`);
    return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
  }

  function formatNumber(value) {
    return Number(value).toLocaleString(undefined, { maximumFractionDigits: 2 });
  }

  function titleCase(value) {
    return String(value || "").replaceAll("-", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
  }

  function numberValue(value, fallback) {
    const number = Number(value);
    return Number.isFinite(number) ? number : fallback;
  }

  function clear(element) {
    while (element?.firstChild) element.removeChild(element.firstChild);
  }

  function structuredCloneSafe(value) {
    return typeof structuredClone === "function" ? structuredClone(value) : JSON.parse(JSON.stringify(value));
  }

  function deepMerge(target, source) {
    if (!source || typeof source !== "object") return target;
    Object.entries(source).forEach(([key, value]) => {
      if (value && typeof value === "object" && !Array.isArray(value)) {
        target[key] = deepMerge(target[key] && typeof target[key] === "object" ? target[key] : {}, value);
      } else target[key] = value;
    });
    return target;
  }

  async function requestPersistentStorage() {
    if (!navigator.storage?.persist) return;
    try {
      const persisted = await navigator.storage.persist();
      await DB.setMeta("persistentStorageGranted", Boolean(persisted));
    } catch (_) {
      // Persistent storage is a best-effort enhancement; JSON backups remain essential.
    }
  }

  window.addEventListener("load", renderBackupStatusSoon);
})();
