import { makeId } from "./state.js";
import { validateExpenseInput } from "./validation.js";
import { expenseAmountToMinor } from "./calculations.js";

export function localDateString(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function parseDate(date) {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

function formatUtcDate(date) {
  return date.toISOString().slice(0, 10);
}

export function occurrenceDate(rule, index) {
  const start = parseDate(rule.startDate);
  if (rule.unit === "day") {
    start.setUTCDate(start.getUTCDate() + index * rule.interval);
  } else if (rule.unit === "week") {
    start.setUTCDate(start.getUTCDate() + index * rule.interval * 7);
  } else {
    const anchorDay = start.getUTCDate();
    const monthIndex = start.getUTCMonth() + index * rule.interval;
    const target = new Date(Date.UTC(start.getUTCFullYear(), monthIndex, 1));
    const finalDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
    target.setUTCDate(Math.min(anchorDay, finalDay));
    return formatUtcDate(target);
  }
  return formatUtcDate(start);
}

function validateRuleInput(input, members) {
  const expense = validateExpenseInput({
    description: input.description,
    amount: input.amount,
    paidBy: input.paidBy,
    splitBetween: input.splitBetween,
    split: input.split,
    category: input.category,
    expenseDate: input.startDate,
  }, members);
  const unit = String(input.unit ?? "");
  const interval = Number(input.interval ?? 1);
  if (!["day", "week", "month"].includes(unit)) throw new Error("Choose daily, weekly, or monthly recurrence.");
  if (!Number.isSafeInteger(interval) || interval < 1 || interval > 365) {
    throw new Error("Recurrence interval must be between 1 and 365.");
  }
  return {
    description: expense.description,
    amount: expense.amount,
    paidBy: expense.paidBy,
    splitBetween: expense.splitBetween,
    split: expense.split,
    category: expense.category,
    startDate: input.startDate,
    unit,
    interval,
  };
}

function makeRule(state, input, now) {
  const valid = validateRuleInput(input, state.group.members);
  const rule = {
    id: makeId(),
    ...valid,
    nextOccurrenceIndex: 0,
    nextDueDate: valid.startDate,
    paused: false,
    createdAt: now,
    updatedAt: now,
  };
  return rule;
}

export function addRecurringRule(state, input, now = new Date().toISOString()) {
  return { ...state, recurringRules: [...state.recurringRules, makeRule(state, input, now)] };
}

export function updateRecurringRule(state, ruleId, input, now = new Date().toISOString()) {
  const current = state.recurringRules.find((rule) => rule.id === ruleId);
  if (!current) throw new Error("That recurring expense rule is no longer available.");
  const valid = validateRuleInput(input, state.group.members);
  const scheduleChanged = current.startDate !== valid.startDate
    || current.unit !== valid.unit || current.interval !== valid.interval;
  const nextOccurrenceIndex = scheduleChanged ? 0 : current.nextOccurrenceIndex;
  return {
    ...state,
    recurringRules: state.recurringRules.map((rule) => rule.id === ruleId
      ? {
        ...rule,
        ...valid,
        nextOccurrenceIndex,
        nextDueDate: scheduleChanged ? valid.startDate : rule.nextDueDate,
        updatedAt: now,
      }
      : rule),
  };
}

export function deleteRecurringRule(state, ruleId) {
  if (!state.recurringRules.some((rule) => rule.id === ruleId)) {
    throw new Error("That recurring expense rule is no longer available.");
  }
  return { ...state, recurringRules: state.recurringRules.filter((rule) => rule.id !== ruleId) };
}

export function setRecurringRulePaused(state, ruleId, paused, today = localDateString(), now = new Date().toISOString()) {
  const current = state.recurringRules.find((rule) => rule.id === ruleId);
  if (!current) throw new Error("That recurring expense rule is no longer available.");
  let nextOccurrenceIndex = current.nextOccurrenceIndex;
  if (!paused) {
    while (occurrenceDate(current, nextOccurrenceIndex) <= today) nextOccurrenceIndex += 1;
  }
  return {
    ...state,
    recurringRules: state.recurringRules.map((rule) => rule.id === ruleId
      ? {
        ...rule,
        paused,
        nextOccurrenceIndex,
        nextDueDate: occurrenceDate(rule, nextOccurrenceIndex),
        updatedAt: now,
      }
      : rule),
  };
}

export function generateDueExpenses(state, today = localDateString(), now = new Date().toISOString()) {
  const generatedKeys = new Set(state.expenses
    .filter((expense) => expense.recurrence)
    .map((expense) => `${expense.recurrence.ruleId}:${expense.recurrence.occurrenceDate}`));
  const created = [];
  let rulesAdvanced = false;
  const recurringRules = state.recurringRules.map((rule) => {
    if (rule.paused) return rule;
    let index = rule.nextOccurrenceIndex;
    let nextDate = occurrenceDate(rule, index);
    let generatedCount = 0;
    while (nextDate <= today) {
      if (generatedCount >= 5000) {
        throw new Error(`Recurring rule "${rule.description}" has more than 5,000 overdue occurrences. Adjust or delete the rule to continue.`);
      }
      const key = `${rule.id}:${nextDate}`;
      if (!generatedKeys.has(key)) {
        created.push({
          id: makeId(),
          description: rule.description,
          amount: rule.amount,
          paidBy: rule.paidBy,
          splitBetween: [...rule.splitBetween],
          split: {
            ...rule.split,
            allocations: rule.split.allocations.map((allocation) => ({ ...allocation })),
          },
          category: rule.category,
          expenseDate: nextDate,
          recurrence: { ruleId: rule.id, occurrenceDate: nextDate },
          createdAt: now,
          updatedAt: now,
        });
        generatedKeys.add(key);
      }
      generatedCount += 1;
      index += 1;
      nextDate = occurrenceDate(rule, index);
    }
    if (generatedCount > 0) rulesAdvanced = true;
    return {
      ...rule,
      nextOccurrenceIndex: index,
      nextDueDate: nextDate,
      updatedAt: generatedCount ? now : rule.updatedAt,
    };
  });
  if (created.length === 0 && !rulesAdvanced) return state;
  const expenses = [...state.expenses, ...created];
  const totalMinor = expenses.reduce((sum, expense) => sum + expenseAmountToMinor(expense), 0);
  if (!Number.isSafeInteger(totalMinor)) throw new Error("Recurring expenses would exceed safe calculation limits.");
  return { ...state, expenses, recurringRules };
}
