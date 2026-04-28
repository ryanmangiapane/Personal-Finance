from datetime import date
from flask import Blueprint, request, jsonify, abort
from ..extensions import db
from ..models import Category, Transaction, Setting
from ..services.finance import summary, parse_period_args, period_window
import json

bp = Blueprint("api", __name__)


# ---------- Summary ----------
@bp.get("/summary")
def get_summary():
    period, anchor = parse_period_args(request.args.get("period"), request.args.get("date"))
    return jsonify(summary(period, anchor))


# ---------- Revenue breakdown (gross -> deductions -> net) ----------
@bp.get("/revenue-breakdown")
def revenue_breakdown():
    period, _anchor = parse_period_args(request.args.get("period"), request.args.get("date"))
    s = Setting.query.get("revenue_breakdown")
    if not s or not s.value:
        return jsonify(None)
    data = json.loads(s.value)
    factor = _annual_to_period_factor(period)

    deductions = [
        {"name": d["name"], "annual": d["amount"], "amount": round(d["amount"] * factor, 2)}
        for d in data.get("deductions_annual", [])
    ]
    gross = round(data["gross_annual"] * factor, 2)
    net = round(data["net_annual"] * factor, 2)
    deduction_total = round(sum(d["amount"] for d in deductions), 2)

    return jsonify({
        "period": period,
        "gross": gross,
        "gross_annual": data["gross_annual"],
        "deductions": deductions,
        "deductions_total": deduction_total,
        "net": net,
        "net_annual": data["net_annual"],
        "effective_take_home_pct": (net / gross * 100) if gross else 0,
    })


def _annual_to_period_factor(period: str) -> float:
    if period == "annual":
        return 1.0
    if period == "monthly":
        return 1.0 / 12.0
    if period == "weekly":
        return 1.0 / (365.25 / 7.0)
    if period == "daily":
        return 1.0 / 365.25
    return 1.0 / 12.0


# ---------- Categories ----------
@bp.get("/categories")
def list_categories():
    q = Category.query
    kind = request.args.get("kind")
    if kind:
        q = q.filter_by(kind=kind)
    include_archived = request.args.get("include_archived") == "1"
    if not include_archived:
        q = q.filter_by(archived=False)
    cats = q.order_by(Category.kind, Category.sort_order).all()
    return jsonify([c.to_dict() for c in cats])


@bp.post("/categories")
def create_category():
    data = request.get_json(force=True) or {}
    name = (data.get("name") or "").strip()
    kind = data.get("kind")
    if not name or kind not in ("revenue", "cost"):
        abort(400, "name and kind (revenue|cost) required")
    cadence = data.get("cadence", "monthly")
    if cadence not in ("monthly", "weekly", "annual", "one_time"):
        abort(400, "invalid cadence")
    due_on = _parse_date(data.get("due_on"))
    c = Category(
        name=name,
        kind=kind,
        cadence=cadence,
        projected_amount=float(data.get("projected_amount") or 0),
        due_on=due_on,
        group_tag=(data.get("group_tag") or None),
    )
    db.session.add(c)
    db.session.commit()
    return jsonify(c.to_dict()), 201


@bp.patch("/categories/<int:cat_id>")
def update_category(cat_id):
    c = Category.query.get_or_404(cat_id)
    data = request.get_json(force=True) or {}
    if "name" in data and data["name"]:
        c.name = data["name"].strip()
    if "cadence" in data and data["cadence"] in ("monthly", "weekly", "annual", "one_time"):
        c.cadence = data["cadence"]
    if "projected_amount" in data:
        c.projected_amount = float(data["projected_amount"] or 0)
    if "due_on" in data:
        c.due_on = _parse_date(data["due_on"])
    if "group_tag" in data:
        c.group_tag = data["group_tag"] or None
    if "archived" in data:
        c.archived = bool(data["archived"])
    db.session.commit()
    return jsonify(c.to_dict())


@bp.delete("/categories/<int:cat_id>")
def delete_category(cat_id):
    c = Category.query.get_or_404(cat_id)
    db.session.delete(c)
    db.session.commit()
    return "", 204


# ---------- Transactions ----------
@bp.get("/transactions")
def list_transactions():
    q = Transaction.query
    if cat := request.args.get("category_id"):
        q = q.filter_by(category_id=int(cat))
    if frm := _parse_date(request.args.get("from")):
        q = q.filter(Transaction.occurred_on >= frm)
    if to := _parse_date(request.args.get("to")):
        q = q.filter(Transaction.occurred_on <= to)
    txs = q.order_by(Transaction.occurred_on.desc(), Transaction.id.desc()).limit(500).all()
    return jsonify([t.to_dict() for t in txs])


@bp.post("/transactions")
def create_transaction():
    data = request.get_json(force=True) or {}
    cat_id = data.get("category_id")
    if not cat_id:
        abort(400, "category_id required")
    cat = Category.query.get_or_404(int(cat_id))
    amount = float(data.get("amount") or 0)
    if amount <= 0:
        abort(400, "amount must be > 0")
    occurred_on = _parse_date(data.get("occurred_on")) or date.today()
    t = Transaction(
        category_id=cat.id,
        amount=amount,
        occurred_on=occurred_on,
        note=(data.get("note") or None),
    )
    db.session.add(t)
    db.session.commit()
    return jsonify(t.to_dict()), 201


@bp.patch("/transactions/<int:tx_id>")
def update_transaction(tx_id):
    t = Transaction.query.get_or_404(tx_id)
    data = request.get_json(force=True) or {}
    if "amount" in data:
        t.amount = float(data["amount"])
    if "occurred_on" in data:
        t.occurred_on = _parse_date(data["occurred_on"]) or t.occurred_on
    if "note" in data:
        t.note = data["note"] or None
    if "category_id" in data:
        t.category_id = int(data["category_id"])
    db.session.commit()
    return jsonify(t.to_dict())


@bp.delete("/transactions/<int:tx_id>")
def delete_transaction(tx_id):
    t = Transaction.query.get_or_404(tx_id)
    db.session.delete(t)
    db.session.commit()
    return "", 204


# ---------- Quick actual (sets actual for current period via synthetic transaction) ----------
@bp.post("/categories/<int:cat_id>/quick-actual")
def quick_actual(cat_id):
    """Replace any existing transactions in [start,end] with a single synthetic one summing to `amount`."""
    cat = Category.query.get_or_404(cat_id)
    data = request.get_json(force=True) or {}
    period, anchor = parse_period_args(data.get("period"), data.get("date"))
    start, end = period_window(period, anchor)
    amount = float(data.get("amount") or 0)

    # delete existing tx in window for this category
    Transaction.query.filter(
        Transaction.category_id == cat.id,
        Transaction.occurred_on >= start,
        Transaction.occurred_on <= end,
    ).delete(synchronize_session=False)

    if amount > 0:
        t = Transaction(
            category_id=cat.id,
            amount=amount,
            occurred_on=end,
            note=f"Quick-edit actual ({period})",
        )
        db.session.add(t)
    db.session.commit()
    return jsonify({"ok": True})


def _parse_date(s):
    if not s:
        return None
    try:
        return date.fromisoformat(s)
    except (ValueError, TypeError):
        return None
