"""One-time load test for POST /incident-management/recommend/generate/auto.

Fires a bounded-concurrency burst of requests (default: 50 total, 10 concurrent)
against a target base URL and reports latency/status stats. Intended to be
paired with Azure Monitor (UsageNanoCores / WorkingSetBytes) queries taken
immediately before and after the run to assess server-side CPU/memory impact.

Usage:
    python load_test_recommend_auto.py --base-url https://<host> --total 50 --concurrency 10
"""

from __future__ import annotations

import argparse
import json
import statistics
import time
from concurrent.futures import ThreadPoolExecutor, as_completed
from dataclasses import dataclass, field

import httpx

ENDPOINT_PATH = "/incident-management/recommend/generate/auto"

# Synthetic ticket. Note: this VPN-themed text scores as an ambiguous 409
# (Remedy vs. IPCenter similarity within ~0.01-0.06 of each other against the
# live Databricks index) rather than a clean 200 — that's a fast, legitimate
# business-logic response (not a server error) and still fully exercises the
# classification/retrieval code path this load test targets.
SAMPLE_PAYLOAD = {
    "ticket": {
        "Short_Description": "VPN connection issue",
        "Detailed_Description": "User reports VPN disconnects repeatedly after MFA prompt, impacting remote access to internal applications.",
    },
    "top_k": 3,
    "retrieval_mode": "auto",
}


@dataclass
class RequestResult:
    status_code: int | None
    elapsed_sec: float
    error: str | None = None


@dataclass
class LoadTestReport:
    total: int
    concurrency: int
    results: list[RequestResult] = field(default_factory=list)
    wall_clock_sec: float = 0.0

    def summarize(self) -> dict:
        ok = [r for r in self.results if r.status_code == 200]
        failed = [r for r in self.results if r.status_code != 200]
        latencies = sorted(r.elapsed_sec for r in self.results)
        status_counts: dict[str, int] = {}
        for r in self.results:
            key = str(r.status_code) if r.status_code is not None else f"error:{r.error}"
            status_counts[key] = status_counts.get(key, 0) + 1

        def _pct(p: float) -> float:
            if not latencies:
                return 0.0
            idx = min(len(latencies) - 1, int(round(p * (len(latencies) - 1))))
            return latencies[idx]

        return {
            "total_requests": self.total,
            "concurrency": self.concurrency,
            "wall_clock_sec": round(self.wall_clock_sec, 2),
            "throughput_rps": round(self.total / self.wall_clock_sec, 2) if self.wall_clock_sec else 0.0,
            "success_count": len(ok),
            "failure_count": len(failed),
            "status_counts": status_counts,
            "latency_sec": {
                "min": round(latencies[0], 2) if latencies else None,
                "p50": round(_pct(0.50), 2),
                "p90": round(_pct(0.90), 2),
                "p99": round(_pct(0.99), 2),
                "max": round(latencies[-1], 2) if latencies else None,
                "mean": round(statistics.mean(latencies), 2) if latencies else None,
            },
        }


def _send_one(client: httpx.Client, base_url: str, timeout: float) -> RequestResult:
    start = time.perf_counter()
    try:
        response = client.post(
            f"{base_url}{ENDPOINT_PATH}",
            json=SAMPLE_PAYLOAD,
            timeout=timeout,
        )
        elapsed = time.perf_counter() - start
        return RequestResult(status_code=response.status_code, elapsed_sec=elapsed)
    except httpx.HTTPError as exc:
        elapsed = time.perf_counter() - start
        return RequestResult(status_code=None, elapsed_sec=elapsed, error=str(exc))


def run_load_test(base_url: str, total: int, concurrency: int, timeout: float) -> LoadTestReport:
    report = LoadTestReport(total=total, concurrency=concurrency)
    start = time.perf_counter()
    with httpx.Client() as client:
        with ThreadPoolExecutor(max_workers=concurrency) as pool:
            futures = [pool.submit(_send_one, client, base_url, timeout) for _ in range(total)]
            for future in as_completed(futures):
                report.results.append(future.result())
    report.wall_clock_sec = time.perf_counter() - start
    return report


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base-url", required=True, help="Scheme+host, e.g. https://capp-mcp-eo-non-prod-eastus2-06.blacktree-7d03e2a6.eastus2.azurecontainerapps.io")
    parser.add_argument("--total", type=int, default=50, help="Total requests to send (hard cap for this test)")
    parser.add_argument("--concurrency", type=int, default=10, help="Max in-flight requests at once")
    parser.add_argument("--timeout", type=float, default=200.0, help="Per-request timeout in seconds")
    parser.add_argument("--output", default=None, help="Optional path to write the JSON report")
    args = parser.parse_args()

    if args.total > 50:
        raise SystemExit("Refusing to exceed the 50-request upper buffer for this one-time test.")

    base_url = args.base_url.rstrip("/")
    print(f"Load testing {base_url}{ENDPOINT_PATH} — total={args.total} concurrency={args.concurrency}")

    report = run_load_test(base_url, args.total, args.concurrency, args.timeout)
    summary = report.summarize()
    print(json.dumps(summary, indent=2))

    if args.output:
        with open(args.output, "w", encoding="utf-8") as f:
            json.dump(summary, f, indent=2)
        print(f"Report written to {args.output}")


if __name__ == "__main__":
    main()
