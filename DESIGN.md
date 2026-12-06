# HISAAB — Design Document

**Program:** Ascent Labs Web Development Internship — Level 2, Task 1

> The brochure defines the required functionality, not a visual style. The layouts and visual choices below are implementation recommendations.

## 1. Design direction
Build a focused utility interface. Users should quickly understand:
1. Who is in the group?
2. What expenses have been recorded?
3. Who pays whom, and how much?

Prioritize legibility and clear financial information over decoration.

## 2. Information architecture
Use a dashboard scoped to the currently selected group:
- **Groups:** create and switch between separate groups from the header.
- **Overview:** active group's summary and totals.
- **People:** participants and balances.
- **Expenses:** expense history and edit/delete actions.
- **Add expense:** expense entry form.
- **Settle up:** calculated transfer instructions.
- **Spending analytics:** date and category filters, group metrics, category and participant bars, and daily, weekly, or monthly trends.
- **Recurring expenses:** separate templates with active, paused, and next due information.
- **Exports:** CSV expense history and a PDF summary with balances, categories, and expenses.

Multiple group switching belongs only to the optional level-up version.

## 3. Dashboard wireframe
```text
┌──────────────────────────────────────────────────────────────┐
│ HISAAB                                         Weekend Trip   │
├──────────────────────────────────────────────────────────────┤
│ Total spending          People           Expenses            │
│ ₹ 8,450.00              4                7                   │
├───────────────────────────────┬──────────────────────────────┤
│ PEOPLE & BALANCES             │ SETTLE UP                    │
│ Aarav       +₹ 1,200          │ Riya pays Aarav ₹ 700        │
│ Riya        -₹   700          │ Kabir pays Aarav ₹ 500       │
│ Kabir       -₹   500          │                              │
├───────────────────────────────┴──────────────────────────────┤
│ RECENT EXPENSES                              [+ Add expense]  │
│ Dinner     Aarav paid    ₹ 2,000              Edit  Delete    │
│ Cab        Riya paid     ₹   800              Edit  Delete    │
└──────────────────────────────────────────────────────────────┘
```
All values above are illustrative, not fixed product content.

## 4. Components
### Header and groups
Show the HISAAB name, a group selector, a create-group action, and the theme toggle. Switching groups updates every dashboard section to that group's data.

### Summary
Recommended metrics: total spending, participant count, expense count, and optionally the current user's balance if a “you” participant has been explicitly selected.

### People and balances
Each row shows participant name, net amount, and a text status: “Gets back”, “Owes”, or “Settled”. Do not rely on color alone.

### Expense list
Each row shows description, amount, payer, split participant names/count, Edit, and Delete. Newest-first is a sensible default.

### Add/edit expense form
Fields:
- Description.
- Amount in ₹.
- Paid by (participant selector).
- Split between (multi-select participant list).

Actions: Save and Cancel. Reuse the form for editing, prefilled with existing values.

Validation:
- Description is required.
- Amount must be positive and valid.
- Payer must be selected.
- At least one split participant must be selected.
- Selected IDs must belong to the current group.

### Settle-up panel
Show explicit instructions such as “Riya pays Aarav ₹700”, number of transfers, and an all-settled state. Render the result of the settlement engine; do not calculate separate UI-only values.

### Analytics and recurring rules
Render charts from saved expense records, not mock values. Always show the date and category filters and a useful no-results state. Treat recurring rules as templates and label them separately from generated expense history. Pausing a rule must not change existing expense records or balances.

### Expense exports
Provide distinct CSV and PDF actions. Both formats use current saved data and consistent INR formatting. Export empty groups with an explicit empty-history message rather than failing.

## 5. User flows
### Add participants
Open app → add participant name → validate → show participant in list.

### Add expense
Select Add expense → enter description and amount → choose payer → choose split participants → save → show expense → recalculate balances and settlement → persist state.

### Edit expense
Select Edit → show prefilled form → update fields → save existing record (do not duplicate it) → recalculate.

### Delete expense
Select Delete → confirm → remove record → recalculate → persist.

### Settle up
Calculate net balances → generate minimum-transfer plan → show payer-to-recipient rows. If every balance is zero, show “Everyone is settled”.

## 6. Visual system (recommendation)
- **Palette:** charcoal/navy text, neutral light surfaces, one blue/teal action accent, green for positive balances, muted red for negative balances.
- **Typography:** clean sans-serif with clear heading/body hierarchy; tabular numerals for currency if available.
- **Spacing:** consistent spacing scale, comfortable whitespace around totals, modest card radius.
- **Motion:** minimal; do not animate financial values in a way that obscures changes.
- **Status:** always pair color with text.

## 7. Responsive behavior
- Desktop: two columns for People and Settle up; expenses below.
- Tablet: collapse to a narrower grid or stacked sections.
- Mobile: one column, full-width forms, touch-friendly controls, no horizontal scrolling.
- Long names/descriptions must wrap or truncate without hiding amounts or actions.

## 8. Empty and error states
- No participants: explain that people must be added before expenses can be recorded.
- No expenses: show “No expenses yet” and an Add expense action.
- Everyone settled: show a clear completion state and no transfer rows.
- Invalid form: show field-level messages and preserve other entered values.
- Storage failure: warn that changes could not be saved; never imply persistence succeeded.

## 9. Accessibility
- Semantic headings, lists, buttons, and forms.
- Visible labels associated with inputs.
- Keyboard-operable actions and visible focus.
- Descriptive action names.
- Text labels for balance status; color is supplementary.
- Announce important errors and save outcomes to assistive technology.

## 10. Design checklist
- [ ] A first-time user can find Add person.
- [ ] Expense form clearly captures description, amount, payer, and split members.
- [ ] Edit/delete actions are visible and understandable.
- [ ] Balances and settlement instructions are easy to scan.
- [ ] Empty and settled states are clear.
- [ ] Mobile and desktop layouts work.
- [ ] All displayed amounts come from application state, not hard-coded mock values.
