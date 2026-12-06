# HISAAB — Product Requirements Document

**Program:** Ascent Labs Web Development Internship — Level 2, Task 1  
**Source:** Internship brochure, page 8 (HISAAB) and page 13 (submission requirements).

## 1. Product overview
HISAAB is a browser-based expense splitter for a small group. Users add people, record expenses with the payer and amount, and receive a settlement plan showing who owes whom. The plan must settle balances using the fewest transactions. Data must survive a browser refresh through `localStorage`.

## 2. Problem
Groups sharing trip, hostel, meal, or household costs often lose track of who paid and who owes money. HISAAB records the expenses and calculates a clear settlement plan.

## 3. Goals
### Required
- Create and switch between multiple groups.
- Record expenses, including who paid and how much.
- Calculate who owes whom and minimize settlement transactions.
- Save data in browser `localStorage`.
- Edit and delete expenses.
- Recalculate balances after every expense change.

### Additional group capability
- Create and switch between separate groups (for example, a trip group and a flat group), each with isolated participants, expenses, and recurring rules.

## 4. Scope
**Core:** multiple groups, participants, expense CRUD, equal, exact amount, percentage, and share-weight splits, net balances, minimum-transfer settlement, local persistence, validation, responsive UI.
**Not required:** accounts/authentication, cloud sync, payment processing, UPI integration, bank connections, backend, or receipt scanning.

**Additional implemented capabilities:** categorized, dated expenses; filtered group analytics; CSV and PDF exports; and browser-side recurring expense rules. Recurring rules generate ordinary dated expenses and do not record repayment status.

## 5. Target users
Friends, hostel roommates, trip companions, and small groups sharing costs.

## 6. Functional requirements

| ID | Requirement | Priority |
|---|---|---|
| FR-01 | Add a participant by name. | Must |
| FR-02 | Reject blank participant names. | Must |
| FR-03 | Add an expense with description and positive amount. | Must |
| FR-04 | Select who paid. | Must |
| FR-05 | Select who shares the expense. | Must |
| FR-06 | Calculate each selected participant's share. | Must |
| FR-07 | Calculate each participant's net balance. | Must |
| FR-08 | Show explicit payer-to-recipient settlement transfers. | Must |
| FR-09 | Minimize the number of transfers. | Must |
| FR-10 | Edit an expense. | Must |
| FR-11 | Delete an expense. | Must |
| FR-12 | Persist members and expenses in `localStorage`. | Must |
| FR-13 | Restore saved data after refresh/reopening. | Must |
| FR-14 | Recalculate after add/edit/delete. | Must |
| FR-15 | Provide validation and empty/error states. | Should |
| FR-16 | Create and switch between multiple isolated groups. | Must |
| FR-17 | Split by exact amount, percentage, or share weight, with paise-accurate allocation. | Must |
| FR-18 | Store an expense category and purchase date. | Must |
| FR-19 | Filter analytics by date and category and show spending summaries and trends. | Must |
| FR-20 | Export expense details as CSV and group reports as PDF. | Must |
| FR-21 | Manage recurring templates and generate due expenses without duplicates. | Must |

## 7. User stories
- As a user, I can add friends so the group is represented.
- As a user, I can record an expense and its payer.
- As a user, I can select who shares an expense.
- As a user, I can see who owes money and who should receive it.
- As a user, I can settle the group with as few transfers as possible.
- As a user, I can correct or remove an expense.
- As a user, my records remain after refresh.

## 8. Business rules
### Expense splitting
Each expense supports an equal, exact amount, percentage, or share-weight allocation among the selected participants.
- Exact participant amounts must sum to the expense total.
- Percentages must sum to 100%.
- Weighted shares and percentages use deterministic largest-remainder allocation to assign every paise.
- Credit the payer for the full amount paid.
- Charge each selected participant their share, including the payer if selected.
- If the payer is not selected as a participant in the split, the payer is still credited and the selected participants are charged.

Represent currency internally as integer paise to avoid floating-point errors. Distribute remainder paise deterministically so allocated shares sum exactly to the expense total. Display INR (₹).

### Net balance
`net balance = total amount paid - total assigned shares`
- Positive: participant should receive money.
- Negative: participant owes money.
- Zero: settled.
- The sum of all participant balances must always equal zero.

### Minimum-transfer settlement
A greedy debtor/creditor matcher can produce a valid plan but is not guaranteed to be globally minimum. To meet the “fewest transactions” requirement accurately, use an exact subset/backtracking approach for small groups:
1. Convert balances to integer paise and remove zero balances.
2. Partition participants into the maximum number of disjoint zero-sum subsets.
3. A zero-sum subset of `k` people can be settled in `k - 1` transfers.
4. Match debtors and creditors within each subset until all balances are zero.
Document the algorithm and its practical group-size limitation. Do not describe a greedy-only solution as mathematically minimum.

## 9. Suggested data model
```js
{
  version: 4,
  activeGroupId: "group-id",
  groups: [{
    id: "group-id",
    name: "Weekend Trip",
    members: [{ id: "member-id", name: "Aarav" }],
    expenses: [{
      id: "expense-id",
      description: "Dinner",
      amount: 2400.00,
      paidBy: "member-id",
      splitBetween: ["member-id"],
      split: { method: "equal", allocations: [] },
      category: "Food",
      expenseDate: "2026-12-02",
      createdAt: "ISO-8601",
      updatedAt: "ISO-8601"
    }],
    recurringRules: []
  }]
}
```
`amount` stores the expense amount as decimal rupees. Convert it to integer paise for splitting and balance calculations. Use stable unique IDs.

Recurring rules are templates kept apart from `expenses`. Generated expense records include a rule ID and occurrence date, which together prevent duplicate generation when the app is refreshed.

## 10. Non-functional requirements
- Use `localStorage` for core persistence; no backend is needed.
- Invalid data must not corrupt saved state.
- Balances must remain mathematically consistent.
- Interface must be usable on mobile and desktop.
- Use semantic HTML, labelled inputs, keyboard-operable controls, and visible focus states.
- Keep UI, storage, calculations, and settlement logic separate.

## 11. Acceptance criteria
- [ ] Add at least two participants.
- [ ] Record an expense with description, amount, payer, and split participants.
- [ ] Calculate equal shares accurately, including remainder paise.
- [ ] Show correct net balances.
- [ ] Produce a valid minimum-transfer plan for supported group sizes.
- [ ] Edit and delete expenses and recalculate.
- [ ] Refresh restores data from `localStorage`.
- [ ] Reject invalid amounts and missing required fields.
- [ ] Show useful empty and all-settled states.
- [ ] Publish a live URL and public code repository.
- [ ] Explain the data model, persistence, calculations, and settlement algorithm in a walkthrough.

## 12. Test scenarios
| Scenario | Expected result |
|---|---|
| Split ₹900 among 3 people | Each is charged ₹300 |
| Split amount leaves fractional paise | Shares sum exactly to original amount |
| Payer is included in split | Paid amount is offset by payer's share |
| Payer is not included in split | Selected participants owe their shares to payer |
| Edit/delete expense | Balances and settlement recalculate |
| Refresh page | Saved members and expenses return |
| All balances are zero | Show everyone is settled |
| Several debtors and creditors | Transfers clear all balances with minimum count |

## 13. Suggested build order
1. Participant management.
2. Expense form and validation.
3. Equal-share and balance calculation functions.
4. Minimum-transfer settlement algorithm and tests.
5. Edit/delete.
6. `localStorage` save/restore.
7. Responsive UI and error/empty states.
8. Deploy and prepare walkthrough.

## 14. Ascent Labs submission
For the task, submit a live deployed link and public code repository, write a short reflection on what was built/broke/what would change, and attend a brief code walkthrough. The brochure does not prescribe a hosting provider or a specific UI design.
