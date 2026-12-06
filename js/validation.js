export function normalizeName(value, label = "Name") {
  const name = String(value ?? "").trim();
  if (!name) throw new Error(`${label} is required.`);
  if (name.length > 60) throw new Error(`${label} must be 60 characters or fewer.`);
  return name;
}

export function parseAmountToMinor(value) {
  const amount = String(value ?? "").trim();
  if (amount.length > 17) throw new Error("Amount is too large to calculate safely.");
  const match = amount.match(/^(\d+)(?:\.(\d{1,2}))?$/);
  if (!match) throw new Error("Enter a positive amount with up to two decimal places.");

  const whole = BigInt(match[1]);
  const fraction = BigInt((match[2] ?? "").padEnd(2, "0") || "0");
  const minor = whole * 100n + fraction;
  if (minor <= 0n) throw new Error("Amount must be greater than ₹0.00.");
  if (minor > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error("Amount is too large to calculate safely.");
  }
  return Number(minor);
}

export const EXPENSE_CATEGORIES = [
  "Food",
  "Transport",
  "Home",
  "Utilities",
  "Shopping",
  "Entertainment",
  "Health",
  "Travel",
  "Other",
];

const SPLIT_METHODS = new Set(["equal", "exact", "percentage", "shares"]);

function parseUnits(value, label, { allowZero = false } = {}) {
  const text = String(value ?? "").trim();
  if (text.length > 17) throw new Error(`${label} is too large.`);
  const match = text.match(/^(\d+)(?:\.(\d{1,2}))?$/);
  if (!match) throw new Error(`${label} must be a non-negative number with up to two decimal places.`);
  const whole = BigInt(match[1]);
  const fraction = BigInt((match[2] ?? "").padEnd(2, "0") || "0");
  const units = whole * 100n + fraction;
  if ((!allowZero && units <= 0n) || (allowZero && units < 0n)) {
    throw new Error(`${label} ${allowZero ? "cannot be negative." : "must be greater than zero."}`);
  }
  if (units > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error(`${label} is too large.`);
  return Number(units);
}

function normalizeSplit(inputSplit, amountMinor, splitBetween, memberIds) {
  const method = inputSplit?.method ?? "equal";
  if (!SPLIT_METHODS.has(method)) throw new Error("Choose a supported split method.");
  if (method === "equal") return { method, allocations: [] };

  const allocations = inputSplit.allocations;
  if (!Array.isArray(allocations) || allocations.length !== splitBetween.length) {
    throw new Error("Add an allocation for every person sharing this expense.");
  }
  const allocationIds = new Set();
  const normalized = allocations.map((allocation) => {
    if (!allocation || typeof allocation.memberId !== "string"
      || !memberIds.has(allocation.memberId) || allocationIds.has(allocation.memberId)) {
      throw new Error("Each split allocation must belong to a unique group participant.");
    }
    allocationIds.add(allocation.memberId);
    const units = parseUnits(allocation.value, method, { allowZero: method !== "shares" });
    if (method === "percentage" && units > 10000) throw new Error("Each percentage must be 100 or less.");
    return { memberId: allocation.memberId, value: units / 100 };
  });
  if (splitBetween.some((id) => !allocationIds.has(id))) {
    throw new Error("Add an allocation for every selected participant.");
  }

  if (method === "exact") {
    const total = normalized.reduce((sum, item) => sum + parseUnits(item.value, method, { allowZero: true }), 0);
    if (!Number.isSafeInteger(total) || total !== amountMinor) {
      throw new Error("Exact amounts must add up to the expense total.");
    }
  } else if (method === "percentage") {
    const total = normalized.reduce((sum, item) => sum + parseUnits(item.value, method, { allowZero: true }), 0);
    if (total !== 10000) throw new Error("Percentage allocations must add up to 100%.");
  }

  return { method, allocations: normalized };
}

function isValidDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function validateExpenseInput(input, members) {
  const description = String(input.description ?? "").trim();
  if (!description) throw new Error("Description is required.");
  if (description.length > 100) throw new Error("Description must be 100 characters or fewer.");

  const amountMinor = parseAmountToMinor(String(input.amount));
  const amount = amountMinor / 100;
  const memberIds = new Set(members.map((member) => member.id));
  if (!memberIds.has(input.paidBy)) throw new Error("Choose a payer from this group.");

  if (!Array.isArray(input.splitBetween) || input.splitBetween.length === 0) {
    throw new Error("Choose at least one person to share this expense.");
  }
  const splitBetween = [...new Set(input.splitBetween)];
  if (splitBetween.length !== input.splitBetween.length || splitBetween.some((id) => !memberIds.has(id))) {
    throw new Error("The split can only include each current group member once.");
  }

  const split = normalizeSplit(input.split, amountMinor, splitBetween, memberIds);
  const category = String(input.category ?? "Other");
  if (!EXPENSE_CATEGORIES.includes(category)) throw new Error("Choose a valid expense category.");
  const expenseDate = String(input.expenseDate ?? new Date().toISOString().slice(0, 10));
  if (!isValidDate(expenseDate)) throw new Error("Choose a valid expense date.");

  return { description, amount, paidBy: input.paidBy, splitBetween, split, category, expenseDate };
}
