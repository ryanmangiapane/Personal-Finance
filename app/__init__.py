from flask import Flask
from .extensions import db
from .config import Config


def create_app(config_class=Config):
    app = Flask(__name__, instance_relative_config=True)
    app.config.from_object(config_class)

    import os
    os.makedirs(app.instance_path, exist_ok=True)

    db.init_app(app)

    from .main.routes import bp as main_bp
    from .api.routes import bp as api_bp
    app.register_blueprint(main_bp)
    app.register_blueprint(api_bp, url_prefix="/api")

    with app.app_context():
        db.create_all()
        from .seeder import seed_if_needed
        seed_if_needed()

    return app
