import os

ENV = os.getenv("APP_ENV", "development").strip().lower()

if ENV == "prod" or ENV == "production":
    from .config_prod import *
elif ENV == "nonprod":
    from .config_nonprod import *
else:
    from .config_development import *
