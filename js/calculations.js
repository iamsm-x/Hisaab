import { parseAmountToMinor } from "./validation.js";

export function expenseAmountToMinor(expense) {
  return parseAmountToMinor(String(expense.amount));
}

export function splitEqually(amountMinor, memberIds) {
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
    throw new Error("Amount must be a positive integer number of paise.");
  }
  if (!Array.isArray(memberIds) || memberIds.length === 0 || new Set(memberIds).size !== memberIds.length) {
    throw new Error("An expense needs one or more unique participants.");
  }

  const base = Math.floor(amountMinor / memberIds.length);
  const remainder = amountMinor % memberIds.length;
  return memberIds.map((memberId, index) => ({
    memberId,
    amountMinor: base + (index < remainder ? 1 : 0),
  }));
}

function decimalHundredths(value) {
  const match = String(value).match(/^(\d+)(?:\.(\d{1,2}))?$/);
  if (!match) throw new Error("Split values must have up to two decimal places.");
  return BigInt(match[1]) * 100n + BigInt((match[2] ?? "").padEnd(2, "0") || "0");
}

function distributeByWeight(amountMinor, allocations, denominatorFor) {
  const denominator = denominatorFor(allocations);
  if (denominator <= 0n) throw new Error("Split weights must add up to more than zero.");
  const results = allocations.map((allocation, index) => {
    const numerator = BigInt(amountMinor) * decimalHundredths(allocation.value);
    return {
      memberId: allocation.memberId,
      amountMinor: Number(numerator / denominator),
      remainder: numerator % denominator,
      index,
    };
  });
  let remainder = amountMinor - results.reduce((sum, item) => sum + item.amountMinor, 0);
  const byLargestRemainder = [...results].sort((a, b) => (
    a.remainder === b.remainder ? a.index - b.index : a.remainder > b.remainder ? -1 : 1
  ));
  for (let index = 0; index < remainder; index += 1) byLargestRemainder[index].amountMinor += 1;
  return results.map(({ memberId, amountMinor: share }) => ({ memberId, amountMinor: share }));
}

export function calculateExpenseShares(expense) {
  const amountMinor = expenseAmountToMinor(expense);
  const split = expense.split ?? { method: "equal", allocations: [] };
  if (split.method === "equal") return splitEqually(amountMinor, expense.splitBetween);
  if (!Array.isArray(split.allocations) || split.allocations.length !== expense.splitBetween.length) {
    throw new Error("Expense split allocations do not match its participants.");
  }
  if (split.method === "exact") {
    return split.allocations.map(({ memberId, value }) => ({
      memberId,
      amountMinor: Number(decimalHundredths(value)),
    }));
  }
  if (split.method === "percentage") {
    return distributeByWeight(amountMinor, split.allocations, (allocations) => (
      allocations.reduce((sum, item) => sum + decimalHundredths(item.value), 0n)
    ));
  }
  if (split.method === "shares") {
    return distributeByWeight(amountMinor, split.allocations, (allocations) => (
      allocations.reduce((sum, item) => sum + decimalHundredths(item.value), 0n)
    ));
  }
  throw new Error("Expense has an unsupported split method.");
}

export function calculateBalances(state) {
  const balances = new Map(state.group.members.map((member) => [member.id, 0]));
  for (const expense of state.expenses) {
    const amountMinor = expenseAmountToMinor(expense);
    balances.set(expense.paidBy, balances.get(expense.paidBy) + amountMinor);
    for (const share of calculateExpenseShares(expense)) {
      balances.set(share.memberId, balances.get(share.memberId) - share.amountMinor);
    }
  }
  const total = [...balances.values()].reduce((sum, amount) => sum + amount, 0);
  if (total !== 0) throw new Error("Group balances do not sum to zero. Check the saved expenses.");
  return balances;
}

export function totalSpending(state) {
  return state.expenses.reduce((sum, expense) => sum + expenseAmountToMinor(expense), 0);
}
