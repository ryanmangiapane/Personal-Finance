from datetime import datetime, date
from .extensions import db


class Category(db.Model):
    __tablename__ = "categories"
    id = db.Column(db.Integer, primary_key=True)
    name = db.Column(db.String(120), nullable=False)
    kind = db.Column(db.String(16), nullable=False)  # 'revenue' | 'cost'
    cadence = db.Column(db.String(16), nullable=False, default="monthly")  # monthly|weekly|annual|one_time
    projected_amount = db.Column(db.Float, nullable=False, default=0.0)  # in native cadence units
    due_on = db.Column(db.Date, nullable=True)  # for one_time
    group_tag = db.Column(db.String(64), nullable=True)  # e.g. "Payroll Deductions"
    sort_order = db.Column(db.Integer, default=0)
    archived = db.Column(db.Boolean, default=False)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    transactions = db.relationship("Transaction", backref="category", cascade="all,delete-orphan")

    def to_dict(self):
        return {
            "id": self.id,
            "name": self.name,
            "kind": self.kind,
            "cadence": self.cadence,
            "projected_amount": self.projected_amount,
            "due_on": self.due_on.isoformat() if self.due_on else None,
            "group_tag": self.group_tag,
            "sort_order": self.sort_order,
            "archived": self.archived,
        }


class Transaction(db.Model):
    __tablename__ = "transactions"
    id = db.Column(db.Integer, primary_key=True)
    category_id = db.Column(db.Integer, db.ForeignKey("categories.id"), nullable=False)
    occurred_on = db.Column(db.Date, nullable=False, default=date.today)
    amount = db.Column(db.Float, nullable=False)  # always positive; sign implied by category.kind
    note = db.Column(db.String(255), nullable=True)
    created_at = db.Column(db.DateTime, default=datetime.utcnow)

    def to_dict(self):
        return {
            "id": self.id,
            "category_id": self.category_id,
            "category_name": self.category.name if self.category else None,
            "category_kind": self.category.kind if self.category else None,
            "occurred_on": self.occurred_on.isoformat(),
            "amount": self.amount,
            "note": self.note,
        }


class Setting(db.Model):
    __tablename__ = "settings"
    key = db.Column(db.String(64), primary_key=True)
    value = db.Column(db.String(255), nullable=True)
