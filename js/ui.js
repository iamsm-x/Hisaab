const rupees = new Intl.NumberFormat("en-IN");

export function formatMoney(amountMinor) {
  if (!Number.isSafeInteger(amountMinor)) throw new Error("Cannot display an unsafe currency amount.");
  const absolute = BigInt(Math.abs(amountMinor));
  const whole = rupees.format(absolute / 100n);
  const fraction = String(absolute % 100n).padStart(2, "0");
  return `${amountMinor < 0 ? "−" : ""}₹${whole}.${fraction}`;
}

function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

function emptyState(title, message, action = "") {
  return `<div class="list-empty"><strong>${escapeHTML(title)}</strong><p>${escapeHTML(message)}</p>${action}</div>`;
}

function memberStatus(balanceMinor) {
  if (balanceMinor > 0) return { label: "Gets back", amount: `+${formatMoney(balanceMinor)}`, kind: "positive" };
  if (balanceMinor < 0) return { label: "Owes", amount: `−${formatMoney(Math.abs(balanceMinor))}`, kind: "negative" };
  return { label: "Settled", amount: formatMoney(0), kind: "" };
}

function renderPeople(state, balances) {
  const container = document.querySelector("#people-list");
  document.querySelector("#people-count-pill").textContent = `${state.group.members.length} ${state.group.members.length === 1 ? "person" : "people"}`;
  if (state.group.members.length === 0) {
    container.innerHTML = emptyState(
      "Start with your group",
      "Add the people sharing costs to see each balance here.",
      '<button class="button button-secondary button-small empty-action" type="button" data-open-form="member">Add a person</button>',
    );
    return;
  }

  const rows = state.group.members.map((member) => {
    const balance = balances.get(member.id) ?? 0;
    const status = memberStatus(balance);
    return `<li class="member-row">
      <div class="person-detail">
        <span class="avatar" aria-hidden="true">${escapeHTML(member.name.trim().charAt(0).toLocaleUpperCase())}</span>
        <div>
          <div class="person-name">${escapeHTML(member.name)}</div>
          <div class="person-balance">${status.label}</div>
        </div>
      </div>
      <div class="balance-amount"><strong class="${status.kind}">${status.amount}</strong></div>
      <div class="member-actions">
        <button class="small-action" type="button" data-member-action="edit" data-id="${escapeHTML(member.id)}" aria-label="Edit ${escapeHTML(member.name)}">Edit</button>
        <button class="small-action danger" type="button" data-member-action="delete" data-id="${escapeHTML(member.id)}" aria-label="Remove ${escapeHTML(member.name)}">Remove</button>
      </div>
    </li>`;
  }).join("");
  container.innerHTML = `<ul class="member-list">${rows}</ul>`;
}

function renderSettlement(settlement, state) {
  const container = document.querySelector("#settlement-list");
  const count = settlement.transfers.length;
  document.querySelector("#transfer-count-pill").textContent = `${count} ${count === 1 ? "transfer" : "transfers"}`;

  if (count === 0) {
    const message = state.expenses.length === 0
      ? "Once you add shared expenses, the settlement plan will appear here."
      : "All recorded costs balance out. No one needs to pay anyone.";
    container.innerHTML = emptyState("Everyone is settled", message);
    return;
  }

  const names = new Map(state.group.members.map((member) => [member.id, member.name]));
  const rows = settlement.transfers.map((transfer) => {
    const from = names.get(transfer.from) ?? "Unknown person";
    const to = names.get(transfer.to) ?? "Unknown person";
    return `<li class="transfer-row">
      <span class="transfer-copy"><strong>${escapeHTML(from)}</strong> pays <strong>${escapeHTML(to)}</strong></span>
      <span class="transfer-amount">${formatMoney(transfer.amountMinor)}</span>
    </li>`;
  }).join("");
  const note = settlement.isOptimal
    ? "Exact minimum transfer plan."
    : `Fallback plan. This valid settlement is not guaranteed to be the minimum. The exact minimum is calculated for up to ${settlement.exactLimit} people with a balance.`;
  container.innerHTML = `<ul class="transfer-list">${rows}</ul><p class="settlement-note">${note}</p>`;
}

function renderExpenses(state, pendingDeleteId) {
  const container = document.querySelector("#expenses-list");
  if (state.expenses.length === 0) {
    container.innerHTML = emptyState(
      "No expenses yet",
      state.group.members.length === 0
        ? "Add people first, then record a shared cost."
        : "Record a shared cost to see balances and a settlement plan.",
      '<button class="button button-secondary button-small empty-action" type="button" data-open-form="expense">Add expense</button>',
    );
    return;
  }

  const members = new Map(state.group.members.map((member) => [member.id, member.name]));
  const expenses = [...state.expenses].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  const rows = expenses.map((expense) => {
    const payer = members.get(expense.paidBy) ?? "Unknown person";
    const splitNames = expense.splitBetween.map((id) => members.get(id) ?? "Unknown person").join(", ");
    const date = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric" }).format(new Date(`${expense.expenseDate}T00:00:00`));
    const deleting = pendingDeleteId === expense.id;
    const shareDetails = calculateExpenseShares(expense)
      .map((share) => `${members.get(share.memberId) ?? "Unknown"} ${formatMoney(share.amountMinor)}`)
      .join(" · ");
    return `<li class="expense-row">
      <span class="expense-mark" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none"><path d="M7 4.5h8l3 3V19a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 6 19V6a1.5 1.5 0 0 1 1-1.5Z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="M14.5 4.8V8H18m-8 4h4m-4 3h4" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>
      </span>
      <div class="expense-main">
        <div class="expense-title">${escapeHTML(expense.description)}</div>
        <div class="expense-meta">${escapeHTML(payer)} paid · ${escapeHTML(expense.category)} · split between ${escapeHTML(splitNames)} · ${date}</div>
        <div class="expense-shares">${escapeHTML(shareDetails)}</div>
      </div>
      <div class="expense-amount">${formatMoney(expenseAmountToMinor(expense))}</div>
      ${deleting
        ? `<div class="delete-confirm"><span>Remove this expense?</span><button class="small-action danger" type="button" data-expense-action="confirm-delete" data-id="${escapeHTML(expense.id)}">Confirm</button><button class="small-action" type="button" data-expense-action="cancel-delete" data-id="${escapeHTML(expense.id)}">Keep</button></div>`
        : `<div class="expense-actions">
            <button class="small-action" type="button" data-expense-action="edit" data-id="${escapeHTML(expense.id)}" aria-label="Edit ${escapeHTML(expense.description)}">Edit</button>
            <button class="small-action danger" type="button" data-expense-action="delete" data-id="${escapeHTML(expense.id)}" aria-label="Delete ${escapeHTML(expense.description)}">Delete</button>
          </div>`}
    </li>`;
  }).join("");
  container.innerHTML = `<ul class="expense-list">${rows}</ul>`;
}

function getVisibleExpenseFilters() {
  return {
    fromDate: document.querySelector("#analytics-from")?.value ?? "",
    toDate: document.querySelector("#analytics-to")?.value ?? "",
    category: document.querySelector("#analytics-category")?.value ?? "all",
    trendPeriod: document.querySelector("#analytics-period")?.value ?? "day",
  };
}

function renderBarRows(container, entries, maxAmount, valueLabel, labelFor) {
  container.innerHTML = entries.map((entry) => {
    const amount = entry.amountMinor;
    const width = maxAmount > 0 ? Math.max(2, amount / maxAmount * 100) : 0;
    return `<div class="chart-row">
      <div class="chart-row-heading"><span>${escapeHTML(labelFor(entry))}</span><strong>${formatMoney(amount)}</strong></div>
      <div class="chart-track" role="img" aria-label="${escapeHTML(labelFor(entry))}: ${escapeHTML(valueLabel(entry))}">
        <span class="chart-bar" style="width:${width.toFixed(2)}%"></span>
      </div>
    </div>`;
  }).join("");
}

export function renderAnalytics(state) {
  const filters = getVisibleExpenseFilters();
  const error = document.querySelector("#analytics-error");
  if (filters.fromDate && filters.toDate && filters.fromDate > filters.toDate) {
    error.textContent = "Start date must be on or before end date.";
    error.hidden = false;
    document.querySelector("#analytics-content").hidden = true;
    document.querySelector("#analytics-empty").hidden = true;
    return;
  }
  error.textContent = "";
  error.hidden = true;
  const analytics = calculateAnalytics(state, filters);
  const content = document.querySelector("#analytics-content");
  const empty = document.querySelector("#analytics-empty");
  document.querySelector("#analytics-expense-count").textContent = `${analytics.expenseCount} ${analytics.expenseCount === 1 ? "expense" : "expenses"}`;
  document.querySelector("#analytics-total").textContent = formatMoney(analytics.totalMinor);
  document.querySelector("#analytics-average").textContent = formatMoney(analytics.averageMinor);
  document.querySelector("#analytics-highest").textContent = analytics.highestExpense
    ? `${analytics.highestExpense.description} · ${formatMoney(expenseAmountToMinor(analytics.highestExpense))}`
    : "—";
  empty.hidden = analytics.expenseCount > 0;
  content.hidden = analytics.expenseCount === 0;

  const categoryChart = document.querySelector("#category-chart");
  const participantChart = document.querySelector("#participant-chart");
  const trendChart = document.querySelector("#trend-chart");
  if (analytics.expenseCount === 0) {
    categoryChart.innerHTML = "";
    participantChart.innerHTML = "";
    trendChart.innerHTML = "";
    return;
  }
  renderBarRows(categoryChart, analytics.categoryBreakdown, analytics.totalMinor, () => "", (entry) => (
    `${entry.name} · ${entry.percentage}%`
  ));
  const participantItems = analytics.participantSpending;
  renderBarRows(
    participantChart,
    participantItems,
    Math.max(...participantItems.map((item) => item.amountMinor), 1),
    (entry) => formatMoney(entry.amountMinor),
    (entry) => entry.name,
  );
  renderBarRows(
    trendChart,
    analytics.trends,
    Math.max(...analytics.trends.map((item) => item.amountMinor), 1),
    (entry) => formatMoney(entry.amountMinor),
    (entry) => entry.date,
  );
}

export function renderRecurringRules(state, pendingDeleteId = null) {
  const container = document.querySelector("#recurring-list");
  if (state.recurringRules.length === 0) {
    container.innerHTML = emptyState("No recurring rules", "Add a rule for regular costs such as rent or subscriptions.");
    return;
  }
  const members = new Map(state.group.members.map((member) => [member.id, member.name]));
  container.innerHTML = `<ul class="recurring-list">${state.recurringRules.map((rule) => {
    const frequency = `Every ${rule.interval === 1 ? "" : `${rule.interval} `}${rule.unit}${rule.interval === 1 ? "" : "s"}`;
    const payer = members.get(rule.paidBy) ?? "Unknown person";
    const deleting = pendingDeleteId === rule.id;
    return `<li class="recurring-row">
      <div class="recurring-main">
        <strong>${escapeHTML(rule.description)}</strong>
        <span>${formatMoney(expenseAmountToMinor(rule))} · ${escapeHTML(rule.category)} · ${escapeHTML(payer)} pays</span>
        <span>${escapeHTML(frequency)} · next ${escapeHTML(rule.nextDueDate)} · ${rule.paused ? "Paused" : "Active"}</span>
      </div>
      <div class="recurring-actions">
        ${deleting
          ? `<span>Delete rule? Existing expenses stay.</span><button class="small-action danger" type="button" data-recurring-action="confirm-delete" data-id="${escapeHTML(rule.id)}">Confirm</button><button class="small-action" type="button" data-recurring-action="cancel-delete" data-id="${escapeHTML(rule.id)}">Keep</button>`
          : `<button class="small-action" type="button" data-recurring-action="edit" data-id="${escapeHTML(rule.id)}">Edit</button>
            <button class="small-action" type="button" data-recurring-action="${rule.paused ? "resume" : "pause"}" data-id="${escapeHTML(rule.id)}">${rule.paused ? "Resume" : "Pause"}</button>
            <button class="small-action danger" type="button" data-recurring-action="delete" data-id="${escapeHTML(rule.id)}">Delete rule</button>`}
      </div>
    </li>`;
  }).join("")}</ul>`;
}

function renderGroups(state) {
  const select = document.querySelector("#group-select");
  select.innerHTML = state.groups.map((group) => (
    `<option value="${escapeHTML(group.id)}">${escapeHTML(group.name)}</option>`
  )).join("");
  select.value = state.group.id;
}

export function renderDashboard(state, balances, settlement, pendingDeleteId = null, pendingDeleteRuleId = null) {
  renderGroups(state);
  document.querySelector("#total-spending").textContent = formatMoney(totalSpending(state));
  document.querySelector("#member-count").textContent = String(state.group.members.length);
  document.querySelector("#expense-count").textContent = String(state.expenses.length);
  renderPeople(state, balances);
  renderSettlement(settlement, state);
  renderExpenses(state, pendingDeleteId);
  renderExpenseChoices(state);
  renderRecurringRules(state, pendingDeleteRuleId);
  renderAnalytics(state);
}

function renderCategorySelect(select, selectedValue = "Other") {
  select.innerHTML = EXPENSE_CATEGORIES.map((category) => (
    `<option value="${escapeHTML(category)}">${escapeHTML(category)}</option>`
  )).join("");
  select.value = EXPENSE_CATEGORIES.includes(selectedValue) ? selectedValue : "Other";
}

function renderSplitAllocationFields(state, selectedSplit, method, allocationValues, prefix) {
  const container = document.querySelector(`#${prefix === "recurring" ? "recurring-" : ""}split-allocations`);
  if (!container || method === "equal" || selectedSplit.length === 0) {
    if (container) container.innerHTML = "";
    return;
  }
  const labels = {
    exact: "Amount",
    percentage: "Percentage",
    shares: "Shares",
  };
  const suffix = method === "percentage" ? "%" : method === "shares" ? "shares" : "";
  const defaults = method === "exact" && allocationValues.size === 0
    ? (() => {
      try {
        const amount = parseAmountToMinor(document.querySelector(`#${prefix === "recurring" ? "recurring" : "expense"}-amount`).value);
        return new Map(splitEqually(amount, selectedSplit).map((share) => [share.memberId, (share.amountMinor / 100).toFixed(2)]));
      } catch {
        return new Map();
      }
    })()
    : method === "percentage" && allocationValues.size === 0
      ? new Map(splitEqually(10000, selectedSplit).map((share) => [share.memberId, (share.amountMinor / 100).toFixed(2)]))
      : new Map(selectedSplit.map((id) => [id, "1"]));
  const memberNames = new Map(state.group.members.map((member) => [member.id, member.name]));
  container.innerHTML = `<div class="allocation-heading"><span>${labels[method]} for each person</span>${suffix ? `<span>${suffix}</span>` : ""}</div>
    ${selectedSplit.map((memberId) => `<label class="allocation-row">
      <span>${escapeHTML(memberNames.get(memberId) ?? "Unknown person")}</span>
      <span class="allocation-input">${method === "exact" ? "₹" : ""}<input type="text" inputmode="decimal" data-split-allocation="${escapeHTML(memberId)}" value="${escapeHTML(allocationValues.get(memberId) ?? defaults.get(memberId) ?? "")}" aria-label="${labels[method]} for ${escapeHTML(memberNames.get(memberId) ?? "participant")}">${suffix ? `<span>${suffix}</span>` : ""}</span>
    </label>`).join("")}`;
}

export function renderExpenseChoices(state, selectedSplit = null, splitMethod = null, allocationValues = null, prefix = "expense") {
  const payer = document.querySelector(`#${prefix}-payer`);
  const currentPayer = payer.value;
  payer.innerHTML = `<option value="">Choose a person</option>${state.group.members.map((member) => (
    `<option value="${escapeHTML(member.id)}">${escapeHTML(member.name)}</option>`
  )).join("")}`;
  if (state.group.members.some((member) => member.id === currentPayer)) payer.value = currentPayer;

  const splitContainer = document.querySelector(`#${prefix === "recurring" ? "recurring-" : ""}split-members`);
  const methodSelect = document.querySelector(`#${prefix === "recurring" ? "recurring-" : ""}split-method`);
  const chosen = selectedSplit ?? [...splitContainer.querySelectorAll('input[name="splitBetween"]:checked')].map((input) => input.value);
  const method = splitMethod ?? methodSelect.value ?? "equal";
  const values = allocationValues ?? new Map([...document.querySelectorAll(`#${prefix === "recurring" ? "recurring-" : ""}split-allocations [data-split-allocation]`)]
    .map((input) => [input.dataset.splitAllocation, input.value]));
  if (methodSelect) methodSelect.value = method;
  const categorySelect = document.querySelector(`#${prefix}-category`);
  if (categorySelect && categorySelect.options.length === 0) renderCategorySelect(categorySelect);
  if (state.group.members.length === 0) {
    splitContainer.innerHTML = `<p class="field-hint">Add someone before recording an expense.</p><button class="button button-secondary button-small" type="button" data-open-form="member">Add a person</button>`;
    return;
  }
  splitContainer.innerHTML = state.group.members.map((member) => {
    const checked = chosen.includes(member.id) ? "checked" : "";
    return `<label class="check-option"><input type="checkbox" name="splitBetween" value="${escapeHTML(member.id)}" ${checked}><span>${escapeHTML(member.name)}</span></label>`;
  }).join("");
  renderSplitAllocationFields(state, chosen, method, values, prefix);
}

export function setNotice(message, kind = "info") {
  const notice = document.querySelector("#app-notice");
  notice.textContent = message;
  notice.dataset.kind = kind;
  notice.hidden = !message;
}

export function clearExpenseErrors() {
  document.querySelector("#expense-form-error").textContent = "";
  document.querySelectorAll("#expense-form [data-error-for]").forEach((element) => { element.textContent = ""; });
  document.querySelectorAll("#expense-form [name]").forEach((element) => element.setAttribute("aria-invalid", "false"));
  document.querySelectorAll("#expense-form [data-split-allocation]").forEach((element) => element.setAttribute("aria-invalid", "false"));
}

export function showExpenseErrors(errors) {
  for (const [field, message] of Object.entries(errors)) {
    const target = document.querySelector(`#expense-form [data-error-for="${field}"]`);
    if (target) target.textContent = message;
    const control = document.querySelector(`#expense-form [name="${field}"]`);
    if (control) control.setAttribute("aria-invalid", "true");
  }
  if (errors.splitBetween) document.querySelector("#split-members input")?.setAttribute("aria-invalid", "true");
  if (errors.split) document.querySelectorAll("#split-allocations [data-split-allocation]").forEach((element) => element.setAttribute("aria-invalid", "true"));
  if (errors.form) document.querySelector("#expense-form-error").textContent = errors.form;
  const firstErrorField = Object.keys(errors).find((field) => field !== "form");
  if (firstErrorField === "split") {
    document.querySelector("#split-allocations [data-split-allocation]")?.focus();
  } else if (firstErrorField === "splitBetween") {
    document.querySelector("#split-members input")?.focus();
  } else if (firstErrorField) {
    document.querySelector(`#expense-form [name="${firstErrorField}"]`)?.focus();
  }
}
import { calculateExpenseShares, expenseAmountToMinor, totalSpending, splitEqually } from "./calculations.js";
import { calculateAnalytics } from "./analytics.js";
import { EXPENSE_CATEGORIES, parseAmountToMinor } from "./validation.js";

