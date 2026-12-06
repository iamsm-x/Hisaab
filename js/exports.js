import { calculateExpenseShares, expenseAmountToMinor } from "./calculations.js";
import { calculateAnalytics } from "./analytics.js";
import { formatMoney } from "./ui.js";

function csvCell(value) {
  return `"${String(value ?? "").replaceAll('"', '""')}"`;
}

function splitLabel(method) {
  return ({ equal: "Equal", exact: "Exact amount", percentage: "Percentage", shares: "Share based" })[method] ?? "Equal";
}

function moneyText(amountMinor) {
  return formatMoney(amountMinor);
}

export function createExpenseCsv(state) {
  const memberNames = new Map(state.group.members.map((member) => [member.id, member.name]));
  const header = [
    "Expense description",
    "Category",
    "Date",
    "Total amount",
    "Paid by",
    "Participants sharing",
    "Split method",
    "Individual participant amounts",
  ];
  const rows = state.expenses.map((expense) => {
    const shares = calculateExpenseShares(expense)
      .map((share) => `${memberNames.get(share.memberId) ?? "Unknown person"}: ${moneyText(share.amountMinor)}`)
      .join("; ");
    return [
      expense.description,
      expense.category,
      expense.expenseDate,
      moneyText(expenseAmountToMinor(expense)),
      memberNames.get(expense.paidBy) ?? "Unknown person",
      expense.splitBetween.map((id) => memberNames.get(id) ?? "Unknown person").join("; "),
      splitLabel(expense.split?.method ?? "equal"),
      shares,
    ];
  });
  return `\uFEFF${[header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n")}`;
}

function pdfSafeText(value) {
  return String(value ?? "")
    .replaceAll("₹", "INR ")
    .normalize("NFKD")
    .replace(/[^\x20-\x7e]/g, "?")
    .replaceAll("\\", "\\\\")
    .replaceAll("(", "\\(")
    .replaceAll(")", "\\)");
}

function wrapText(value, width = 88) {
  const words = String(value).split(/\s+/);
  const lines = [];
  let line = "";
  for (const word of words) {
    if (line && `${line} ${word}`.length > width) {
      lines.push(line);
      line = word;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [""];
}

function makePdf(lines) {
  const pages = [];
  for (let index = 0; index < lines.length; index += 48) pages.push(lines.slice(index, index + 48));
  if (pages.length === 0) pages.push(["No expenses recorded."]);
  const objects = [];
  const pageRefs = [];
  objects.push("<< /Type /Catalog /Pages 2 0 R >>");
  objects.push("");
  objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>");
  pages.forEach((page, index) => {
    const pageObject = 4 + index * 2;
    const streamObject = pageObject + 1;
    pageRefs.push(`${pageObject} 0 R`);
    const commands = ["BT", "/F1 10 Tf", "48 790 Td", "14 TL"];
    page.forEach((line, lineIndex) => {
      if (lineIndex > 0) commands.push("T*");
      commands.push(`(${pdfSafeText(line)}) Tj`);
    });
    commands.push("ET");
    const stream = commands.join("\n");
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${streamObject} 0 R >>`);
    objects.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  });
  objects[1] = `<< /Type /Pages /Kids [${pageRefs.join(" ")}] /Count ${pages.length} >>`;

  let document = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets.push(document.length);
    document += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xrefOffset = document.length;
  document += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets.slice(1)) document += `${String(offset).padStart(10, "0")} 00000 n \n`;
  document += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  return new TextEncoder().encode(document);
}

export function createExpensePdf(state, balances, generatedAt = new Date()) {
  const analytics = calculateAnalytics(state);
  const names = new Map(state.group.members.map((member) => [member.id, member.name]));
  const lines = [
    "HISAAB GROUP EXPENSE REPORT",
    `Group: ${state.group.name}`,
    `Generated: ${generatedAt.toLocaleDateString("en-IN")}`,
    `Total expenditure: ${moneyText(analytics.totalMinor)}`,
    `Number of expenses: ${analytics.expenseCount}`,
    "",
    "PARTICIPANT BALANCES",
    ...state.group.members.map((member) => (
      `${member.name}: ${moneyText(balances.get(member.id) ?? 0)}`
    )),
    "",
    "CATEGORY SUMMARY",
    ...(analytics.categoryBreakdown.length
      ? analytics.categoryBreakdown.map((item) => `${item.name}: ${moneyText(item.amountMinor)} (${item.percentage}%)`)
      : ["No category spending recorded."]),
    "",
    "EXPENSE HISTORY",
  ];
  if (state.expenses.length === 0) lines.push("No expenses recorded.");
  for (const expense of [...state.expenses].sort((a, b) => a.expenseDate.localeCompare(b.expenseDate))) {
    const shares = calculateExpenseShares(expense)
      .map((share) => `${names.get(share.memberId) ?? "Unknown"} ${moneyText(share.amountMinor)}`)
      .join(", ");
    lines.push(...wrapText(
      `${expense.expenseDate} | ${expense.description} | ${expense.category} | ${moneyText(expenseAmountToMinor(expense))} | paid by ${names.get(expense.paidBy) ?? "Unknown"} | shares: ${shares}`,
    ));
  }
  return makePdf(lines);
}

export function downloadFile(filename, contents, type) {
  const blob = new Blob([contents], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.hidden = true;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function reportFilename(groupName, extension, date = new Date()) {
  const safeName = String(groupName).normalize("NFKD").replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-|-$/g, "").toLowerCase() || "hisaab";
  return `${safeName}-expenses-${date.toISOString().slice(0, 10)}.${extension}`;
}
