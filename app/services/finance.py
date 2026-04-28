"""Period math + projected/actual aggregation."""
from datetime import date, timedelta
from calendar import monthrange, isleap
from sqlalchemy import func
from ..extensions import db
from ..models import Category, Transaction


DAYS_PER_YEAR = 365.25
WEEKS_PER_YEAR = 365.25 / 7.0


def _annualized(category: Category) -> float:
    amt = category.projected_amount or 0.0
    cad = category.cadence
    if cad == "monthly":
        return amt * 12.0
    if cad == "weekly":
        return amt * WEEKS_PER_YEAR
    if cad == "annual":
        return amt
    return amt * 12.0  # default monthly


def _classify_window(start: date, end: date) -> str:
    if start == end:
        return "daily"
    days = (end - start).days + 1
    if days == 7 and start.weekday() == 0:
        return "weekly"
    if start.day == 1 and end == start.replace(day=monthrange(start.year, start.month)[1]):
        return "monthly"
    if start == date(start.year, 1, 1) and end == date(start.year, 12, 31):
        return "annual"
    return "custom"


def period_window(period: str, anchor: date) -> tuple[date, date]:
    """Return (start, end_inclusive) for the period containing anchor."""
    if period == "daily":
        return anchor, anchor
    if period == "weekly":
        # Week starts Monday
        start = anchor - timedelta(days=anchor.weekday())
        return start, start + timedelta(days=6)
    if period == "monthly":
        start = anchor.replace(day=1)
        last = monthrange(anchor.year, anchor.month)[1]
        return start, anchor.replace(day=last)
    if period == "annual":
        return date(anchor.year, 1, 1), date(anchor.year, 12, 31)
    raise ValueError(f"Unknown period: {period}")


def shift_period(period: str, anchor: date, direction: int) -> date:
    """Return a new anchor date one period before/after the given anchor."""
    if period == "daily":
        return anchor + timedelta(days=direction)
    if period == "weekly":
        return anchor + timedelta(days=7 * direction)
    if period == "monthly":
        m = anchor.month + direction
        y = anchor.year
        while m < 1:
            m += 12
            y -= 1
        while m > 12:
            m -= 12
            y += 1
        last = monthrange(y, m)[1]
        return date(y, m, min(anchor.day, last))
    if period == "annual":
        return date(anchor.year + direction, anchor.month, anchor.day)
    raise ValueError(period)


def _days_in_window(start: date, end: date) -> int:
    return (end - start).days + 1


def projected_for(category: Category, start: date, end: date) -> float:
    if category.archived:
        return 0.0
    if category.cadence == "one_time":
        if category.due_on and start <= category.due_on <= end:
            return float(category.projected_amount or 0.0)
        return 0.0

    win = _classify_window(start, end)
    amt = category.projected_amount or 0.0
    cad = category.cadence

    # Native match → exact value
    if win == cad:
        return amt
    # Annual <-> Monthly
    if cad == "monthly" and win == "annual":
        return amt * 12.0
    if cad == "annual" and win == "monthly":
        return amt / 12.0
    # Weekly <-> Annual
    if cad == "weekly" and win == "annual":
        return amt * WEEKS_PER_YEAR
    if cad == "annual" and win == "weekly":
        return amt / WEEKS_PER_YEAR
    # Weekly <-> Monthly (avg)
    if cad == "weekly" and win == "monthly":
        return amt * (WEEKS_PER_YEAR / 12.0)
    if cad == "monthly" and win == "weekly":
        return amt / (WEEKS_PER_YEAR / 12.0)
    # Daily windows or custom: derive from annualized
    annual = _annualized(category)
    if win == "daily":
        days_in_year = 366 if isleap(start.year) else 365
        return annual / days_in_year
    # Custom window — pro-rate by days
    return annual * _days_in_window(start, end) / DAYS_PER_YEAR


def actual_for(category: Category, start: date, end: date) -> float:
    total = (
        db.session.query(func.coalesce(func.sum(Transaction.amount), 0.0))
        .filter(
            Transaction.category_id == category.id,
            Transaction.occurred_on >= start,
            Transaction.occurred_on <= end,
        )
        .scalar()
    )
    return float(total or 0.0)


def summary(period: str, anchor: date) -> dict:
    start, end = period_window(period, anchor)
    cats = Category.query.filter_by(archived=False).order_by(Category.kind, Category.sort_order).all()

    revenue_items, cost_items = [], []
    rev_proj = rev_act = cost_proj = cost_act = 0.0

    for c in cats:
        proj = projected_for(c, start, end)
        act = actual_for(c, start, end)
        item = {
            **c.to_dict(),
            "projected": round(proj, 2),
            "actual": round(act, 2),
            "variance": round(act - proj, 2),
        }
        if c.kind == "revenue":
            revenue_items.append(item)
            rev_proj += proj
            rev_act += act
        else:
            cost_items.append(item)
            cost_proj += proj
            cost_act += act

    cost_items.sort(key=lambda x: x["projected"], reverse=True)
    revenue_items.sort(key=lambda x: x["projected"], reverse=True)

    return {
        "period": period,
        "anchor": anchor.isoformat(),
        "start": start.isoformat(),
        "end": end.isoformat(),
        "revenue": {
            "items": revenue_items,
            "projected_total": round(rev_proj, 2),
            "actual_total": round(rev_act, 2),
        },
        "costs": {
            "items": cost_items,
            "projected_total": round(cost_proj, 2),
            "actual_total": round(cost_act, 2),
        },
        "profit": {
            "projected": round(rev_proj - cost_proj, 2),
            "actual": round(rev_act - cost_act, 2),
            "variance": round((rev_act - cost_act) - (rev_proj - cost_proj), 2),
            "projected_margin": (rev_proj - cost_proj) / rev_proj * 100 if rev_proj else 0,
            "actual_margin": (rev_act - cost_act) / rev_act * 100 if rev_act else 0,
        },
    }


def parse_period_args(period_arg: str | None, date_arg: str | None) -> tuple[str, date]:
    period = (period_arg or "monthly").lower()
    if period not in ("daily", "weekly", "monthly", "annual"):
        period = "monthly"
    if date_arg:
        try:
            anchor = date.fromisoformat(date_arg)
        except ValueError:
            anchor = date.today()
    else:
        anchor = date.today()
    return period, anchor
