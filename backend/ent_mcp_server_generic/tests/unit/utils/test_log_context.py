"""Unit tests for src/utils/log_context.py.

Pure contextvars logic — no mocking required. Verifies per-request binding,
restoration on exit (including when the body raises), and default values.
"""
import pytest

from src.utils import log_context as lc

pytestmark = pytest.mark.unit


class TestDefaults:
    def test_user_id_defaults_to_anonymous(self):
        assert lc.get_user_id() == "anonymous"

    def test_thread_id_defaults_to_none(self):
        assert lc.get_thread_id() is None

    def test_message_id_defaults_to_none(self):
        assert lc.get_message_id() is None


class TestBindContext:
    def test_binds_all_values(self):
        with lc.bind_context(
            user_id="john.doe@lumen.com",
            thread_id="thread-1",
            message_id="msg-1",
        ):
            assert lc.get_user_id() == "john.doe@lumen.com"
            assert lc.get_thread_id() == "thread-1"
            assert lc.get_message_id() == "msg-1"

    def test_missing_user_id_falls_back_to_anonymous(self):
        with lc.bind_context(thread_id="thread-2"):
            assert lc.get_user_id() == "anonymous"
            assert lc.get_thread_id() == "thread-2"
            assert lc.get_message_id() is None

    def test_values_restored_after_exit(self):
        with lc.bind_context(user_id="u1", thread_id="t1", message_id="m1"):
            pass
        assert lc.get_user_id() == "anonymous"
        assert lc.get_thread_id() is None
        assert lc.get_message_id() is None

    def test_values_restored_even_when_body_raises(self):
        with pytest.raises(RuntimeError):
            with lc.bind_context(user_id="u2", thread_id="t2", message_id="m2"):
                raise RuntimeError("boom")
        assert lc.get_user_id() == "anonymous"
        assert lc.get_thread_id() is None
        assert lc.get_message_id() is None

    def test_nested_contexts_restore_outer_values(self):
        with lc.bind_context(user_id="outer", thread_id="t-outer"):
            with lc.bind_context(user_id="inner", thread_id="t-inner"):
                assert lc.get_user_id() == "inner"
                assert lc.get_thread_id() == "t-inner"
            # Inner context reset — outer values must be restored.
            assert lc.get_user_id() == "outer"
            assert lc.get_thread_id() == "t-outer"
