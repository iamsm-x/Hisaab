import test from "node:test";
import assert from "node:assert/strict";
import { createExpenseCsv, createExpensePdf, reportFilename } from "../js/exports.js";
import { calculateBalances } from "../js/calculations.js";

const state = {
  group: {
    name: "Trip, spring",
    members: [{ id: "a", name: 'Aarav "A"' }, { id: "b", name: "Riya" }],
  },
  expenses: [{
    id: "meal",
    description: "Lunch, shared",
    amount: 10.01,
    paidBy: "a",
    splitBetween: ["a", "b"],
    split: { method: "percentage", allocations: [{ memberId: "a", value: 30 }, { memberId: "b", value: 70 }] },
    category: "Food",
    expenseDate: "2026-03-10",
    createdAt: "2026-03-10T00:00:00.000Z",
    updatedAt: "2026-03-10T00:00:00.000Z",
  }],
};

test("CSV export includes the expense fields and correctly quotes names and descriptions", () => {
  const csv = createExpenseCsv(state);
  assert.match(csv, /"Expense description","Category","Date","Total amount","Paid by"/);
  assert.match(csv, /"Lunch, shared","Food","2026-03-10","₹10\.01","Aarav ""A"""/);
  assert.match(csv, /"Aarav ""A"": ₹3\.00; Riya: ₹7\.01"/);
});

test("PDF export creates a multi-section downloadable PDF with summary and expense history", () => {
  const bytes = createExpensePdf(state, calculateBalances(state), new Date("2026-03-11T00:00:00.000Z"));
  const text = new TextDecoder().decode(bytes);
  assert.ok(text.startsWith("%PDF-1.4"));
  assert.match(text, /HISAAB GROUP EXPENSE REPORT/);
  assert.match(text, /PARTICIPANT BALANCES/);
  assert.match(text, /CATEGORY SUMMARY/);
  assert.match(text, /EXPENSE HISTORY/);
  assert.match(text, /Lunch, shared/);
  const startXref = Number(text.match(/startxref\n(\d+)\n%%EOF$/)[1]);
  assert.ok(text.slice(startXref).startsWith("xref\n"));
  const xrefRows = text.slice(startXref).split("\n").slice(3);
  const firstObjectOffset = Number(xrefRows[0].slice(0, 10));
  assert.ok(text.slice(firstObjectOffset).startsWith("1 0 obj\n"));
});

test("PDF reports split long histories across pages", () => {
  const manyExpenses = {
    ...state,
    expenses: Array.from({ length: 60 }, (_, index) => ({
      ...state.expenses[0],
      id: `expense-${index}`,
      description: `Expense ${index}`,
      expenseDate: `2026-03-${String((index % 28) + 1).padStart(2, "0")}`,
    })),
  };
  const text = new TextDecoder().decode(createExpensePdf(manyExpenses, calculateBalances(manyExpenses)));
  const pageCount = Number(text.match(/\/Count (\d+)/)[1]);
  assert.ok(pageCount > 1);
  assert.equal((text.match(/\/Type \/Page /g) ?? []).length, pageCount);
});

test("report filenames are stable and empty groups still export", () => {
  assert.equal(reportFilename("Weekend Trip", "csv", new Date("2026-03-11T00:00:00.000Z")), "weekend-trip-expenses-2026-03-11.csv");
  const empty = { group: { name: "My group", members: [] }, expenses: [] };
  assert.match(createExpenseCsv(empty), /"Expense description"/);
  assert.match(new TextDecoder().decode(createExpensePdf(empty, new Map())), /No expenses recorded/);
});
