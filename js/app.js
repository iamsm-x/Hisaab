import { calculateBalances, totalSpending } from "./calculations.js";
import { EXPENSE_CATEGORIES, parseAmountToMinor } from "./validation.js";
import { addExpense, deleteExpense, updateExpense } from "./expenses.js";
import { addMember, deleteMember, updateMember } from "./members.js";
import { loadState, preserveInvalidData, saveState } from "./storage.js";
import { snapshotActiveGroup } from "./state.js";
import { createGroup, switchGroup } from "./groups.js";
import { buildSettlement } from "./settlement.js";
import {
  addRecurringRule,
  deleteRecurringRule,
  generateDueExpenses,
  localDateString,
  setRecurringRulePaused,
  updateRecurringRule,
} from "./recurrence.js";
import { createExpenseCsv, createExpensePdf, downloadFile, reportFilename } from "./exports.js";
import {
  clearExpenseErrors,
  formatMoney,
  renderDashboard,
  renderExpenseChoices,
  setNotice,
  showExpenseErrors,
} from "./ui.js";

const loaded = loadState();
let state = loaded.state;
let recoveryRaw = loaded.invalidRaw ?? null;
let pendingDeleteId = null;
let pendingDeleteRuleId = null;
let editingExpenseId = null;
let editingMemberId = null;
let editingRecurringId = null;
let startupWarning = "";

try {
  const withDueExpenses = generateDueExpenses(state);
  if (withDueExpenses !== state) {
    calculateBalances(withDueExpenses);
    state = snapshotActiveGroup(withDueExpenses);
    saveState(state);
  }
} catch (error) {
  startupWarning = `Recurring expenses could not be generated. ${error.message}`;
}

function redraw() {
  const balances = calculateBalances(state);
  const settlement = buildSettlement(state.group.members.map((member) => ({
    memberId: member.id,
    balanceMinor: balances.get(member.id) ?? 0,
  })));
  renderDashboard(state, balances, settlement, pendingDeleteId, pendingDeleteRuleId);
}

function commit(nextState, message) {
  try {
    calculateBalances(nextState);
    if (recoveryRaw !== null) preserveInvalidData(recoveryRaw);
    const persisted = snapshotActiveGroup(nextState);
    saveState(persisted);
    state = persisted;
    recoveryRaw = null;
    pendingDeleteId = null;
    pendingDeleteRuleId = null;
    redraw();
    setNotice(message);
    return true;
  } catch (error) {
    setNotice(`Could not save your change. Your current data has not been changed. ${error.message}`, "error");
    return false;
  }
}

function openGroupForm() {
  const form = document.querySelector("#group-form");
  form.hidden = false;
  document.querySelector("#group-name-input").value = "";
  document.querySelector("#group-submit").textContent = "Create group";
  document.querySelector("#group-error").textContent = "";
  document.querySelector("#group-name-input").setAttribute("aria-invalid", "false");
  document.querySelector("#group-name-input").focus();
}

function closeGroupForm() {
  document.querySelector("#group-form").hidden = true;
  document.querySelector("#group-form").reset();
  document.querySelector("#group-error").textContent = "";
  document.querySelector("#group-name-input").setAttribute("aria-invalid", "false");
}

document.querySelector("#group-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const error = document.querySelector("#group-error");
  error.textContent = "";
  try {
    const name = document.querySelector("#group-name-input").value;
    const next = createGroup(state, name);
    if (commit(next, "Group created.")) closeGroupForm();
  } catch (cause) {
    error.textContent = cause.message;
    document.querySelector("#group-name-input").setAttribute("aria-invalid", "true");
    document.querySelector("#group-name-input").focus();
  }
});

document.querySelector("#group-create-button").addEventListener("click", () => openGroupForm());
document.querySelector("#group-cancel").addEventListener("click", closeGroupForm);
document.querySelector("#group-select").addEventListener("change", (event) => {
  try {
    closePanel("expense");
    closePanel("member");
    closePanel("recurring");
    closeGroupForm();
    document.querySelector("#analytics-from").value = "";
    document.querySelector("#analytics-to").value = "";
    document.querySelector("#analytics-category").value = "all";
    document.querySelector("#analytics-period").value = "day";
    const next = generateDueExpenses(switchGroup(state, event.target.value));
    const groupName = next.group.name;
    commit(next, `${groupName} opened.`);
  } catch (cause) {
    setNotice(cause.message, "error");
    redraw();
  }
});

function closePanel(type) {
  document.querySelector(`#${type}-form-panel`).hidden = true;
  if (type === "expense") resetExpenseForm();
  if (type === "member") resetMemberForm();
  if (type === "recurring") resetRecurringForm();
}

function openMemberForm(member = null) {
  closePanel("expense");
  editingMemberId = member?.id ?? null;
  document.querySelector("#member-form-panel").hidden = false;
  document.querySelector("#member-form-heading").textContent = member ? "Edit person" : "Add a person";
  document.querySelector("#member-submit").textContent = member ? "Save changes" : "Add person";
  document.querySelector("#member-cancel").hidden = !member;
  document.querySelector("#member-name").value = member?.name ?? "";
  document.querySelector("#member-error").textContent = "";
  document.querySelector("#member-name").focus();
}

function resetMemberForm() {
  editingMemberId = null;
  document.querySelector("#member-form").reset();
  document.querySelector("#member-form-heading").textContent = "Add a person";
  document.querySelector("#member-submit").textContent = "Add person";
  document.querySelector("#member-cancel").hidden = true;
  document.querySelector("#member-error").textContent = "";
  document.querySelector("#member-name").setAttribute("aria-invalid", "false");
}

function resetExpenseForm() {
  editingExpenseId = null;
  document.querySelector("#expense-form").reset();
  document.querySelector("#expense-form-heading").textContent = "Add an expense";
  document.querySelector("#expense-submit").textContent = "Save expense";
  document.querySelector("#expense-cancel").hidden = true;
  document.querySelector("#expense-form-error").textContent = "";
  clearExpenseErrors();
  renderExpenseChoices(state, [], "equal", new Map());
  document.querySelector("#expense-category").value = "Other";
  document.querySelector("#expense-date").value = localDateString();
}

function openExpenseForm(expense = null) {
  closePanel("member");
  editingExpenseId = expense?.id ?? null;
  const panel = document.querySelector("#expense-form-panel");
  panel.hidden = false;
  document.querySelector("#expense-form-heading").textContent = expense ? "Edit expense" : "Add an expense";
  document.querySelector("#expense-submit").textContent = expense ? "Save changes" : "Save expense";
  document.querySelector("#expense-cancel").hidden = !expense;
  document.querySelector("#expense-description").value = expense?.description ?? "";
  document.querySelector("#expense-amount").value = expense ? expense.amount.toFixed(2) : "";
  const split = expense?.split ?? { method: "equal", allocations: [] };
  const allocations = new Map((split.allocations ?? []).map((item) => [item.memberId, String(item.value)]));
  renderExpenseChoices(state, expense?.splitBetween ?? [], split.method, allocations);
  document.querySelector("#expense-payer").value = expense?.paidBy ?? "";
  document.querySelector("#expense-category").value = expense?.category ?? "Other";
  document.querySelector("#expense-date").value = expense?.expenseDate ?? localDateString();
  clearExpenseErrors();
  document.querySelector("#expense-description").focus();
}

function resetRecurringForm() {
  editingRecurringId = null;
  document.querySelector("#recurring-form").reset();
  document.querySelector("#recurring-form-heading").textContent = "Add recurring expense";
  document.querySelector("#recurring-submit").textContent = "Save rule";
  document.querySelector("#recurring-form").querySelectorAll("[data-error-for]").forEach((item) => { item.textContent = ""; });
  renderExpenseChoices(state, [], "equal", new Map(), "recurring");
  document.querySelector("#recurring-category").value = "Other";
  document.querySelector("#recurring-start-date").value = localDateString();
}

function openRecurringForm(rule = null) {
  closePanel("expense");
  closePanel("member");
  editingRecurringId = rule?.id ?? null;
  document.querySelector("#recurring-form-panel").hidden = false;
  document.querySelector("#recurring-form-heading").textContent = rule ? "Edit recurring expense" : "Add recurring expense";
  document.querySelector("#recurring-submit").textContent = rule ? "Save changes" : "Save rule";
  document.querySelector("#recurring-description").value = rule?.description ?? "";
  document.querySelector("#recurring-amount").value = rule ? rule.amount.toFixed(2) : "";
  document.querySelector("#recurring-start-date").value = rule?.startDate ?? localDateString();
  document.querySelector("#recurring-unit").value = rule?.unit ?? "month";
  document.querySelector("#recurring-interval").value = String(rule?.interval ?? 1);
  const split = rule?.split ?? { method: "equal", allocations: [] };
  const allocations = new Map((split.allocations ?? []).map((item) => [item.memberId, String(item.value)]));
  renderExpenseChoices(state, rule?.splitBetween ?? [], split.method, allocations, "recurring");
  document.querySelector("#recurring-payer").value = rule?.paidBy ?? "";
  document.querySelector("#recurring-category").value = rule?.category ?? "Other";
  document.querySelector("#recurring-description").focus();
}

function handleMemberSubmit(event) {
  event.preventDefault();
  const error = document.querySelector("#member-error");
  error.textContent = "";
  try {
    const name = document.querySelector("#member-name").value;
    const next = editingMemberId
      ? updateMember(state, editingMemberId, name)
      : addMember(state, name);
    if (commit(next, editingMemberId ? "Person updated." : "Person added.")) {
      closePanel("member");
    }
  } catch (cause) {
    error.textContent = cause.message;
    document.querySelector("#member-name").setAttribute("aria-invalid", "true");
    document.querySelector("#member-name").focus();
  }
}

function handleExpenseSubmit(event) {
  event.preventDefault();
  clearExpenseErrors();
  const errors = {};
  const description = document.querySelector("#expense-description").value.trim();
  const amountText = document.querySelector("#expense-amount").value;
  const paidBy = document.querySelector("#expense-payer").value;
  const splitBetween = [...document.querySelectorAll('#split-members input[name="splitBetween"]:checked')].map((input) => input.value);
  const method = document.querySelector("#split-method").value;
  const allocations = [...document.querySelectorAll("#split-allocations [data-split-allocation]")].map((input) => ({
    memberId: input.dataset.splitAllocation,
    value: input.value,
  }));
  const category = document.querySelector("#expense-category").value;
  const expenseDate = document.querySelector("#expense-date").value;
  let amountMinor;

  if (!description) errors.description = "Enter a description.";
  else if (description.length > 100) errors.description = "Use 100 characters or fewer.";
  try {
    amountMinor = parseAmountToMinor(amountText);
  } catch (cause) {
    errors.amount = cause.message;
  }
  if (!paidBy) errors.paidBy = "Choose who paid.";
  if (splitBetween.length === 0) errors.splitBetween = "Choose at least one person.";
  if (!category) errors.category = "Choose a category.";
  if (!expenseDate) errors.expenseDate = "Choose an expense date.";
  if (Object.keys(errors).length > 0) {
    showExpenseErrors(errors);
    return;
  }

  try {
    const input = {
      description,
      amount: amountMinor / 100,
      paidBy,
      splitBetween,
      split: { method, allocations },
      category,
      expenseDate,
    };
    const next = editingExpenseId
      ? updateExpense(state, editingExpenseId, input)
      : addExpense(state, input);
    if (commit(next, editingExpenseId ? "Expense updated." : "Expense added.")) {
      closePanel("expense");
    }
  } catch (cause) {
    const field = /exact amounts|percentage|split weights|allocation/i.test(cause.message) ? "split" : "form";
    showExpenseErrors({ [field]: cause.message });
  }
}

function handleRecurringSubmit(event) {
  event.preventDefault();
  const form = document.querySelector("#recurring-form");
  form.querySelectorAll("[data-error-for]").forEach((item) => { item.textContent = ""; });
  const splitBetween = [...document.querySelectorAll('#recurring-split-members input[name="splitBetween"]:checked')].map((input) => input.value);
  const method = document.querySelector("#recurring-split-method").value;
  const allocations = [...document.querySelectorAll("#recurring-split-allocations [data-split-allocation]")].map((input) => ({
    memberId: input.dataset.splitAllocation,
    value: input.value,
  }));
  const input = {
    description: document.querySelector("#recurring-description").value.trim(),
    amount: document.querySelector("#recurring-amount").value,
    paidBy: document.querySelector("#recurring-payer").value,
    splitBetween,
    split: { method, allocations },
    category: document.querySelector("#recurring-category").value,
    startDate: document.querySelector("#recurring-start-date").value,
    unit: document.querySelector("#recurring-unit").value,
    interval: Number(document.querySelector("#recurring-interval").value),
  };
  try {
    let next = editingRecurringId
      ? updateRecurringRule(state, editingRecurringId, input)
      : addRecurringRule(state, input);
    if (!editingRecurringId) next = generateDueExpenses(next, localDateString());
    if (commit(next, editingRecurringId ? "Recurring rule updated." : "Recurring rule added.")) {
      closePanel("recurring");
    }
  } catch (cause) {
    const target = /percentage|exact amounts|shares|allocation|split/i.test(cause.message)
      ? "split"
      : /amount/i.test(cause.message)
        ? "amount"
        : /payer/i.test(cause.message)
          ? "paidBy"
          : /date/i.test(cause.message)
            ? "startDate"
            : /interval|frequency/i.test(cause.message)
              ? "interval"
              : /description/i.test(cause.message)
                ? "description"
                : "form";
    const error = form.querySelector(`[data-error-for="${target}"]`);
    if (error) {
      error.textContent = cause.message;
      const control = form.querySelector(`[name="${target}"]`) ?? form.querySelector("[data-split-allocation]");
      control?.setAttribute("aria-invalid", "true");
      control?.focus();
    } else {
      form.querySelector('[data-error-for="form"]').textContent = cause.message;
    }
  }
}

document.querySelector("#toggle-member-form").addEventListener("click", () => openMemberForm());
document.querySelector("#toggle-expense-form").addEventListener("click", () => openExpenseForm());
document.querySelector("#expenses-add-button").addEventListener("click", () => openExpenseForm());
document.querySelector("#toggle-recurring-form").addEventListener("click", () => openRecurringForm());
document.querySelector("#recurring-add-button").addEventListener("click", () => openRecurringForm());
document.querySelector("#member-form").addEventListener("submit", handleMemberSubmit);
document.querySelector("#expense-form").addEventListener("submit", handleExpenseSubmit);
document.querySelector("#recurring-form").addEventListener("submit", handleRecurringSubmit);
document.querySelector("#member-cancel").addEventListener("click", () => closePanel("member"));
document.querySelector("#expense-cancel").addEventListener("click", () => closePanel("expense"));
document.querySelector("#recurring-cancel").addEventListener("click", () => closePanel("recurring"));
document.querySelectorAll("[data-close-form]").forEach((button) => {
  button.addEventListener("click", () => closePanel(button.dataset.closeForm));
});

function refreshSplitAllocationFields(prefix) {
  const memberSelector = `#${prefix === "recurring" ? "recurring-" : ""}split-members`;
  const allocationSelector = `#${prefix === "recurring" ? "recurring-" : ""}split-allocations`;
  const methodSelector = `#${prefix === "recurring" ? "recurring-" : ""}split-method`;
  const selected = [...document.querySelectorAll(`${memberSelector} input[name="splitBetween"]:checked`)].map((input) => input.value);
  const values = new Map([...document.querySelectorAll(`${allocationSelector} [data-split-allocation]`)]
    .map((input) => [input.dataset.splitAllocation, input.value]));
  renderExpenseChoices(state, selected, document.querySelector(methodSelector).value, values, prefix);
}

function resetSplitAllocations(prefix) {
  const memberSelector = `#${prefix === "recurring" ? "recurring-" : ""}split-members`;
  const methodSelector = `#${prefix === "recurring" ? "recurring-" : ""}split-method`;
  const selected = [...document.querySelectorAll(`${memberSelector} input[name="splitBetween"]:checked`)].map((input) => input.value);
  renderExpenseChoices(state, selected, document.querySelector(methodSelector).value, new Map(), prefix);
}

for (const prefix of ["expense", "recurring"]) {
  document.querySelector(`#${prefix === "recurring" ? "recurring-" : ""}split-members`)
    .addEventListener("change", () => refreshSplitAllocationFields(prefix));
  document.querySelector(`#${prefix === "recurring" ? "recurring-" : ""}split-method`)
    .addEventListener("change", () => resetSplitAllocations(prefix));
}

const analyticsCategory = document.querySelector("#analytics-category");
analyticsCategory.innerHTML = `<option value="all">All categories</option>${EXPENSE_CATEGORIES.map((category) => (
  `<option value="${category}">${category}</option>`
)).join("")}`;
analyticsCategory.value = "all";

for (const id of ["analytics-from", "analytics-to", "analytics-category", "analytics-period"]) {
  document.querySelector(`#${id}`).addEventListener("change", redraw);
}
document.querySelector("#analytics-reset").addEventListener("click", () => {
  document.querySelector("#analytics-from").value = "";
  document.querySelector("#analytics-to").value = "";
  document.querySelector("#analytics-category").value = "all";
  document.querySelector("#analytics-period").value = "day";
  redraw();
});

document.querySelector("#export-csv").addEventListener("click", () => {
  try {
    const date = new Date();
    downloadFile(reportFilename(state.group.name, "csv", date), createExpenseCsv(state), "text/csv;charset=utf-8");
    setNotice(state.expenses.length ? "CSV export downloaded." : "Empty expense CSV exported.");
  } catch (error) {
    setNotice(`CSV export failed. ${error.message}`, "error");
  }
});
document.querySelector("#export-pdf").addEventListener("click", () => {
  try {
    const date = new Date();
    const balances = calculateBalances(state);
    downloadFile(reportFilename(state.group.name, "pdf", date), createExpensePdf(state, balances, date), "application/pdf");
    setNotice(state.expenses.length ? "PDF report downloaded." : "Empty expense report exported.");
  } catch (error) {
    setNotice(`PDF export failed. ${error.message}`, "error");
  }
});

document.addEventListener("click", (event) => {
  const openButton = event.target.closest("[data-open-form]");
  if (openButton) {
    if (openButton.dataset.openForm === "member") openMemberForm();
    if (openButton.dataset.openForm === "expense") openExpenseForm();
    return;
  }

  const memberButton = event.target.closest("[data-member-action]");
  if (memberButton) {
    const member = state.group.members.find((item) => item.id === memberButton.dataset.id);
    if (!member) return;
    if (memberButton.dataset.memberAction === "edit") openMemberForm(member);
    if (memberButton.dataset.memberAction === "delete") {
      try {
        const next = deleteMember(state, member.id);
        commit(next, "Person removed.");
      } catch (cause) {
        setNotice(cause.message, "error");
      }
    }
    return;
  }

  const recurringButton = event.target.closest("[data-recurring-action]");
  if (recurringButton) {
    const rule = state.recurringRules.find((item) => item.id === recurringButton.dataset.id);
    if (!rule) return;
    try {
      if (recurringButton.dataset.recurringAction === "edit") openRecurringForm(rule);
      if (recurringButton.dataset.recurringAction === "pause") {
        commit(setRecurringRulePaused(state, rule.id, true), "Recurring rule paused.");
      }
      if (recurringButton.dataset.recurringAction === "resume") {
        const resumed = setRecurringRulePaused(state, rule.id, false);
        commit(generateDueExpenses(resumed), "Recurring rule resumed.");
      }
      if (recurringButton.dataset.recurringAction === "delete") {
        pendingDeleteRuleId = rule.id;
        redraw();
      }
      if (recurringButton.dataset.recurringAction === "cancel-delete") {
        pendingDeleteRuleId = null;
        redraw();
      }
      if (recurringButton.dataset.recurringAction === "confirm-delete") {
        commit(deleteRecurringRule(state, rule.id), "Recurring rule deleted. Existing expenses were kept.");
      }
    } catch (cause) {
      setNotice(cause.message, "error");
    }
    return;
  }

  const expenseButton = event.target.closest("[data-expense-action]");
  if (!expenseButton) return;
  const { expenseAction, id } = expenseButton.dataset;
  const expense = state.expenses.find((item) => item.id === id);
  if (expenseAction === "edit" && expense) openExpenseForm(expense);
  if (expenseAction === "delete" && expense) {
    pendingDeleteId = id;
    redraw();
  }
  if (expenseAction === "cancel-delete") {
    pendingDeleteId = null;
    redraw();
  }
  if (expenseAction === "confirm-delete" && expense) {
    try {
      const next = deleteExpense(state, id);
      commit(next, "Expense deleted.");
    } catch (cause) {
      setNotice(cause.message, "error");
    }
  }
});

const THEME_KEY = "hisaab:theme";
const themeToggle = document.querySelector("#theme-toggle");
let theme = "light";
try {
  theme = localStorage.getItem(THEME_KEY) === "dark" ? "dark" : "light";
} catch {
  theme = "light";
}

function applyTheme(nextTheme) {
  theme = nextTheme;
  document.documentElement.dataset.theme = theme;
  themeToggle.textContent = theme === "dark" ? "Light mode" : "Dark mode";
  themeToggle.setAttribute("aria-label", `Switch to ${theme === "dark" ? "light" : "dark"} mode`);
  themeToggle.setAttribute("aria-pressed", String(theme === "dark"));
  document.querySelector('meta[name="theme-color"]').content = theme === "dark" ? "#000000" : "#f5f6f4";
}

applyTheme(theme);
themeToggle.addEventListener("click", () => {
  const nextTheme = theme === "dark" ? "light" : "dark";
  applyTheme(nextTheme);
  try {
    localStorage.setItem(THEME_KEY, nextTheme);
  } catch (error) {
    setNotice(`Theme changed, but this preference could not be saved. ${error.message}`, "error");
  }
});

redraw();
if (loaded.warning) setNotice(loaded.warning, "error");
else if (startupWarning) setNotice(startupWarning, "error");

document.querySelector("#member-count").setAttribute("aria-label", "People in the group");
document.querySelector("#expense-count").setAttribute("aria-label", "Recorded expenses");
document.querySelector("#total-spending").setAttribute("aria-label", `Total spending ${formatMoney(totalSpending(state))}`);
