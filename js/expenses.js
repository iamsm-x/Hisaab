import { makeId } from "./state.js";
import { validateExpenseInput } from "./validation.js";
import { expenseAmountToMinor } from "./calculations.js";

function assertSafeTotal(expenses) {
  const total = expenses.reduce((sum, expense) => sum + expenseAmountToMinor(expense), 0);
  if (!Number.isSafeInteger(total)) throw new Error("The group total is too large to calculate safely.");
}

export function addExpense(state, input, now = new Date().toISOString()) {
  const valid = validateExpenseInput(input, state.group.members);
  const expense = { id: makeId(), ...valid, createdAt: now, updatedAt: now };
  const expenses = [...state.expenses, expense];
  assertSafeTotal(expenses);
  return { ...state, expenses };
}

export function updateExpense(state, expenseId, input, now = new Date().toISOString()) {
  const current = state.expenses.find((expense) => expense.id === expenseId);
  if (!current) throw new Error("That expense is no longer in the list.");
  const valid = validateExpenseInput(input, state.group.members);
  const expenses = state.expenses.map((expense) => expense.id === expenseId
    ? { ...expense, ...valid, updatedAt: now }
    : expense);
  assertSafeTotal(expenses);
  return { ...state, expenses };
}

export function deleteExpense(state, expenseId) {
  if (!state.expenses.some((expense) => expense.id === expenseId)) {
    throw new Error("That expense is no longer in the list.");
  }
  return { ...state, expenses: state.expenses.filter((expense) => expense.id !== expenseId) };
}
