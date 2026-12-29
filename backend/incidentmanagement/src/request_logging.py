"""Shared FastAPI request-logging route class for Incident Management.

Lives outside api.py so feedback.py (imported by api.py) can also use it
without creating a circular import.
"""

from __future__ import annotations

import logging
import os
import time
from typing import Callable

from fastapi.routing import APIRoute
from starlette.requests import Request
from starlette.responses import Response

REQUEST_LOGGER = logging.getLogger("workflow_recommender.requests")

# Requests slower than this are logged at WARNING (in addition to the normal
# per-request INFO completion log) so they stand out in Application Insights.
SLOW_REQUEST_LOG_THRESHOLD_SEC = float(os.getenv("SLOW_REQUEST_THRESHOLD_SEC", "10"))


class LoggingRoute(APIRoute):
    """APIRoute that logs start/completion/failure of every request with timing.

    This exists so that a 504 at the ingress (Container Apps/Envoy) — which never
    reaches the app's own response path — can still be correlated in Application
    Insights: a "request started" trace with no matching "completed"/"failed"
    trace around the same time indicates the request was still in flight (hung)
    when the gateway timed it out. Unhandled exceptions are logged here with a
    full traceback (exc_info=True) so they populate the Exceptions blade.
    """

    def get_route_handler(self) -> Callable:
        original_handler = super().get_route_handler()

        async def logging_handler(request: Request) -> Response:
            start = time.monotonic()
            REQUEST_LOGGER.info(
                "incident_management request started: %s %s",
                request.method,
                request.url.path,
                extra={"http_method": request.method, "http_path": request.url.path},
            )
            try:
                response = await original_handler(request)
            except Exception:
                duration = time.monotonic() - start
                REQUEST_LOGGER.error(
                    "incident_management request failed: %s %s (%.3fs)",
                    request.method,
                    request.url.path,
                    duration,
                    exc_info=True,
                    extra={
                        "http_method": request.method,
                        "http_path": request.url.path,
                        "duration_sec": round(duration, 4),
                    },
                )
                raise
            duration = time.monotonic() - start
            log_fn = REQUEST_LOGGER.warning if duration > SLOW_REQUEST_LOG_THRESHOLD_SEC else REQUEST_LOGGER.info
            log_fn(
                "incident_management request completed: %s %s -> %s (%.3fs)",
                request.method,
                request.url.path,
                response.status_code,
                duration,
                extra={
                    "http_method": request.method,
                    "http_path": request.url.path,
                    "status_code": response.status_code,
                    "duration_sec": round(duration, 4),
                },
            )
            return response

        return logging_handler
