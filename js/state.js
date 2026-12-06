import { parseAmountToMinor, validateExpenseInput } from "./validation.js";

export const STORAGE_KEY = "hisaab:data:v4";
export const LEGACY_STORAGE_KEY = "hisaab:data:v1";
export const PREVIOUS_STORAGE_KEY = "hisaab:data:v3";
export const OLDER_STORAGE_KEY = "hisaab:data:v2";

function isIsoDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function createId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `hisaab-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

export function makeId() {
  return createId();
}

export function createInitialState() {
  const group = { id: createId(), name: "My group", members: [] };
  return {
    version: 4,
    activeGroupId: group.id,
    groups: [{ ...group, expenses: [], recurringRules: [] }],
    group,
    expenses: [],
    recurringRules: [],
  };
}

function normalizeGroupState(value) {
  if (!value || ![1, 2, 3].includes(value.version) || !value.group || !Array.isArray(value.group.members) || !Array.isArray(value.expenses)) {
    throw new Error("Saved data has an unsupported structure.");
  }
  const version = value.version;

  const memberIds = new Set();
  const members = value.group.members.map((member) => {
    if (!member || typeof member.id !== "string" || !member.id || typeof member.name !== "string" || !member.name.trim()) {
      throw new Error("Saved participant data is invalid.");
    }
    if (memberIds.has(member.id)) throw new Error("Saved participant IDs are not unique.");
    memberIds.add(member.id);
    return { id: member.id, name: member.name.trim() };
  });

  const expenseIds = new Set();
  const recurrenceKeys = new Set();
  const expenses = value.expenses.map((expense) => {
    if (!expense || typeof expense.id !== "string" || !expense.id || expenseIds.has(expense.id)) {
      throw new Error("Saved expense IDs are invalid.");
    }
    if (typeof expense.description !== "string" || !expense.description.trim()) {
      throw new Error("A saved expense description is invalid.");
    }
    if (version === 1 && !Number.isSafeInteger(expense.amountMinor)) {
      throw new Error("A saved expense amount is invalid.");
    }
    if (version !== 1 && (typeof expense.amount !== "number" || !Number.isFinite(expense.amount))) {
      throw new Error("A saved expense amount is invalid.");
    }
    const amount = version === 1 ? expense.amountMinor / 100 : expense.amount;
    let amountMinor;
    try {
      amountMinor = parseAmountToMinor(String(amount));
    } catch {
      throw new Error("A saved expense amount is invalid.");
    }
    if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
      throw new Error("A saved expense amount is invalid.");
    }
    if (typeof expense.createdAt !== "string" || typeof expense.updatedAt !== "string"
      || !Number.isFinite(Date.parse(expense.createdAt)) || !Number.isFinite(Date.parse(expense.updatedAt))) {
      throw new Error("A saved expense date is invalid.");
    }
    let normalized;
    try {
      normalized = validateExpenseInput({
        description: expense.description,
        amount: amountMinor / 100,
        paidBy: expense.paidBy,
        splitBetween: expense.splitBetween,
        split: version === 3 ? expense.split : { method: "equal", allocations: [] },
        category: version === 3 ? expense.category : "Other",
        expenseDate: version === 3
          ? expense.expenseDate
          : new Date(expense.createdAt).toISOString().slice(0, 10),
      }, members);
    } catch (error) {
      throw new Error(`A saved expense is invalid. ${error.message}`);
    }
    let recurrence;
    if (expense.recurrence !== undefined) {
      if (!expense.recurrence || typeof expense.recurrence.ruleId !== "string"
        || !expense.recurrence.ruleId || typeof expense.recurrence.occurrenceDate !== "string"
        || !isIsoDate(expense.recurrence.occurrenceDate)
        || expense.recurrence.occurrenceDate !== normalized.expenseDate) {
        throw new Error("A saved recurring expense reference is invalid.");
      }
      const key = `${expense.recurrence.ruleId}:${expense.recurrence.occurrenceDate}`;
      if (recurrenceKeys.has(key)) throw new Error("A recurring expense occurrence is duplicated.");
      recurrenceKeys.add(key);
      recurrence = { ruleId: expense.recurrence.ruleId, occurrenceDate: expense.recurrence.occurrenceDate };
    }
    expenseIds.add(expense.id);
    return {
      id: expense.id,
      ...normalized,
      ...(recurrence ? { recurrence } : {}),
      createdAt: expense.createdAt,
      updatedAt: expense.updatedAt,
    };
  });

  const total = expenses.reduce((sum, expense) => sum + parseAmountToMinor(String(expense.amount)), 0);
  if (!Number.isSafeInteger(total)) throw new Error("Saved expense total exceeds safe calculation limits.");

  const sourceRules = value.version === 3 ? value.recurringRules : [];
  if (!Array.isArray(sourceRules)) throw new Error("Saved recurring expense rules are invalid.");
  const ruleIds = new Set();
  const recurringRules = sourceRules.map((rule) => {
    if (!rule || typeof rule.id !== "string" || !rule.id || ruleIds.has(rule.id)) {
      throw new Error("Saved recurring rule IDs are invalid.");
    }
    if (!["day", "week", "month"].includes(rule.unit)
      || !Number.isSafeInteger(rule.interval) || rule.interval < 1 || rule.interval > 365
      || !Number.isSafeInteger(rule.nextOccurrenceIndex) || rule.nextOccurrenceIndex < 0
      || typeof rule.paused !== "boolean"
      || typeof rule.createdAt !== "string" || !Number.isFinite(Date.parse(rule.createdAt))
      || typeof rule.updatedAt !== "string" || !Number.isFinite(Date.parse(rule.updatedAt))
      || !isIsoDate(rule.startDate)
      || !isIsoDate(rule.nextDueDate)) {
      throw new Error("A saved recurring rule is invalid.");
    }
    let normalized;
    try {
      normalized = validateExpenseInput({
        description: rule.description,
        amount: rule.amount,
        paidBy: rule.paidBy,
        splitBetween: rule.splitBetween,
        split: rule.split,
        category: rule.category,
        expenseDate: rule.startDate,
      }, members);
    } catch (error) {
      throw new Error(`A saved recurring rule is invalid. ${error.message}`);
    }
    ruleIds.add(rule.id);
    return {
      id: rule.id,
      description: normalized.description,
      amount: normalized.amount,
      paidBy: normalized.paidBy,
      splitBetween: normalized.splitBetween,
      split: normalized.split,
      category: normalized.category,
      startDate: rule.startDate,
      unit: rule.unit,
      interval: rule.interval,
      nextOccurrenceIndex: rule.nextOccurrenceIndex,
      nextDueDate: rule.nextDueDate,
      paused: rule.paused,
      createdAt: rule.createdAt,
      updatedAt: rule.updatedAt,
    };
  });

  return {
    version: 3,
    group: {
      id: typeof value.group.id === "string" && value.group.id ? value.group.id : createId(),
      name: typeof value.group.name === "string" && value.group.name.trim() ? value.group.name.trim() : "My group",
      members,
    },
    expenses,
    recurringRules,
  };
}

export function snapshotActiveGroup(state) {
  const activeGroup = {
    id: state.group.id,
    name: state.group.name,
    members: state.group.members,
    expenses: state.expenses,
    recurringRules: state.recurringRules,
  };
  const existing = state.groups ?? [];
  const groups = existing.some((group) => group.id === activeGroup.id)
    ? existing.map((group) => group.id === activeGroup.id ? activeGroup : group)
    : [...existing, activeGroup];
  return { ...state, version: 4, activeGroupId: activeGroup.id, groups };
}

export function serializeState(state) {
  const snapshot = snapshotActiveGroup(state);
  return {
    version: 4,
    activeGroupId: snapshot.activeGroupId,
    groups: snapshot.groups,
  };
}

export function normalizeState(value) {
  if (!value || ![1, 2, 3, 4].includes(value.version)) {
    throw new Error("Saved data has an unsupported structure.");
  }
  if (value.version !== 4) {
    const active = normalizeGroupState(value);
    const groups = [{
      ...active.group,
      expenses: active.expenses,
      recurringRules: active.recurringRules,
    }];
    return {
      version: 4,
      activeGroupId: active.group.id,
      groups,
      group: active.group,
      expenses: active.expenses,
      recurringRules: active.recurringRules,
    };
  }

  if (!Array.isArray(value.groups) || value.groups.length === 0
    || typeof value.activeGroupId !== "string") {
    throw new Error("Saved groups are invalid.");
  }
  const groupIds = new Set();
  const groups = value.groups.map((group) => {
    if (!group || typeof group.id !== "string" || !group.id || groupIds.has(group.id)) {
      throw new Error("Saved group IDs are invalid.");
    }
    groupIds.add(group.id);
    const normalized = normalizeGroupState({
      version: 3,
      group: { id: group.id, name: group.name, members: group.members },
      expenses: group.expenses,
      recurringRules: group.recurringRules,
    });
    return {
      ...normalized.group,
      expenses: normalized.expenses,
      recurringRules: normalized.recurringRules,
    };
  });
  const activeGroup = groups.find((group) => group.id === value.activeGroupId);
  if (!activeGroup) throw new Error("The selected group does not exist.");
  return {
    version: 4,
    activeGroupId: activeGroup.id,
    groups,
    group: {
      id: activeGroup.id,
      name: activeGroup.name,
      members: activeGroup.members,
    },
    expenses: activeGroup.expenses,
    recurringRules: activeGroup.recurringRules,
  };
}
