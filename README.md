# HISAAB

HISAAB tracks shared group costs, calculates participant balances, and suggests a transfer plan. It is a static browser app built with HTML, CSS, and vanilla JavaScript modules. It has no account, backend, or external runtime dependency.

## Run locally

Serve this folder with any static file server. For example:

```sh
python3 -m http.server 8000
```

Open `http://localhost:8000`. Data is stored per browser and site origin, so it does not sync across devices or different server addresses.

Run the business logic tests with:

```sh
npm test
```

## Features

- Add, edit, and remove participants and expenses. A participant cannot be removed while an expense or recurring rule references them.
- Split each expense equally, by exact amount, percentage, or share weight. Exact amounts must equal the expense total and percentages must equal 100 percent.
- Calculate shares and balances in integer paise. Percentage and share splits use a largest remainder allocation, so every paise is assigned deterministically.
- Filter group analytics by date and category. View totals, average and highest expense, category percentages, participant shares, and daily, weekly, or monthly trends.
- Download a CSV of the expense history or a PDF report with balances, category totals, and expense details.
- Create daily, weekly, or monthly recurring rules, including custom intervals such as every two weeks. Rules generate dated expense records when the app is opened. Generated records are ordinary editable expenses; rules remain separate templates.
- Create and switch between multiple groups from the header. Each group has separate people, expenses, balances, analytics, and recurring rules.
- Switch between remembered light and dark themes. The layout adapts to mobile and desktop.
- View participant balances and a suggested settlement plan. The exact minimum-transfer solver supports up to 14 nonzero balances; larger groups receive a valid plan that is not guaranteed minimal. HISAAB does not track repayment or settlement status.

## Architecture

- `js/app.js` handles events and coordinates update, persistence, and rendering.
- `js/state.js` validates saved state and upgrades older data.
- `js/storage.js` reads and writes localStorage, and preserves malformed data for recovery.
- `js/validation.js` validates expenses, split rules, categories, and amounts.
- `js/calculations.js` computes split shares, balances, and total spending.
- `js/settlement.js` creates the minimum-transfer plan for supported group sizes.
- `js/analytics.js` calculates filtered summaries and trend buckets without DOM dependencies.
- `js/recurrence.js` manages templates, calendar intervals, and idempotent catch-up generation.
- `js/exports.js` builds CSV and PDF files in the browser.
- `js/members.js` and `js/expenses.js` contain participant and expense CRUD.
- `js/groups.js` creates and switches the active group.
- `js/ui.js` renders the dashboard and accessible empty, error, and chart states.

## Amount and split model

Expense totals are stored as decimal rupees in `amount` (for example, `123.45`) and converted to integer paise before arithmetic. A split stores its method and per-participant inputs. Exact split values are decimal rupees; percentages and weights allow up to two decimal places. Equal, percentage, and weighted splits distribute rounding remainder deterministically. Each calculated allocation sums to the expense total.

The standard categories are Food, Transport, Home, Utilities, Shopping, Entertainment, Health, Travel, and Other. Each expense has an explicit local calendar date separate from its creation timestamp.

## Persistence and recurring rules

The app stores version 4 state at `hisaab:data:v4`, containing a list of groups and the active group ID. Each group keeps its own participants, expenses, and recurring rules. Existing v3, v2, and legacy v1 data are migrated into one default group without losing expenses. Old expenses default to equal splits, the Other category, and a date derived from their creation timestamp. The light or dark preference remains in `hisaab:theme`.

Recurring rules are templates with their own frequency and next occurrence index. When the app opens, active rules generate every due occurrence since their saved cursor. Each generated expense stores a rule ID and occurrence date; these form an idempotency key, so refreshing does not duplicate records. The cursor and generated records are saved together. Pausing stops generation; resuming skips dates that fell during the paused period. Deleting a rule leaves its existing generated expenses intact. Since there is no background service, generation happens only when the user opens or resumes the app.

## Limitations

- Browser storage is local to one browser and origin. Clearing site data removes the group.
- PDF uses a built-in standard font. Non-Latin text may be substituted in the PDF; CSV preserves Unicode text.
- Custom categories are not currently configurable; use the provided category list.
- For more than 14 participants with nonzero balances, the settlement result is valid but not guaranteed to use the fewest transfers.

## Deployment

This folder can be hosted on GitHub Pages or another static host. A public repository and deployed URL are not created by this local project.
