"""Generate personal_budget.example.xlsx with fictional sample data.

Run from project root:
    python scripts/generate_example_xlsx.py

Produces a spreadsheet matching the seeder's expected schema:
  - "Revenue" sheet: rows of (label, annual_amount). Must include "Gross Pay"
    and any deductions (taxes, retirement contributions, etc.). The seeder
    derives Net Pay = Gross - sum(deductions).
  - "Costs" sheet: rows of (label, monthly_amount).

All numbers below are fictional and chosen to look plausible without
revealing anyone's real financial data.
"""
import os
import openpyxl

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(HERE, "personal_budget.example.xlsx")


def main() -> None:
    wb = openpyxl.Workbook()

    # --- Revenue sheet (annual figures) ---
    rev = wb.active
    rev.title = "Revenue"
    rev.append(["Item", "Annual"])
    revenue_rows = [
        ("Gross Pay",            85000.00),
        ("Federal Tax",          12750.00),
        ("State Tax",             4250.00),
        ("Social Security",       5270.00),
        ("Medicare",              1232.50),
        ("401(k) Contribution",   5100.00),
        ("Health Insurance",      2400.00),
        ("Dental & Vision",        360.00),
    ]
    for name, amt in revenue_rows:
        rev.append([name, amt])

    # --- Costs sheet (monthly figures) ---
    costs = wb.create_sheet("Costs")
    costs.append(["Item", "Monthly"])
    cost_rows = [
        ("Rent",                  1850.00),
        ("Groceries",              450.00),
        ("Electricity",             95.00),
        ("Internet",                70.00),
        ("Mobile Phone",            55.00),
        ("Streaming Services",      45.00),
        ("Gym Membership",          40.00),
        ("Car Insurance",          135.00),
        ("Gasoline",               160.00),
        ("Dining Out",             220.00),
        ("Entertainment",          120.00),
        ("Personal Care",           60.00),
        ("Household Supplies",      40.00),
        ("Misc / Buffer",          150.00),
    ]
    for name, amt in cost_rows:
        costs.append([name, amt])

    wb.save(OUT)
    print(f"Wrote {OUT}")


if __name__ == "__main__":
    main()
