(function (global) {
  "use strict";

  // IndexedDB is origin-scoped. This deliberately app-specific name prevents
  // collisions with other tools hosted on the same GitHub Pages site.
  const DB_NAME = "jbcodysc-lift-tracker";
  const DB_VERSION = 1;
  const SNAPSHOT_SCHEMA_VERSION = 1;
  const SNAPSHOT_APP_ID = "lift-tracker";

  const RECORDS_STORE = "records";
  const SETTINGS_STORE = "settings";
  const META_STORE = "meta";
  const SETTINGS_KEY = "app";
  const SEED_META_KEY = "initialSeedSchemaVersion";

  const MAX_RECORDS_PER_IMPORT = 100000;
  const MAX_JSON_DEPTH = 40;
  const MAX_JSON_NODES = 300000;
  const MAX_JSON_CHARS = 50 * 1024 * 1024;
  const MAX_SINGLE_STRING_CHARS = 2 * 1024 * 1024;

  const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
  const ISO_TIMESTAMP_PATTERN =
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/;
  const UNSAFE_PROPERTY_NAMES = new Set(["__proto__", "prototype", "constructor"]);

  let databasePromise = null;
  let fallbackIdCounter = 0;

  function isPlainObject(value) {
    if (value === null || typeof value !== "object" || Array.isArray(value)) {
      return false;
    }
    const prototype = Object.getPrototypeOf(value);
    // Accept ordinary objects created in another same-origin realm (for
    // example, a file picker/helper iframe) while still rejecting Date,
    // class instances, Blob, Map, and other structured-clone-only values.
    return prototype === null ||
      (Object.prototype.toString.call(value) === "[object Object]" &&
        Object.getPrototypeOf(prototype) === null);
  }

  function assertPlainObject(value, label) {
    if (!isPlainObject(value)) {
      throw new TypeError(label + " must be a plain object.");
    }
  }

  function assertSafePropertyName(key, path) {
    if (UNSAFE_PROPERTY_NAMES.has(key)) {
      throw new TypeError(path + " contains the unsupported property name '" + key + "'.");
    }
  }

  /**
   * IndexedDB can store values that JSON cannot reproduce (Date, Blob, undefined,
   * cycles, and more). Backups are intentionally limited to lossless JSON data.
   */
  function assertJsonData(value, label) {
    const state = {
      nodes: 0,
      chars: 0,
      ancestors: new WeakSet()
    };

    function visit(item, path, depth) {
      state.nodes += 1;
      if (state.nodes > MAX_JSON_NODES) {
        throw new RangeError(label + " is too complex to store safely.");
      }
      if (depth > MAX_JSON_DEPTH) {
        throw new RangeError(path + " is nested too deeply.");
      }

      if (item === null || typeof item === "boolean") {
        return;
      }
      if (typeof item === "string") {
        if (item.length > MAX_SINGLE_STRING_CHARS) {
          throw new RangeError(path + " contains a string that is too large.");
        }
        state.chars += item.length;
        if (state.chars > MAX_JSON_CHARS) {
          throw new RangeError(label + " is too large to store safely.");
        }
        return;
      }
      if (typeof item === "number") {
        if (!Number.isFinite(item)) {
          throw new TypeError(path + " must not contain NaN or Infinity.");
        }
        return;
      }
      if (typeof item !== "object") {
        throw new TypeError(path + " contains a value that JSON cannot preserve.");
      }
      if (state.ancestors.has(item)) {
        throw new TypeError(path + " contains a circular reference.");
      }

      state.ancestors.add(item);
      if (Array.isArray(item)) {
        for (let index = 0; index < item.length; index += 1) {
          if (!Object.prototype.hasOwnProperty.call(item, index)) {
            throw new TypeError(path + " contains a sparse array, which is not supported.");
          }
          visit(item[index], path + "[" + index + "]", depth + 1);
        }
      } else {
        assertPlainObject(item, path);
        if (Object.getOwnPropertySymbols(item).length > 0) {
          throw new TypeError(path + " must not contain symbol properties.");
        }
        const keys = Object.keys(item);
        for (const key of keys) {
          assertSafePropertyName(key, path);
          const descriptor = Object.getOwnPropertyDescriptor(item, key);
          if (!descriptor || typeof descriptor.get === "function" || typeof descriptor.set === "function") {
            throw new TypeError(path + "." + key + " must be a normal data property.");
          }
          state.chars += key.length;
          if (state.chars > MAX_JSON_CHARS) {
            throw new RangeError(label + " is too large to store safely.");
          }
          visit(item[key], path + "." + key, depth + 1);
        }
      }
      state.ancestors.delete(item);
    }

    visit(value, label, 0);
  }

  function cloneJson(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function isValidIsoDate(value) {
    if (typeof value !== "string") {
      return false;
    }
    const match = ISO_DATE_PATTERN.exec(value);
    if (!match) {
      return false;
    }
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    if (year < 1900 || month < 1 || month > 12 || day < 1) {
      return false;
    }
    const daysInMonth = [31, year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28,
      31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    return day <= daysInMonth[month - 1];
  }

  function isValidIsoTimestamp(value) {
    return typeof value === "string" &&
      ISO_TIMESTAMP_PATTERN.test(value) &&
      Number.isFinite(Date.parse(value));
  }

  function assertNonEmptyString(value, label, maxLength) {
    if (typeof value !== "string" || value.trim() === "") {
      throw new TypeError(label + " must be a non-empty string.");
    }
    if (value.length > maxLength) {
      throw new RangeError(label + " is too long.");
    }
    if (/[\u0000-\u001f\u007f]/.test(value)) {
      throw new TypeError(label + " must not contain control characters.");
    }
  }

  function assertRecordShape(record, options) {
    const requireId = !options || options.requireId !== false;
    assertPlainObject(record, "record");
    if (requireId || record.id !== undefined) {
      assertNonEmptyString(record.id, "record.id", 256);
    }
    assertNonEmptyString(record.exerciseId, "record.exerciseId", 128);
    if (!isValidIsoDate(record.date)) {
      throw new TypeError("record.date must be a real calendar date in YYYY-MM-DD format.");
    }
    if (record.createdAt !== undefined && !isValidIsoTimestamp(record.createdAt)) {
      throw new TypeError("record.createdAt must be an ISO timestamp with a timezone.");
    }
    if (record.updatedAt !== undefined && !isValidIsoTimestamp(record.updatedAt)) {
      throw new TypeError("record.updatedAt must be an ISO timestamp with a timezone.");
    }
  }

  function compareText(left, right) {
    if (left < right) {
      return -1;
    }
    if (left > right) {
      return 1;
    }
    return 0;
  }

  function compareRecords(left, right) {
    const dateComparison = compareText(left.date || "", right.date || "");
    if (dateComparison !== 0) {
      return dateComparison;
    }
    const createdComparison = compareText(left.createdAt || "", right.createdAt || "");
    if (createdComparison !== 0) {
      return createdComparison;
    }
    return compareText(String(left.id || ""), String(right.id || ""));
  }

  function sortRecords(records) {
    return records.slice().sort(compareRecords);
  }

  function makeId() {
    if (global.crypto && typeof global.crypto.randomUUID === "function") {
      return "lt-" + global.crypto.randomUUID();
    }

    if (global.crypto && typeof global.crypto.getRandomValues === "function") {
      const bytes = new Uint8Array(16);
      global.crypto.getRandomValues(bytes);
      bytes[6] = (bytes[6] & 0x0f) | 0x40;
      bytes[8] = (bytes[8] & 0x3f) | 0x80;
      const hex = Array.from(bytes, function (byte) {
        return byte.toString(16).padStart(2, "0");
      }).join("");
      return "lt-" + hex;
    }

    // Very old browser fallback. Timestamp, counter, and two random samples make
    // accidental collisions extremely unlikely even without Web Crypto.
    fallbackIdCounter = (fallbackIdCounter + 1) % 0x1000000;
    return "lt-" + Date.now().toString(36) + "-" +
      fallbackIdCounter.toString(36) + "-" +
      Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
  }

  function requestToPromise(request) {
    return new Promise(function (resolve, reject) {
      request.onsuccess = function () {
        resolve(request.result);
      };
      request.onerror = function () {
        reject(request.error || new Error("IndexedDB request failed."));
      };
    });
  }

  function transactionToPromise(transaction) {
    let settled = false;
    const promise = new Promise(function (resolve, reject) {
      transaction.oncomplete = function () {
        if (!settled) {
          settled = true;
          resolve();
        }
      };
      transaction.onabort = function () {
        if (!settled) {
          settled = true;
          reject(transaction.error || new Error("IndexedDB transaction was aborted."));
        }
      };
      transaction.onerror = function () {
        if (!settled) {
          settled = true;
          reject(transaction.error || new Error("IndexedDB transaction failed."));
        }
      };
    });
    // Attach a rejection handler immediately. Callers still await the original
    // promise, but a request-level failure cannot create an unhandled rejection.
    promise.catch(function () {});
    return promise;
  }

  function init() {
    if (!global.indexedDB) {
      return Promise.reject(new Error(
        "IndexedDB is unavailable. Use a current browser and do not use a restricted private-browsing mode."
      ));
    }
    if (databasePromise) {
      return databasePromise;
    }

    databasePromise = new Promise(function (resolve, reject) {
      const request = global.indexedDB.open(DB_NAME, DB_VERSION);
      let settled = false;

      request.onupgradeneeded = function () {
        const database = request.result;
        const transaction = request.transaction;
        let recordsStore;

        if (!database.objectStoreNames.contains(RECORDS_STORE)) {
          recordsStore = database.createObjectStore(RECORDS_STORE, { keyPath: "id" });
        } else {
          recordsStore = transaction.objectStore(RECORDS_STORE);
        }
        if (!recordsStore.indexNames.contains("exerciseId")) {
          recordsStore.createIndex("exerciseId", "exerciseId", { unique: false });
        }
        if (!recordsStore.indexNames.contains("date")) {
          recordsStore.createIndex("date", "date", { unique: false });
        }

        if (!database.objectStoreNames.contains(SETTINGS_STORE)) {
          database.createObjectStore(SETTINGS_STORE, { keyPath: "key" });
        }
        if (!database.objectStoreNames.contains(META_STORE)) {
          database.createObjectStore(META_STORE, { keyPath: "key" });
        }
      };

      request.onsuccess = function () {
        if (settled) {
          request.result.close();
          return;
        }
        settled = true;
        const database = request.result;
        database.onversionchange = function () {
          database.close();
          databasePromise = null;
        };
        resolve(database);
      };

      request.onerror = function () {
        if (!settled) {
          settled = true;
          databasePromise = null;
          reject(request.error || new Error("Could not open the local lifting database."));
        }
      };

      request.onblocked = function () {
        if (!settled) {
          settled = true;
          databasePromise = null;
          reject(new Error(
            "The lifting database is open in another tab running an older version. Close the other tab and try again."
          ));
        }
      };
    });

    return databasePromise;
  }

  async function getAllRecords() {
    const database = await init();
    const transaction = database.transaction(RECORDS_STORE, "readonly");
    const done = transactionToPromise(transaction);
    const rows = await requestToPromise(transaction.objectStore(RECORDS_STORE).getAll());
    await done;
    return sortRecords(rows);
  }

  async function getRecordsByExercise(exerciseId) {
    assertNonEmptyString(exerciseId, "exerciseId", 128);
    const database = await init();
    const transaction = database.transaction(RECORDS_STORE, "readonly");
    const done = transactionToPromise(transaction);
    const index = transaction.objectStore(RECORDS_STORE).index("exerciseId");
    const rows = await requestToPromise(index.getAll(exerciseId));
    await done;
    return sortRecords(rows);
  }

  async function getRecord(id) {
    assertNonEmptyString(id, "id", 256);
    const database = await init();
    const transaction = database.transaction(RECORDS_STORE, "readonly");
    const done = transactionToPromise(transaction);
    const row = await requestToPromise(transaction.objectStore(RECORDS_STORE).get(id));
    await done;
    return row === undefined ? null : row;
  }

  async function saveRecord(record) {
    assertJsonData(record, "record");
    const candidate = cloneJson(record);
    assertRecordShape(candidate, { requireId: false });
    if (candidate.id === undefined) {
      candidate.id = makeId();
    }

    const database = await init();
    const transaction = database.transaction(RECORDS_STORE, "readwrite");
    const done = transactionToPromise(transaction);
    const store = transaction.objectStore(RECORDS_STORE);
    const existing = await requestToPromise(store.get(candidate.id));
    const now = new Date().toISOString();

    if (existing && isValidIsoTimestamp(existing.createdAt)) {
      candidate.createdAt = existing.createdAt;
    } else if (candidate.createdAt === undefined) {
      candidate.createdAt = now;
    }
    candidate.updatedAt = now;
    assertRecordShape(candidate, { requireId: true });

    await requestToPromise(store.put(candidate));
    await done;
    return cloneJson(candidate);
  }

  async function deleteRecord(id) {
    assertNonEmptyString(id, "id", 256);
    const database = await init();
    const transaction = database.transaction(RECORDS_STORE, "readwrite");
    const done = transactionToPromise(transaction);
    const store = transaction.objectStore(RECORDS_STORE);
    const existing = await requestToPromise(store.get(id));
    if (existing !== undefined) {
      await requestToPromise(store.delete(id));
    }
    await done;
    return existing !== undefined;
  }

  function mergeObjects(base, override) {
    const result = {};
    for (const key of Object.keys(base)) {
      result[key] = cloneJson(base[key]);
    }
    for (const key of Object.keys(override)) {
      if (isPlainObject(result[key]) && isPlainObject(override[key])) {
        result[key] = mergeObjects(result[key], override[key]);
      } else {
        result[key] = cloneJson(override[key]);
      }
    }
    return result;
  }

  async function getSettings(defaults) {
    if (defaults !== undefined) {
      assertJsonData(defaults, "defaults");
      assertPlainObject(defaults, "defaults");
    }
    const database = await init();
    const transaction = database.transaction(SETTINGS_STORE, "readonly");
    const done = transactionToPromise(transaction);
    const row = await requestToPromise(transaction.objectStore(SETTINGS_STORE).get(SETTINGS_KEY));
    await done;

    const stored = row && row.value ? row.value : {};
    assertJsonData(stored, "saved settings");
    assertPlainObject(stored, "saved settings");
    if (defaults === undefined) {
      return cloneJson(stored);
    }
    return mergeObjects(defaults, stored);
  }

  async function saveSettings(settings) {
    assertJsonData(settings, "settings");
    assertPlainObject(settings, "settings");
    const saved = cloneJson(settings);
    const database = await init();
    const transaction = database.transaction(SETTINGS_STORE, "readwrite");
    const done = transactionToPromise(transaction);
    await requestToPromise(transaction.objectStore(SETTINGS_STORE).put({
      key: SETTINGS_KEY,
      value: saved
    }));
    await done;
    return cloneJson(saved);
  }

  function assertMetaKey(key) {
    assertNonEmptyString(key, "meta key", 128);
    assertSafePropertyName(key, "meta key");
  }

  async function getMeta(key) {
    assertMetaKey(key);
    const database = await init();
    const transaction = database.transaction(META_STORE, "readonly");
    const done = transactionToPromise(transaction);
    const row = await requestToPromise(transaction.objectStore(META_STORE).get(key));
    await done;
    if (row === undefined) {
      return undefined;
    }
    assertJsonData(row.value, "saved metadata");
    return cloneJson(row.value);
  }

  async function setMeta(key, value) {
    assertMetaKey(key);
    assertJsonData(value, "metadata value");
    const saved = cloneJson(value);
    const database = await init();
    const transaction = database.transaction(META_STORE, "readwrite");
    const done = transactionToPromise(transaction);
    await requestToPromise(transaction.objectStore(META_STORE).put({ key: key, value: saved }));
    await done;
    return cloneJson(saved);
  }

  async function exportSnapshot() {
    const database = await init();
    const transaction = database.transaction(
      [RECORDS_STORE, SETTINGS_STORE, META_STORE],
      "readonly"
    );
    const done = transactionToPromise(transaction);
    const recordsRequest = requestToPromise(transaction.objectStore(RECORDS_STORE).getAll());
    const settingsRequest = requestToPromise(
      transaction.objectStore(SETTINGS_STORE).get(SETTINGS_KEY)
    );
    const metaRequest = requestToPromise(transaction.objectStore(META_STORE).getAll());
    const results = await Promise.all([recordsRequest, settingsRequest, metaRequest]);
    await done;

    const meta = {};
    results[2].slice().sort(function (left, right) {
      return compareText(left.key, right.key);
    }).forEach(function (row) {
      meta[row.key] = row.value;
    });

    const snapshot = {
      appId: SNAPSHOT_APP_ID,
      schemaVersion: SNAPSHOT_SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      records: sortRecords(results[0]),
      settings: results[1] && results[1].value ? results[1].value : {},
      meta: meta
    };
    assertJsonData(snapshot, "snapshot");
    return cloneJson(snapshot);
  }

  function parseAndValidateSnapshot(snapshot) {
    let parsed = snapshot;
    if (typeof snapshot === "string") {
      if (snapshot.length > MAX_JSON_CHARS) {
        throw new RangeError("The backup file is too large to import safely.");
      }
      try {
        parsed = JSON.parse(snapshot.replace(/^\uFEFF/, ""));
      } catch (error) {
        throw new TypeError("The selected file is not valid JSON: " + error.message);
      }
    }

    assertJsonData(parsed, "snapshot");
    assertPlainObject(parsed, "snapshot");

    const allowedKeys = new Set([
      "appId", "schemaVersion", "exportedAt", "records", "settings", "meta"
    ]);
    for (const key of Object.keys(parsed)) {
      if (!allowedKeys.has(key)) {
        throw new TypeError("The backup contains an unknown top-level field: " + key + ".");
      }
    }
    for (const requiredKey of allowedKeys) {
      if (!Object.prototype.hasOwnProperty.call(parsed, requiredKey)) {
        throw new TypeError("The backup is missing the required field: " + requiredKey + ".");
      }
    }

    if (parsed.appId !== SNAPSHOT_APP_ID) {
      throw new TypeError("This file is not a Lift Tracker backup.");
    }
    if (parsed.schemaVersion !== SNAPSHOT_SCHEMA_VERSION) {
      throw new TypeError(
        "Unsupported backup schema version " + String(parsed.schemaVersion) +
        ". This app accepts schema version " + SNAPSHOT_SCHEMA_VERSION + "."
      );
    }
    if (!isValidIsoTimestamp(parsed.exportedAt)) {
      throw new TypeError("snapshot.exportedAt must be a valid ISO timestamp.");
    }
    if (!Array.isArray(parsed.records)) {
      throw new TypeError("snapshot.records must be an array.");
    }
    if (parsed.records.length > MAX_RECORDS_PER_IMPORT) {
      throw new RangeError("The backup contains too many workout records.");
    }
    assertPlainObject(parsed.settings, "snapshot.settings");
    assertPlainObject(parsed.meta, "snapshot.meta");

    const ids = new Set();
    parsed.records.forEach(function (record, index) {
      assertRecordShape(record, { requireId: true });
      if (ids.has(record.id)) {
        throw new TypeError("The backup contains the duplicate record id '" + record.id + "'.");
      }
      ids.add(record.id);
      // Include the index in errors produced by the structural checks above.
      if (!isValidIsoDate(record.date)) {
        throw new TypeError("snapshot.records[" + index + "].date is invalid.");
      }
    });
    for (const key of Object.keys(parsed.meta)) {
      assertMetaKey(key);
    }

    const serializedLength = JSON.stringify(parsed).length;
    if (serializedLength > MAX_JSON_CHARS) {
      throw new RangeError("The backup file is too large to import safely.");
    }
    return cloneJson(parsed);
  }

  async function importSnapshot(snapshot, mode) {
    if (mode !== "merge" && mode !== "replace") {
      throw new TypeError("Import mode must be either 'merge' or 'replace'.");
    }
    const imported = parseAndValidateSnapshot(snapshot);
    const database = await init();
    const transaction = database.transaction(
      [RECORDS_STORE, SETTINGS_STORE, META_STORE],
      "readwrite"
    );
    const done = transactionToPromise(transaction);
    const recordsStore = transaction.objectStore(RECORDS_STORE);
    const settingsStore = transaction.objectStore(SETTINGS_STORE);
    const metaStore = transaction.objectStore(META_STORE);

    if (mode === "replace") {
      recordsStore.clear();
      settingsStore.clear();
      metaStore.clear();
      imported.records.forEach(function (record) {
        recordsStore.put(record);
      });
      settingsStore.put({ key: SETTINGS_KEY, value: imported.settings });
      Object.keys(imported.meta).forEach(function (key) {
        metaStore.put({ key: key, value: imported.meta[key] });
      });
    } else {
      const existingSettingsRow = await requestToPromise(settingsStore.get(SETTINGS_KEY));
      const existingSettings = existingSettingsRow && existingSettingsRow.value
        ? existingSettingsRow.value
        : {};
      assertJsonData(existingSettings, "saved settings");
      assertPlainObject(existingSettings, "saved settings");

      imported.records.forEach(function (record) {
        // put() is intentional: an imported record with an existing stable id
        // replaces that record; unrelated local records remain untouched.
        recordsStore.put(record);
      });
      settingsStore.put({
        key: SETTINGS_KEY,
        value: mergeObjects(existingSettings, imported.settings)
      });
      Object.keys(imported.meta).forEach(function (key) {
        metaStore.put({ key: key, value: imported.meta[key] });
      });
    }

    await done;
    return {
      mode: mode,
      recordsImported: imported.records.length,
      settingsImported: true,
      metaKeysImported: Object.keys(imported.meta).length,
      sourceExportedAt: imported.exportedAt
    };
  }

  async function seedIfEmpty(records, defaultSettings) {
    if (!Array.isArray(records)) {
      throw new TypeError("Seed records must be an array.");
    }
    if (records.length > MAX_RECORDS_PER_IMPORT) {
      throw new RangeError("There are too many seed records.");
    }
    if (defaultSettings !== undefined) {
      assertJsonData(defaultSettings, "default settings");
      assertPlainObject(defaultSettings, "default settings");
    }

    const now = new Date().toISOString();
    const preparedRecords = records.map(function (record) {
      assertJsonData(record, "seed record");
      const prepared = cloneJson(record);
      assertRecordShape(prepared, { requireId: false });
      if (prepared.id === undefined) {
        prepared.id = makeId();
      }
      if (prepared.createdAt === undefined) {
        prepared.createdAt = now;
      }
      if (prepared.updatedAt === undefined) {
        prepared.updatedAt = prepared.createdAt;
      }
      assertRecordShape(prepared, { requireId: true });
      return prepared;
    });
    const seedIds = new Set();
    preparedRecords.forEach(function (record) {
      if (seedIds.has(record.id)) {
        throw new TypeError("Seed records contain the duplicate id '" + record.id + "'.");
      }
      seedIds.add(record.id);
    });

    const database = await init();
    const transaction = database.transaction(
      [RECORDS_STORE, SETTINGS_STORE, META_STORE],
      "readwrite"
    );
    const done = transactionToPromise(transaction);
    const recordsStore = transaction.objectStore(RECORDS_STORE);
    const settingsStore = transaction.objectStore(SETTINGS_STORE);
    const metaStore = transaction.objectStore(META_STORE);
    const results = await Promise.all([
      requestToPromise(recordsStore.count()),
      requestToPromise(settingsStore.get(SETTINGS_KEY)),
      requestToPromise(metaStore.get(SEED_META_KEY))
    ]);
    const isEmpty = results[0] === 0;
    const settingsAreEmpty = results[1] === undefined;
    const seedMarkerExists = results[2] !== undefined;
    const shouldSeed = isEmpty && !seedMarkerExists;

    if (shouldSeed) {
      preparedRecords.forEach(function (record) {
        recordsStore.add(record);
      });
    }
    if (settingsAreEmpty && defaultSettings !== undefined) {
      settingsStore.add({ key: SETTINGS_KEY, value: cloneJson(defaultSettings) });
    }
    if (!seedMarkerExists) {
      // The marker is separate from record count so intentionally deleting every
      // starter record does not make those records reappear on the next launch.
      metaStore.add({ key: SEED_META_KEY, value: SNAPSHOT_SCHEMA_VERSION });
    }
    await done;

    return {
      seeded: shouldSeed,
      recordsAdded: shouldSeed ? preparedRecords.length : 0,
      settingsAdded: settingsAreEmpty && defaultSettings !== undefined
    };
  }

  global.LiftDB = Object.freeze({
    DB_NAME: DB_NAME,
    DB_VERSION: DB_VERSION,
    SNAPSHOT_SCHEMA_VERSION: SNAPSHOT_SCHEMA_VERSION,
    init: init,
    getAllRecords: getAllRecords,
    getRecordsByExercise: getRecordsByExercise,
    getRecord: getRecord,
    saveRecord: saveRecord,
    deleteRecord: deleteRecord,
    getSettings: getSettings,
    saveSettings: saveSettings,
    getMeta: getMeta,
    setMeta: setMeta,
    exportSnapshot: exportSnapshot,
    importSnapshot: importSnapshot,
    seedIfEmpty: seedIfEmpty
  });
})(globalThis);
