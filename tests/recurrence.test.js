import test from "node:test";
import assert from "node:assert/strict";
import { addMember, deleteMember } from "../js/members.js";
import { createInitialState } from "../js/state.js";
import {
  addRecurringRule,
  deleteRecurringRule,
  generateDueExpenses,
  occurrenceDate,
  setRecurringRulePaused,
  updateRecurringRule,
} from "../js/recurrence.js";
import { calculateBalances } from "../js/calculations.js";

function makeRule(state, overrides = {}) {
  const [payer, participant] = state.group.members;
  return {
    description: "Internet",
    amount: 1500,
    paidBy: payer.id,
    splitBetween: [payer.id, participant.id],
    split: { method: "equal", allocations: [] },
    category: "Utilities",
    startDate: "2026-01-05",
    unit: "week",
    interval: 1,
    ...overrides,
  };
}

test("monthly occurrence dates retain the starting day when a month is shorter", () => {
  const rule = { startDate: "2026-01-31", unit: "month", interval: 1 };
  assert.equal(occurrenceDate(rule, 0), "2026-01-31");
  assert.equal(occurrenceDate(rule, 1), "2026-02-28");
  assert.equal(occurrenceDate(rule, 2), "2026-03-31");
});

test("recurring generation catches up due dates once and advances its cursor", () => {
  let state = createInitialState();
  state = addMember(state, "Aarav");
  state = addMember(state, "Riya");
  state = addRecurringRule(state, makeRule(state), "2026-01-05T00:00:00.000Z");
  const ruleId = state.recurringRules[0].id;

  const generated = generateDueExpenses(state, "2026-01-19", "2026-01-19T12:00:00.000Z");
  assert.deepEqual(generated.expenses.map((expense) => expense.expenseDate), [
    "2026-01-05", "2026-01-12", "2026-01-19",
  ]);
  assert.ok(generated.expenses.every((expense) => expense.recurrence.ruleId === ruleId));
  assert.equal(generated.recurringRules[0].nextDueDate, "2026-01-26");
  assert.deepEqual([...calculateBalances(generated).values()].reduce((sum, amount) => sum + amount, 0), 0);
  assert.equal(generateDueExpenses(generated, "2026-01-19"), generated);
});

test("rules can be edited, paused, resumed, and deleted without removing history", () => {
  let state = createInitialState();
  state = addMember(state, "Aarav");
  state = addMember(state, "Riya");
  state = addRecurringRule(state, makeRule(state), "2026-01-05T00:00:00.000Z");
  const ruleId = state.recurringRules[0].id;
  state = generateDueExpenses(state, "2026-01-05", "2026-01-05T12:00:00.000Z");
  const historyCount = state.expenses.length;
  state = updateRecurringRule(state, ruleId, makeRule(state, { amount: 1600 }), "2026-01-06T00:00:00.000Z");
  assert.equal(state.recurringRules[0].amount, 1600);
  state = setRecurringRulePaused(state, ruleId, true, "2026-01-12");
  const paused = generateDueExpenses(state, "2026-01-19");
  assert.equal(paused.expenses.length, historyCount);
  state = setRecurringRulePaused(paused, ruleId, false, "2026-01-19");
  assert.equal(state.recurringRules[0].nextDueDate, "2026-01-26");
  const withoutRule = deleteRecurringRule(state, ruleId);
  assert.equal(withoutRule.recurringRules.length, 0);
  assert.equal(withoutRule.expenses.length, historyCount);
});

test("participants referenced by recurring rules cannot be removed", () => {
  let state = createInitialState();
  state = addMember(state, "Aarav");
  state = addMember(state, "Riya");
  state = addRecurringRule(state, makeRule(state));
  assert.throws(() => deleteMember(state, state.group.members[1].id), /used by one or more expenses/);
});
