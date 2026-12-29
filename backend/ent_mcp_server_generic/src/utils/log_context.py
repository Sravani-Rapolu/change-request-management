"""
log_context.py
--------------
Per-request context store using Python contextvars.
These variables are scoped to the current async task (request),
so they are safe to use in concurrent FastAPI applications.

Usage:
    with bind_context(user_id="john.doe@lumen.com",
                      thread_id="conversation-uuid",   # conversation/session scope
                      message_id="message-uuid"):      # individual message scope
        current_user    = get_user_id()
        current_thread  = get_thread_id()
        current_message = get_message_id()
"""
import os
from contextlib import contextmanager
from contextvars import ContextVar
from typing import Optional
import logging

logger = logging.getLogger(os.path.basename(__file__))

_user_id_var: ContextVar[str] = ContextVar("user_id", default="anonymous")
_thread_id_var: ContextVar[Optional[str]] = ContextVar("thread_id", default=None)
_message_id_var: ContextVar[Optional[str]] = ContextVar("message_id", default=None)


# --- Scoped binding ---
@contextmanager
def bind_context(
    user_id: Optional[str] = None,
    thread_id: Optional[str] = None,
    message_id: Optional[str] = None,
):
    """Bind identity contextvars for one request, then reset them on exit.

    Always sets a clean per-request baseline (so a missing value cannot inherit
    the previous request's identity) and restores the prior values via the
    ``Token`` from ``ContextVar.set`` — even if the wrapped code raises.
    """
    tokens = (
        _user_id_var.set(user_id or "anonymous"),
        _thread_id_var.set(thread_id),
        _message_id_var.set(message_id),
    )
    try:
        yield
    finally:
        _message_id_var.reset(tokens[2])
        _thread_id_var.reset(tokens[1])
        _user_id_var.reset(tokens[0])

# --- Getters ---
def get_user_id() -> str:
    """Return the user_id bound to the current request context."""
    return _user_id_var.get()


def get_thread_id() -> Optional[str]:
    """Return the thread_id bound to the current request context, or None if not set."""
    return _thread_id_var.get()


def get_message_id() -> Optional[str]:
    """Return the message_id bound to the current request context, or None if not set."""
    return _message_id_var.get()