"""ASGI entrypoint so `python -m uvicorn main:app` works in changemanagement."""

from src.api import app
