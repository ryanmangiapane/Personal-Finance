import os


class Config:
    BASE_DIR = os.path.abspath(os.path.dirname(os.path.dirname(__file__)))
    SECRET_KEY = os.environ.get("SECRET_KEY", "dev-only-not-for-production")
    SQLALCHEMY_DATABASE_URI = "sqlite:///" + os.path.join(BASE_DIR, "instance", "finance.db")
    SQLALCHEMY_TRACK_MODIFICATIONS = False

    # Resolve the seed spreadsheet path:
    #   1. $LEDGER_XLSX_PATH (explicit override)
    #   2. personal_budget.xlsx in the project root (gitignored — your private data)
    #   3. personal_budget.example.xlsx (committed sample data so the app runs out-of-the-box)
    _env_xlsx = os.environ.get("LEDGER_XLSX_PATH")
    _private_xlsx = os.path.join(BASE_DIR, "personal_budget.xlsx")
    _example_xlsx = os.path.join(BASE_DIR, "personal_budget.example.xlsx")
    if _env_xlsx and os.path.exists(_env_xlsx):
        XLSX_SEED_PATH = _env_xlsx
    elif os.path.exists(_private_xlsx):
        XLSX_SEED_PATH = _private_xlsx
    else:
        XLSX_SEED_PATH = _example_xlsx

    CURRENCY = "USD"
