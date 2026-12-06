import test from "node:test";
import assert from "node:assert/strict";
import { loadState, preserveInvalidData, saveState } from "../js/storage.js";
import { createInitialState, LEGACY_STORAGE_KEY, PREVIOUS_STORAGE_KEY, serializeState, STORAGE_KEY } from "../js/state.js";
import { addMember } from "../js/members.js";
import { addExpense } from "../js/expenses.js";
import { addRecurringRule, generateDueExpenses } from "../js/recurrence.js";
import { createGroup, switchGroup } from "../js/groups.js";

function makeStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); },
  };
}

test("saved participants and expenses restore after reload", () => {
  const storage = makeStorage();
  let saved = createInitialState();
  saved = addMember(saved, "Kabir");
  saved = addMember(saved, "Mira");
  const [payer, participant] = saved.group.members;
  saved = addExpense(saved, {
    description: "Groceries",
    amount: 3.21,
    paidBy: payer.id,
    splitBetween: [payer.id, participant.id],
  });
  saveState(saved, storage);
  const restored = loadState(storage);
  assert.equal(restored.warning, "");
  assert.deepEqual(restored.state.group, saved.group);
  assert.deepEqual(restored.state.expenses, saved.expenses);
});

test("malformed saved data is reported and kept for recovery before replacement", () => {
  const storage = makeStorage({ [STORAGE_KEY]: "{broken json" });
  const loaded = loadState(storage);
  assert.match(loaded.warning, /could not be read/);
  assert.equal(loaded.invalidRaw, "{broken json");
  preserveInvalidData(loaded.invalidRaw, storage);
  assert.equal(storage.getItem(`${STORAGE_KEY}:recovery`), "{broken json");
});

test("legacy paise amounts migrate to decimal rupees and save as version 4", () => {
  const legacyState = {
    version: 1,
    group: {
      id: "group",
      name: "Trip",
      members: [{ id: "a", name: "Aarav" }, { id: "b", name: "Riya" }],
    },
    expenses: [{
      id: "dinner",
      description: "Dinner",
      amountMinor: 12345,
      paidBy: "a",
      splitBetween: ["a", "b"],
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    }],
  };
  const storage = makeStorage({ [LEGACY_STORAGE_KEY]: JSON.stringify(legacyState) });
  const loaded = loadState(storage);
  assert.equal(loaded.warning, "");
  assert.equal(loaded.state.version, 4);
  assert.equal(loaded.state.expenses[0].amount, 123.45);
  assert.equal(loaded.state.expenses[0].amountMinor, undefined);
  assert.equal(loaded.state.expenses[0].category, "Other");
  assert.equal(loaded.state.expenses[0].split.method, "equal");
  const saved = JSON.parse(storage.getItem(STORAGE_KEY));
  assert.equal(saved.version, 4);
  assert.equal(saved.groups[0].expenses[0].amount, 123.45);
});

test("version 2 data upgrades without losing expense records", () => {
  const state = createInitialState();
  const priorVersion = {
    ...state,
    version: 2,
    expenses: [{
      id: "rent",
      description: "Rent",
      amount: 12500,
      paidBy: "a",
      splitBetween: ["a"],
      createdAt: "2026-03-10T09:00:00.000Z",
      updatedAt: "2026-03-10T09:00:00.000Z",
    }],
    group: { ...state.group, members: [{ id: "a", name: "Aarav" }] },
  };
  const storage = makeStorage({ "hisaab:data:v2": JSON.stringify(priorVersion) });
  const loaded = loadState(storage);
  assert.equal(loaded.state.version, 4);
  assert.equal(loaded.state.expenses[0].amount, 12500);
  assert.equal(loaded.state.expenses[0].expenseDate, "2026-03-10");
  assert.equal(JSON.parse(storage.getItem(STORAGE_KEY)).groups[0].expenses[0].split.method, "equal");
});

test("version 3 data migrates into a single active group without losing records", () => {
  const version3 = {
    version: 3,
    group: { id: "trip", name: "Trip", members: [{ id: "a", name: "Aarav" }] },
    expenses: [{
      id: "taxi",
      description: "Taxi",
      amount: 25.5,
      paidBy: "a",
      splitBetween: ["a"],
      split: { method: "equal", allocations: [] },
      category: "Transport",
      expenseDate: "2026-03-10",
      createdAt: "2026-03-10T09:00:00.000Z",
      updatedAt: "2026-03-10T09:00:00.000Z",
    }],
    recurringRules: [],
  };
  const storage = makeStorage({ [PREVIOUS_STORAGE_KEY]: JSON.stringify(version3) });
  const loaded = loadState(storage);
  assert.equal(loaded.state.version, 4);
  assert.equal(loaded.state.group.name, "Trip");
  assert.equal(loaded.state.expenses[0].amount, 25.5);
  assert.equal(loaded.state.groups.length, 1);
  assert.equal(JSON.parse(storage.getItem(STORAGE_KEY)).groups.length, 1);
});

test("groups keep participants and expenses isolated across switching and reload", () => {
  const storage = makeStorage();
  let state = createInitialState();
  state = { ...state, group: { ...state.group, name: "Trip" } };
  state = addMember(state, "Aarav");
  const member = state.group.members[0];
  state = addExpense(state, {
    description: "Taxi",
    amount: 25.5,
    paidBy: member.id,
    splitBetween: [member.id],
  });
  state = createGroup(state, "Home");
  state = addMember(state, "Riya");
  const homeMember = state.group.members[0];
  state = addExpense(state, {
    description: "Groceries",
    amount: 10,
    paidBy: homeMember.id,
    splitBetween: [homeMember.id],
  });
  saveState(state, storage);
  const restored = loadState(storage).state;
  assert.equal(restored.group.name, "Home");
  assert.deepEqual(restored.expenses.map(({ description }) => description), ["Groceries"]);
  const trip = switchGroup(restored, restored.groups.find((group) => group.name === "Trip").id);
  assert.deepEqual(trip.group.members.map(({ name }) => name), ["Aarav"]);
  assert.deepEqual(trip.expenses.map(({ description }) => description), ["Taxi"]);
  const home = switchGroup(trip, restored.groups.find((group) => group.name === "Home").id);
  assert.deepEqual(home.expenses.map(({ description }) => description), ["Groceries"]);
  assert.throws(() => createGroup(home, "Trip"), /already exists/);
});

test("recurring rules and generated occurrence keys survive storage restore", () => {
  const storage = makeStorage();
  let state = createInitialState();
  state = addMember(state, "Kabir");
  state = addMember(state, "Mira");
  const [payer, participant] = state.group.members;
  state = addRecurringRule(state, {
    description: "WiFi",
    amount: 800,
    paidBy: payer.id,
    splitBetween: [payer.id, participant.id],
    category: "Utilities",
    startDate: "2026-02-01",
    unit: "month",
    interval: 1,
  }, "2026-02-01T00:00:00.000Z");
  state = generateDueExpenses(state, "2026-02-01", "2026-02-01T12:00:00.000Z");
  const legacyRules = {
    ...state,
    recurringRules: state.recurringRules.map((rule) => ({ ...rule, expenseDate: rule.startDate })),
  };
  storage.setItem(STORAGE_KEY, JSON.stringify(serializeState(legacyRules)));
  const restored = loadState(storage);
  assert.deepEqual(restored.state.expenses, state.expenses);
  assert.deepEqual(restored.state.recurringRules, state.recurringRules);
  assert.equal(restored.state.expenses[0].recurrence.occurrenceDate, "2026-02-01");
  assert.equal(restored.state.recurringRules[0].nextDueDate, "2026-03-01");
  assert.equal(restored.state.recurringRules[0].expenseDate, undefined);
});
