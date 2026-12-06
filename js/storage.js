import {
  createInitialState,
  LEGACY_STORAGE_KEY,
  normalizeState,
  OLDER_STORAGE_KEY,
  PREVIOUS_STORAGE_KEY,
  serializeState,
  STORAGE_KEY,
} from "./state.js";

export function loadState(storage) {
  try {
    storage ??= globalThis.localStorage;
    let raw = storage.getItem(STORAGE_KEY);
    let shouldMigrate = false;
    if (raw === null) {
      raw = storage.getItem(PREVIOUS_STORAGE_KEY);
      if (raw === null) raw = storage.getItem(OLDER_STORAGE_KEY);
      if (raw === null) raw = storage.getItem(LEGACY_STORAGE_KEY);
      shouldMigrate = raw !== null;
    }
    if (raw === null) return { state: createInitialState(), warning: "" };
    try {
      const state = normalizeState(JSON.parse(raw));
      const migrated = shouldMigrate || JSON.parse(raw).version !== state.version;
      if (migrated) {
        try {
          storage.setItem(STORAGE_KEY, JSON.stringify(serializeState(state)));
        } catch (error) {
          return {
            state,
            warning: `Your existing group was loaded, but the updated amount format could not be saved. ${error.message}`,
          };
        }
      }
      return { state, warning: "" };
    } catch (error) {
      return {
        state: createInitialState(),
        warning: `Saved data could not be read: ${error.message} Your original data is kept as a recovery copy if you save new changes.`,
        invalidRaw: raw,
      };
    }
  } catch (error) {
    return {
      state: createInitialState(),
      warning: `Browser storage is unavailable, so this group cannot be saved here. Try a browser context that allows local storage. ${error.message}`,
      unavailable: true,
    };
  }
}

export function saveState(state, storage = globalThis.localStorage) {
  storage.setItem(STORAGE_KEY, JSON.stringify(serializeState(state)));
}

export function preserveInvalidData(raw, storage = globalThis.localStorage) {
  const backupKey = `${STORAGE_KEY}:recovery`;
  if (storage.getItem(backupKey) === null) storage.setItem(backupKey, raw);
}
