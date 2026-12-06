import test from "node:test";
import assert from "node:assert/strict";
import { calculateAnalytics } from "../js/analytics.js";

const state = {
  group: { members: [{ id: "a", name: "Aarav" }, { id: "b", name: "Riya" }] },
  expenses: [
    {
      id: "meal", description: "Lunch", amount: 10, paidBy: "a", splitBetween: ["a", "b"],
      split: { method: "equal", allocations: [] }, category: "Food", expenseDate: "2026-01-05",
    },
    {
      id: "cab", description: "Taxi", amount: 5.01, paidBy: "b", splitBetween: ["a", "b"],
      split: { method: "percentage", allocations: [{ memberId: "a", value: 25 }, { memberId: "b", value: 75 }] },
      category: "Transport", expenseDate: "2026-01-06",
    },
    {
      id: "rent", description: "Rent", amount: 20, paidBy: "a", splitBetween: ["a", "b"],
      split: { method: "equal", allocations: [] }, category: "Home", expenseDate: "2026-02-01",
    },
  ],
};

test("analytics summarize totals, average, highest expense, categories, and participant shares", () => {
  const result = calculateAnalytics(state);
  assert.equal(result.totalMinor, 3501);
  assert.equal(result.expenseCount, 3);
  assert.equal(result.averageMinor, 1167);
  assert.equal(result.highestExpense.id, "rent");
  assert.deepEqual(result.categoryBreakdown.map(({ name, amountMinor }) => [name, amountMinor]), [
    ["Home", 2000],
    ["Food", 1000],
    ["Transport", 501],
  ]);
  assert.deepEqual(result.participantSpending.map(({ memberId, amountMinor }) => [memberId, amountMinor]), [
    ["b", 1876],
    ["a", 1625],
  ]);
});

test("analytics filter expenses by date and category and group trend buckets", () => {
  const result = calculateAnalytics(state, {
    fromDate: "2026-01-06",
    toDate: "2026-01-31",
    category: "Transport",
    trendPeriod: "week",
  });
  assert.equal(result.totalMinor, 501);
  assert.equal(result.expenseCount, 1);
  assert.deepEqual(result.trends, [{ date: "2026-01-05", amountMinor: 501 }]);
});

test("analytics handles empty results and rejects a reversed date range", () => {
  const result = calculateAnalytics(state, { category: "Other" });
  assert.equal(result.totalMinor, 0);
  assert.equal(result.expenseCount, 0);
  assert.deepEqual(result.trends, []);
  assert.throws(() => calculateAnalytics(state, {
    fromDate: "2026-02-01",
    toDate: "2026-01-01",
  }), /on or before/);
});
