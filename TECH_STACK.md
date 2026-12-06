# HISAAB — Technical Stack and Architecture

**Program:** Ascent Labs Web Development Internship — Level 2, Task 1

## 1. Recommended stack
| Layer | Technology | Purpose |
|---|---|---|
| Structure | HTML5 | Semantic page and forms |
| Styling | CSS3 | Responsive interface |
| Logic | Vanilla JavaScript (ES6+) | Arrays, objects, state, dynamic UI |
| Persistence | Browser `localStorage` | Explicit task requirement |
| Version control | Git + GitHub | Public source repository |
| Deployment | GitHub Pages, Netlify, or Vercel static hosting | Suggested static hosting options |

**Recommendation:** Use HTML, CSS, and vanilla JavaScript for HISAAB. The task does not require React, a backend, or a database. Adding them would increase scope without satisfying an extra core requirement.

## 2. Architecture
```text
User
  ↓
HTML/CSS interface
  ↓
Event handlers
  ↓
Application state + validation
  ↓
Business logic
  ├── Expense share calculation
  ├── Net balance calculation
  ├── Analytics and recurring rules
  ├── CSV and PDF generation
  └── Minimum-transfer settlement
  ↓
Persistence module
  ↓
Browser localStorage
```
Keep calculation logic independent of the DOM. UI renders from one source of truth. After a successful mutation: update state → persist → recalculate → render.

## 3. Suggested project structure
```text
hisaab/
├── index.html
├── README.md
├── .gitignore
├── css/
│   ├── styles.css
│   ├── layout.css
│   └── components.css
└── js/
    ├── app.js
    ├── state.js
    ├── storage.js
    ├── members.js
    ├── expenses.js
    ├── calculations.js
    ├── analytics.js
    ├── recurrence.js
    ├── exports.js
    ├── settlement.js
    ├── validation.js
    └── ui.js
```
This structure is a recommendation; start smaller if appropriate and split modules as the project grows.

## 4. Data model
```js
const initialState = {
  version: 4,
  activeGroupId: "group-id",
  groups: [{
    id: "group-id",
    name: "My Group",
    members: [],
    expenses: [],
    recurringRules: []
  }]
};
```
Participant:
```js
{ id: "member-id", name: "Aarav" }
```
Expense:
```js
{
  id: "expense-id",
  description: "Dinner",
  amount: 2400.00, // Decimal rupees; converted to integer paise for calculations.
  paidBy: "member-id",
  splitBetween: ["member-id"],
  split: {
    method: "equal", // equal | exact | percentage | shares
    allocations: []
  },
  category: "Food",
  expenseDate: "2026-12-02", // Local calendar date of the purchase.
  createdAt: "2026-12-02T10:00:00.000Z",
  updatedAt: "2026-12-02T10:00:00.000Z"
}
```
Persist expense amounts as decimal rupees in the `amount` field. Convert each amount to integer paise before any splitting, balance, or settlement calculation to avoid floating-point rounding errors. Settlement transfer values continue to use integer paise.

Recurring templates live separately in `recurringRules`. They retain a start date, frequency unit and interval, next occurrence index and date, and a paused flag. Generated expenses include a `{ ruleId, occurrenceDate }` key so startup catch-up cannot generate the same occurrence twice.

## 5. localStorage
Use a versioned key:
```js
const STORAGE_KEY = "hisaab:data:v4";
```
Implementation notes:
- Load once when the app starts.
- Validate the stored structure before using it.
- Upgrade v1 `amountMinor`, v2 decimal amount, and v3 single-group records to v4 without dropping group members or expenses. Older expenses receive an equal split, Other category, and a date derived from `createdAt`.
- Store every group's participants, expenses, and recurring rules together; persist the active group ID separately so switching groups cannot mix their calculations.
- Save after every successful mutation, including recurrence generation and its next occurrence cursor.
- Handle storage exceptions and malformed JSON.
- `localStorage` is browser/origin-specific; it does not sync between devices.
- Do not store secrets or sensitive personal information.

## 6. Business logic
### Expense shares
Equal splits divide integer paise evenly and assign remainder paise in selected participant order. Exact splits validate that assigned amounts sum to the total. Percentage and share-weight splits use integer-scaled weights and a largest-remainder allocation, so the complete expense is assigned without floating-point currency arithmetic.

### Net balances
For each expense:
- Add the full amount to the payer's paid total.
- Subtract each selected participant's share.
- `net balance = total paid - total assigned shares`.

Positive means the person should receive money; negative means the person owes; zero means settled.

Invariant:
```text
sum(all participant net balances) === 0
```

### Minimum-transfer settlement
A simple greedy matcher creates a valid settlement but is not guaranteed to minimize transfers globally. The brochure asks for the fewest transactions, so the recommended implementation for small groups is exact:
1. Convert balances to integer paise.
2. Remove zero balances.
3. Partition balances into the maximum number of disjoint zero-sum subsets.
4. A zero-sum subset of `k` participants can be settled in `k - 1` transfers.
5. Within each subset, match debtors and creditors until all balances are zero.

Use exact subset/backtracking logic for a practical small-group size and document its worst-case growth. If a greedy fallback is added for larger groups, explicitly identify it as a fallback and do not claim it is always minimum.

Settlement output:
```js
[
  { from: "debtor-id", to: "creditor-id", amountMinor: 50000 }
]
```
Transfers must be positive, debtors must pay, creditors must receive, and all final balances must be zero.

### Analytics and exports
`analytics.js` filters expenses by local expense date and category, then calculates totals, category proportions, participant shares, and day/week/month buckets. `exports.js` uses the same calculation functions to produce CSV rows and a multi-page browser-generated PDF report.

### Recurring expenses
`recurrence.js` treats a recurring rule as a template, not an expense. When the application opens, it calculates all due dates through the current local date, adds regular expense records with stable occurrence keys, advances each rule cursor, and saves the state. Pausing stops generation; resuming skips missed dates while paused. Existing generated expense records remain after a rule is deleted. There is no background scheduler.

## 7. CRUD operations
Implement:
- `addMember(name)`
- `addExpense(expenseInput)`
- `updateExpense(expenseId, updatedFields)`
- `deleteExpense(expenseId)`

After a successful operation:
1. Update state.
2. Save to `localStorage`.
3. Recalculate balances and settlement.
4. Re-render affected UI.

Editing must update the existing record, preserve its ID and creation timestamp, and update its modification timestamp.

## 8. Validation
- Trim and reject blank names/descriptions.
- Amount must be finite, positive, and convertible to paise.
- Payer must be a current group member.
- At least one split participant must be selected.
- All selected IDs must belong to the group.
- Expense must exist before edit/delete.
- Show field-level errors; avoid relying only on `alert()`.

## 9. Testing
Test calculation functions separately from the UI:
- Two-person and three-person equal splits.
- Exact amount, percentage, and weighted splits, including invalid totals and paise remainders.
- Analytics summaries, filters, and trend buckets.
- CSV quoting and generated PDF structure.
- Daily, weekly, monthly, and custom interval recurrence, catch-up, pause/resume, and duplicate prevention.
- Amounts with remainder paise.
- Payer included and not included in split.
- Multiple expenses with different payers and split lists.
- All-zero balances.
- One debtor/one creditor.
- Several debtors and creditors, including cases where greedy is not optimal.
- Edit/delete recalculation.
- Refresh restore.
- Corrupt JSON and storage failure.
- Empty group and expense list.

For the settlement algorithm, compare small test cases with a brute-force reference. Assert every transfer is positive, only debtors pay, only creditors receive, all balances clear, and transfer count is minimal for supported cases.

## 10. Deployment and submission
1. Push code to a public GitHub repository.
2. Deploy the static app with GitHub Pages, Netlify, or Vercel.
3. Test the live URL in a fresh session.
4. Confirm persistence after refresh on the same browser and origin.
5. Document setup and features in `README.md`.

The brochure requires a live deployed link and public repository, but does not prescribe a hosting platform.

## 11. Walkthrough topics
Be ready to explain:
- Why `localStorage` fits the task and its limitations.
- How arrays/objects represent people and expenses.
- How paise-based splitting avoids rounding errors.
- How net balances are calculated.
- How the minimum-transfer algorithm works and its complexity.
- How edits/deletes trigger recalculation.
- How invalid input and malformed stored data are handled.

## 12. Multiple groups
The app stores a `groups` collection and an `activeGroupId`. Every group owns its participants, expenses, and recurring rules. The header lets users create and switch groups; calculations and exports receive only the active group's data. Version 3 single-group data migrates into one group in the version 4 structure.
