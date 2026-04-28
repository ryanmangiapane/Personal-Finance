"""Seed DB from personal_budget.xlsx (idempotent)."""
import os
import json
from flask import current_app
from .extensions import db
from .models import Category, Setting

# Sentinel summary rows we should skip in both sheets
SUMMARY_ROW_PREFIXES = ("Annual ", "Monthly ", "Weekly ", "Daily ")


def _is_summary_row(name: str) -> bool:
    return any(name.startswith(p) for p in SUMMARY_ROW_PREFIXES)


def seed_if_needed():
    seeded = Setting.query.get("seeded")
    if seeded and seeded.value == "1":
        # Backfill: older DBs may not have the breakdown stored
        if not Setting.query.get("revenue_breakdown"):
            _seed_revenue_breakdown_only()
        return

    path = current_app.config["XLSX_SEED_PATH"]
    if not os.path.exists(path):
        _mark_seeded()
        return

    try:
        import openpyxl
    except ImportError:
        _mark_seeded()
        return

    wb = openpyxl.load_workbook(path, data_only=True)
    sort_idx = 0

    # Revenue sheet -> derive Net Pay = Gross - all listed deductions.
    # Store the breakdown so the UI can explain the math.
    if "Revenue" in wb.sheetnames:
        ws = wb["Revenue"]
        rows = list(ws.iter_rows(values_only=True))
        gross = 0.0
        deductions = []  # list of {name, amount} (annual)
        annual_revenue_total = None
        for row in rows[1:]:
            if not row or row[0] is None:
                continue
            name = str(row[0]).strip()
            amount = row[1]
            if not name or amount is None:
                continue
            if name == "Annual Revenue":
                annual_revenue_total = float(amount)
                continue
            if _is_summary_row(name):
                continue
            if name.lower() == "gross pay":
                gross = float(amount)
            else:
                deductions.append({"name": name, "amount": float(amount)})

        net = annual_revenue_total if annual_revenue_total is not None else (gross - sum(d["amount"] for d in deductions))
        if net > 0:
            db.session.add(Category(
                name="Net Pay",
                kind="revenue",
                cadence="annual",
                projected_amount=round(net, 2),
                group_tag="Income",
                sort_order=sort_idx,
            ))
            sort_idx += 1

        # Persist the breakdown as a Setting (annual figures)
        breakdown = {
            "gross_annual": round(gross, 2),
            "deductions_annual": [{"name": d["name"], "amount": round(d["amount"], 2)} for d in deductions],
            "net_annual": round(net, 2),
        }
        _set_setting("revenue_breakdown", json.dumps(breakdown))

    # Costs sheet -> monthly costs (values already amortized to monthly in the sheet)
    if "Costs" in wb.sheetnames:
        ws = wb["Costs"]
        rows = list(ws.iter_rows(values_only=True))
        for row in rows[1:]:
            if not row or row[0] is None:
                continue
            name = str(row[0]).strip()
            amount = row[1]
            if not name or amount is None:
                continue
            if _is_summary_row(name):
                continue
            db.session.add(Category(
                name=name,
                kind="cost",
                cadence="monthly",
                projected_amount=float(amount),
                group_tag="Living Expenses",
                sort_order=sort_idx,
            ))
            sort_idx += 1

    db.session.commit()
    _mark_seeded()


def _set_setting(key: str, value: str):
    s = Setting.query.get(key)
    if not s:
        s = Setting(key=key, value=value)
        db.session.add(s)
    else:
        s.value = value


def _seed_revenue_breakdown_only():
    """Backfill the revenue_breakdown setting from xlsx without re-creating categories."""
    path = current_app.config["XLSX_SEED_PATH"]
    if not os.path.exists(path):
        return
    try:
        import openpyxl
    except ImportError:
        return
    wb = openpyxl.load_workbook(path, data_only=True)
    if "Revenue" not in wb.sheetnames:
        return
    ws = wb["Revenue"]
    rows = list(ws.iter_rows(values_only=True))
    gross = 0.0
    deductions = []
    annual_revenue_total = None
    for row in rows[1:]:
        if not row or row[0] is None:
            continue
        name = str(row[0]).strip()
        amount = row[1]
        if not name or amount is None:
            continue
        if name == "Annual Revenue":
            annual_revenue_total = float(amount)
            continue
        if _is_summary_row(name):
            continue
        if name.lower() == "gross pay":
            gross = float(amount)
        else:
            deductions.append({"name": name, "amount": float(amount)})
    net = annual_revenue_total if annual_revenue_total is not None else (gross - sum(d["amount"] for d in deductions))
    breakdown = {
        "gross_annual": round(gross, 2),
        "deductions_annual": [{"name": d["name"], "amount": round(d["amount"], 2)} for d in deductions],
        "net_annual": round(net, 2),
    }
    _set_setting("revenue_breakdown", json.dumps(breakdown))
    db.session.commit()


def _mark_seeded():
    _set_setting("seeded", "1")
    db.session.commit()
