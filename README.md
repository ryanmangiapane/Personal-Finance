# Ledger — Personal Finance

A local-first personal finance dashboard. Flask + SQLite + vanilla JS. No accounts, no cloud, no telemetry — your data stays on your machine.

Three tabs: **Profit**, **Revenue**, **Costs**. Global period selector (Daily / Weekly / Monthly / Annual). Auto-seeds from a spreadsheet so you can iterate quickly, then log actuals as you go.

## Quick start

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python run.py
```

Open <http://127.0.0.1:5001>.

> Port 5000 is used by macOS AirPlay Receiver, so this app binds to **5001**.

On first launch, the app reads `personal_budget.example.xlsx` (sample data, fictional) and creates `instance/finance.db`. Edit categories and log transactions in the UI; the spreadsheet is only used for the initial seed.

## Using your own data

The example file is meant to be safe to commit and share. To use real numbers, drop a file named `personal_budget.xlsx` next to `run.py`. It is **gitignored by default** so you cannot accidentally commit it.

```bash
# delete the existing DB to force a re-seed from your file
rm instance/finance.db
python run.py
```

Schema (matches what the seeder expects):

- Sheet **`Revenue`** — columns: `Item`, `Annual`. Must include a row named `Gross Pay`. Every other row is treated as a deduction (taxes, retirement, insurance, etc.). Net Pay is computed as `Gross − Σ deductions` and stored as a single revenue category; the breakdown is shown on the Revenue tab.
- Sheet **`Costs`** — columns: `Item`, `Monthly`. Each row becomes a monthly cost category.

You can also point the app at any path via env var:

```bash
LEDGER_XLSX_PATH=/path/to/your/file.xlsx python run.py
```

## Regenerating the example file

```bash
python scripts/generate_example_xlsx.py
```

## What is and isn't committed

| Path | Committed? | Why |
| --- | --- | --- |
| `app/`, `run.py`, `requirements.txt` | yes | source code |
| `personal_budget.example.xlsx` | yes | fictional sample data |
| `personal_budget.xlsx` | **no** (gitignored) | your private financial data |
| `instance/finance.db` | **no** (gitignored) | your live database |
| `.venv/` | no | local virtual environment |

## Architecture

- App factory in `app/__init__.py`; blueprints `main` (templates) and `api` (JSON).
- `app/services/finance.py` — period normalization. Categories store amounts in their native cadence (annual / monthly / weekly / one-time); period views convert via exact match when possible, otherwise via annualized ratios.
- `app/seeder.py` — idempotent xlsx seeder. Runs once; sets a `Setting['seeded']=1` flag.
- `app/static/js/{profit,revenue,costs}.js` — one tab module each, all sharing `app.js` (state, API helper, formatters) and `charts.js` (Chart.js wrappers).
- Single source of truth for the dark fintech theme: CSS custom properties in `app/static/css/app.css`.

## Configuration

| Env var | Default | Purpose |
| --- | --- | --- |
| `LEDGER_XLSX_PATH` | `personal_budget.xlsx` then `personal_budget.example.xlsx` | path to seed spreadsheet |
| `SECRET_KEY` | `dev-only-not-for-production` | Flask session key — set this if you ever expose the app |

## License

MIT — do whatever you want.
