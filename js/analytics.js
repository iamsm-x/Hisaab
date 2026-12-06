import { calculateExpenseShares, expenseAmountToMinor } from "./calculations.js";

function dateToUtc(date) {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

function getBucket(date, period) {
  if (period === "month") return date.slice(0, 7);
  const parsed = dateToUtc(date);
  if (period === "week") {
    const weekday = (parsed.getUTCDay() + 6) % 7;
    parsed.setUTCDate(parsed.getUTCDate() - weekday);
    return parsed.toISOString().slice(0, 10);
  }
  return date;
}

function safePercent(numerator, denominator) {
  if (denominator === 0) return 0;
  return Number((BigInt(numerator) * 10000n / BigInt(denominator))) / 100;
}

export function calculateAnalytics(state, filters = {}) {
  const { fromDate = "", toDate = "", category = "all", trendPeriod = "day" } = filters;
  if (!["day", "week", "month"].includes(trendPeriod)) throw new Error("Choose a supported trend period.");
  if (fromDate && toDate && fromDate > toDate) throw new Error("Start date must be on or before end date.");

  const expenses = state.expenses.filter((expense) => (
    (!fromDate || expense.expenseDate >= fromDate)
    && (!toDate || expense.expenseDate <= toDate)
    && (category === "all" || expense.category === category)
  ));
  const totalMinor = expenses.reduce((sum, expense) => sum + expenseAmountToMinor(expense), 0);
  if (!Number.isSafeInteger(totalMinor)) throw new Error("Filtered spending exceeds safe calculation limits.");

  const categoryTotals = new Map();
  const participantTotals = new Map(state.group.members.map((member) => [member.id, 0]));
  const trendTotals = new Map();
  for (const expense of expenses) {
    const amountMinor = expenseAmountToMinor(expense);
    categoryTotals.set(expense.category, (categoryTotals.get(expense.category) ?? 0) + amountMinor);
    const bucket = getBucket(expense.expenseDate, trendPeriod);
    trendTotals.set(bucket, (trendTotals.get(bucket) ?? 0) + amountMinor);
    for (const share of calculateExpenseShares(expense)) {
      participantTotals.set(share.memberId, (participantTotals.get(share.memberId) ?? 0) + share.amountMinor);
    }
  }

  const categoryBreakdown = [...categoryTotals].map(([name, amountMinor]) => ({
    name,
    amountMinor,
    percentage: safePercent(amountMinor, totalMinor),
  })).sort((a, b) => b.amountMinor - a.amountMinor);
  const participantSpending = state.group.members.map((member) => ({
    memberId: member.id,
    name: member.name,
    amountMinor: participantTotals.get(member.id) ?? 0,
  })).sort((a, b) => b.amountMinor - a.amountMinor);
  const trends = [...trendTotals].sort(([a], [b]) => a.localeCompare(b))
    .map(([date, amountMinor]) => ({ date, amountMinor }));
  const highestExpense = expenses.reduce((highest, expense) => (
    !highest || expenseAmountToMinor(expense) > expenseAmountToMinor(highest) ? expense : highest
  ), null);

  return {
    totalMinor,
    expenseCount: expenses.length,
    averageMinor: expenses.length
      ? Number((BigInt(totalMinor) + BigInt(Math.floor(expenses.length / 2))) / BigInt(expenses.length))
      : 0,
    highestExpense,
    categoryBreakdown,
    participantSpending,
    trends,
    expenses,
  };
}
