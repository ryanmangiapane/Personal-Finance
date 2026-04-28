from flask import Blueprint, render_template, redirect, url_for

bp = Blueprint("main", __name__)


@bp.route("/")
def index():
    return redirect(url_for("main.profit"))


@bp.route("/profit")
def profit():
    return render_template("profit.html", active_tab="profit")


@bp.route("/revenue")
def revenue():
    return render_template("revenue.html", active_tab="revenue")


@bp.route("/costs")
def costs():
    return render_template("costs.html", active_tab="costs")
