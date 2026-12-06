import test from "node:test";
import assert from "node:assert/strict";
import { calculateBalances, calculateExpenseShares, splitEqually } from "../js/calculations.js";
import { addExpense, deleteExpense, updateExpense } from "../js/expenses.js";
import { addMember, deleteMember, updateMember } from "../js/members.js";
import { createInitialState } from "../js/state.js";
import { parseAmountToMinor, validateExpenseInput } from "../js/validation.js";

test("equal split assigns remainder paise deterministically and preserves the total", () => {
  const shares = splitEqually(100, ["a", "b", "c"]);
  assert.deepEqual(shares, [
    { memberId: "a", amountMinor: 34 },
    { memberId: "b", amountMinor: 33 },
    { memberId: "c", amountMinor: 33 },
  ]);
  assert.equal(shares.reduce((sum, share) => sum + share.amountMinor, 0), 100);
});

test("amount input converts decimals to paise without accepting fractional paise", () => {
  assert.equal(parseAmountToMinor("0.01"), 1);
  assert.equal(parseAmountToMinor("12.3"), 1230);
  assert.throws(() => parseAmountToMinor("1.001"), /up to two decimal places/);
  assert.throws(() => parseAmountToMinor("0"), /greater than/);
});

test("expense validation requires a description, current payer, and split participant", () => {
  const members = [{ id: "a", name: "Aarav" }, { id: "b", name: "Riya" }];
  const valid = { description: "Taxi", amount: 12.5, paidBy: "a", splitBetween: ["b"] };
  assert.deepEqual(validateExpenseInput(valid, members), {
    ...valid,
    split: { method: "equal", allocations: [] },
    category: "Other",
    expenseDate: new Date().toISOString().slice(0, 10),
  });
  assert.throws(() => validateExpenseInput({ ...valid, description: " " }, members), /Description is required/);
  assert.throws(() => validateExpenseInput({ ...valid, paidBy: "other" }, members), /Choose a payer/);
  assert.throws(() => validateExpenseInput({ ...valid, splitBetween: [] }, members), /at least one person/);
});

test("exact, percentage, and weighted splits allocate all paise deterministically", () => {
  const members = [{ id: "a", name: "Aarav" }, { id: "b", name: "Riya" }];
  const base = { description: "Lunch", amount: 1.01, paidBy: "a", splitBetween: ["a", "b"], expenseDate: "2026-01-03" };

  const exact = validateExpenseInput({
    ...base,
    split: { method: "exact", allocations: [{ memberId: "a", value: "0.33" }, { memberId: "b", value: "0.68" }] },
  }, members);
  assert.deepEqual(calculateExpenseShares(exact), [
    { memberId: "a", amountMinor: 33 },
    { memberId: "b", amountMinor: 68 },
  ]);
  assert.throws(() => validateExpenseInput({
    ...base,
    split: { method: "exact", allocations: [{ memberId: "a", value: "0.33" }, { memberId: "b", value: "0.67" }] },
  }, members), /add up to the expense total/);

  const percentage = validateExpenseInput({
    ...base,
    split: { method: "percentage", allocations: [{ memberId: "a", value: "50" }, { memberId: "b", value: "50" }] },
  }, members);
  assert.deepEqual(calculateExpenseShares(percentage), [
    { memberId: "a", amountMinor: 51 },
    { memberId: "b", amountMinor: 50 },
  ]);
  assert.throws(() => validateExpenseInput({
    ...base,
    split: { method: "percentage", allocations: [{ memberId: "a", value: "40" }, { memberId: "b", value: "50" }] },
  }, members), /add up to 100%/);

  const weighted = validateExpenseInput({
    ...base,
    split: { method: "shares", allocations: [{ memberId: "a", value: "1" }, { memberId: "b", value: "2" }] },
  }, members);
  assert.deepEqual(calculateExpenseShares(weighted), [
    { memberId: "a", amountMinor: 34 },
    { memberId: "b", amountMinor: 67 },
  ]);
});

test("balances credit the payer and charge every selected participant", () => {
  const state = {
    group: { members: [{ id: "a" }, { id: "b" }, { id: "c" }] },
    expenses: [{
      id: "dinner",
      amount: 1,
      paidBy: "a",
      splitBetween: ["a", "b", "c"],
    }],
  };
  assert.deepEqual([...calculateBalances(state)], [["a", 66], ["b", -33], ["c", -33]]);
});

test("payer outside the split is credited for the full amount", () => {
  const state = {
    group: { members: [{ id: "payer" }, { id: "guest" }] },
    expenses: [{ amount: 1.01, paidBy: "payer", splitBetween: ["guest"] }],
  };
  assert.deepEqual([...calculateBalances(state)], [["payer", 101], ["guest", -101]]);
});

test("expense edits preserve identity and creation time, then delete recalculates", () => {
  let state = createInitialState();
  state = addMember(state, "Aarav");
  state = addMember(state, "Riya");
  const [payer, debtor] = state.group.members;
  state = addExpense(state, {
    description: "Lunch",
    amount: 900,
    paidBy: payer.id,
    splitBetween: [payer.id, debtor.id],
  }, "2026-01-01T00:00:00.000Z");
  const original = state.expenses[0];
  const changed = updateExpense(state, original.id, {
    description: "Dinner",
    amount: 100,
    paidBy: debtor.id,
    splitBetween: [payer.id, debtor.id],
  }, "2026-01-02T00:00:00.000Z");
  assert.equal(changed.expenses[0].id, original.id);
  assert.equal(changed.expenses[0].createdAt, original.createdAt);
  assert.equal(changed.expenses[0].updatedAt, "2026-01-02T00:00:00.000Z");
  assert.deepEqual([...calculateBalances(changed)], [[payer.id, -5000], [debtor.id, 5000]]);

  const cleared = deleteExpense(changed, original.id);
  assert.deepEqual([...calculateBalances(cleared)], [[payer.id, 0], [debtor.id, 0]]);
  assert.equal(cleared.expenses.length, 0);
});

test("editing a custom split preserves the saved method and allocation values", () => {
  let state = createInitialState();
  state = addMember(state, "Aarav");
  state = addMember(state, "Riya");
  const [payer, participant] = state.group.members;
  state = addExpense(state, {
    description: "Dinner",
    amount: 10,
    paidBy: payer.id,
    splitBetween: [payer.id, participant.id],
    split: {
      method: "percentage",
      allocations: [{ memberId: payer.id, value: 25 }, { memberId: participant.id, value: 75 }],
    },
  });
  const expense = state.expenses[0];
  const edited = updateExpense(state, expense.id, {
    description: "Dinner updated",
    amount: 10,
    paidBy: payer.id,
    splitBetween: expense.splitBetween,
    split: expense.split,
    category: expense.category,
    expenseDate: expense.expenseDate,
  });
  assert.deepEqual(edited.expenses[0].split, expense.split);
  assert.deepEqual([...calculateBalances(edited)], [[payer.id, 750], [participant.id, -750]]);
});

test("participant edits preserve the participant ID used by expense records", () => {
  let state = createInitialState();
  state = addMember(state, "Aanya");
  const id = state.group.members[0].id;
  const edited = updateMember(state, id, "Aanya Shah");
  assert.deepEqual(edited.group.members, [{ id, name: "Aanya Shah" }]);
});

test("participant removal is blocked while referenced, and works after expense deletion", () => {
  let state = createInitialState();
  state = addMember(state, "Aanya");
  state = addMember(state, "Dev");
  const [aanya, dev] = state.group.members;
  state = addExpense(state, {
    description: "Cab",
    amount: 7.5,
    paidBy: aanya.id,
    splitBetween: [aanya.id, dev.id],
  });
  assert.throws(() => deleteMember(state, dev.id), /used by one or more expenses/);
  state = deleteExpense(state, state.expenses[0].id);
  assert.equal(deleteMember(state, dev.id).group.members.length, 1);
});
