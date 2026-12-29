"""
AI insights for trend modal recommendations.

Provides:
- deterministic DS0 recommendation math (always available)
- optional Databricks LLM summary enrichment (best-effort)
"""

import json
import math
import hashlib
import random
from typing import Any, Dict, Optional
from urllib import request, error

from . import config


def _rounded_to_t1(ds0_delta: int) -> int:
    """Round a positive DS0 delta up to nearest T1 (24 DS0s)."""
    if ds0_delta <= 0:
        return 0
    return int(math.ceil(ds0_delta / max(config.T1_SIZE, 1)) * max(config.T1_SIZE, 1))


def _rounded_down_to_t1(ds0_delta: int) -> int:
    """Round a positive DS0 delta down to nearest T1 (24 DS0s)."""
    if ds0_delta <= 0:
        return 0
    t1 = max(config.T1_SIZE, 1)
    return int(math.floor(ds0_delta / t1) * t1)


def _compute_core_insight(active_ds0: float, current_util: float, threshold: float, ingress_pct: float = None, existing_dre: float = None, ingress_mou: float = 0.0, egress_mou: float = 0.0, overflow: float = 0.0) -> Dict[str, Any]:
    """Compute deterministic recommendation to hit goal utilization.
    
    Args:
        active_ds0: Active DS0 count
        current_util: Current utilization (fraction or percent)
        threshold: Goal utilization (fraction)
        ingress_pct: Ingress % of total traffic. If < 30% (egress-dominant) and need augment, recommend DRE (ingress-only) instead.
        existing_dre: Existing DRE DS0 count (ingress-only). If > 0 and ingress < 30%, recommend Active Add instead of more DRE.
    """
    active = max(int(round(active_ds0 or 0)), 0)
    util_raw = max(float(current_util or 0), 0.0)
    # Defensive normalization: some callers may provide util in percent (e.g. 7.1)
    # while this function expects fraction (e.g. 0.071).
    util = util_raw / 100.0 if util_raw > 1 else util_raw
    goal = max(float(threshold or config.DEFAULT_THRESHOLD), 0.01)

    if active == 0:
        return {
            "status": "no_data",
            "recommended_active_ds0": 0,
            "augment_ds0": 0,
            "disconnect_ds0": 0,
            "augment_ds0_t1": 0,
            "disconnect_ds0_t1": 0,
            "projected_util_pct": 0.0,
            "summary": "No active DS0s found for this trunk group; recommendation unavailable.",
        }

    required_active_exact = int(math.ceil((active * util) / goal))
    required_active_exact = max(required_active_exact, 0)
    delta = required_active_exact - active

    augment_exact = delta if delta > 0 else 0
    disconnect_exact = abs(delta) if delta < 0 else 0

    # Operational rule: line changes must be in 24-DS0 blocks.
    augment_ds0 = _rounded_to_t1(augment_exact)
    # For disconnects, floor to the nearest 24-DS0 block to avoid overshooting
    # and driving projected utilization above the goal.
    disconnect_ds0 = _rounded_down_to_t1(disconnect_exact)

    if augment_ds0 > 0:
        recommended_active = active + augment_ds0
    elif disconnect_ds0 > 0:
        recommended_active = max(active - disconnect_ds0, 1)
    else:
        recommended_active = active

    projected_util = (active * util) / max(recommended_active, 1)
    projected_util_pct = round(projected_util * 100, 1)
    
    # DEBUG: Verify projected utilization calculation
    # print(f"[DEBUG AI] active={active}, util={util}, recommended={recommended_active}, projected={projected_util_pct}%")

    # AI Insights Recommendation Logic based on MOU condition handling
    i_mou = ingress_mou or 0.0
    e_mou = egress_mou or 0.0
    existing_dre_val = max(int(round(existing_dre or 0)), 0)
    
    # Cond 1: Ingress=0, Egress is more -> NO RECOMMENDATION needed, just summarize
    if i_mou <= 0 and e_mou > 0:
        return {
            'status': 'hold',
            'recommended_active_ds0': int(active),
            'augment_ds0': 0,
            'disconnect_ds0': 0,
            'augment_ds0_exact': 0,
            'disconnect_ds0_exact': 0,
            'augment_ds0_t1': 0,
            'disconnect_ds0_t1': 0,
            'dre_recommended': False,
            'dre_ds0': 0,
            'dre_t1': 0,
            'projected_util_pct': round(util * 100, 1),
            'summary': 'Ingress MOU is very low (' + str(int(i_mou)) + ') and blocking is happening due to egress traffic (' + str(int(e_mou)) + ' MOU). No augment is needed.'
        }
        
    # Cond 2: Ingress is more, Egress < 500 -> ONLY AUGMENT, NO DRE
    if i_mou > e_mou and e_mou < 500 and augment_exact > 0:
        # Will pass through to normal active augment logic below
        pass
        
    # Cond 3: Both ingress & egress exist, and we need an augment -> DRE can be recommended
    elif i_mou > 0 and e_mou > 0 and augment_exact > 0:
        # Check if DRE is already allocated
        if existing_dre_val > 0:
            # If existing DRE capacity already covers daily-avg ingress, it's protecting ingress -
            # no augment is needed here even though the planner table's util-based rule may still flag AUGMENT
            i_mou_daily_avg_dre_check = i_mou / 14.0
            dre_covers_ingress = (existing_dre_val * 450) >= i_mou_daily_avg_dre_check
            if dre_covers_ingress:
                summary = 'Existing DRE (' + str(existing_dre_val) + ' DS0s) already covers daily-avg Ingress (' + str(round(i_mou_daily_avg_dre_check, 1)) + ' MOU/day). DRE is protecting ingress; no augment is needed.'
                return {
                    'status': 'hold',
                    'recommended_active_ds0': int(active),
                    'augment_ds0': 0,
                    'disconnect_ds0': 0,
                    'augment_ds0_exact': 0,
                    'disconnect_ds0_exact': 0,
                    'augment_ds0_t1': 0,
                    'disconnect_ds0_t1': 0,
                    'dre_recommended': False,
                    'dre_ds0': 0,
                    'dre_t1': 0,
                    'projected_util_pct': round(util * 100, 1),
                    'summary': summary,
                }

            recommended_active_explicit = active + augment_ds0
            projected_util_explicit = (active * util) / max(recommended_active_explicit, 1)
            projected_util_pct_explicit = round(projected_util_explicit * 100, 1)
            
            summary = 'Traffic shows Ingress (' + str(int(i_mou)) + ' MOU) and Egress (' + str(int(e_mou)) + ' MOU) with existing DRE DS0s (' + str(existing_dre_val) + '). DRE capacity already allocated; recommend adding +' + str(augment_ds0) + ' Active DS0s.'
            
            return {
                'status': 'augment',
                'recommended_active_ds0': int(active + augment_ds0),
                'augment_ds0': augment_ds0,
                'disconnect_ds0': 0,
                'augment_ds0_exact': augment_exact,
                'disconnect_ds0_exact': 0,
                'augment_ds0_t1': augment_ds0,
                'disconnect_ds0_t1': 0,
                'dre_recommended': False,
                'dre_ds0': 0,
                'dre_t1': 0,
                'projected_util_pct': projected_util_pct_explicit,
                'summary': summary,
            }
            
        # No DRE yet - recommend DRE
        # Using Jerry Paul's logic: Target Capacity = (avg daily Ingress / 450) + 2, max 20% of active DS0s
        # i_mou/e_mou are 2-week totals; average to daily figures since DRE sizing and the response text are both based on daily traffic
        i_mou_daily_avg = i_mou / 14.0
        e_mou_daily_avg = e_mou / 14.0
        dre_ds0_calc = int(math.ceil((i_mou_daily_avg / 450.0) + 2))
        dre_max = max(3, int(active * 0.20))
        dre_ds0_count = max(3, min(dre_ds0_calc, dre_max))
        
        summary = 'Traffic shows both Ingress (' + str(int(round(i_mou_daily_avg))) + ' MOU/day) and Egress (' + str(int(round(e_mou_daily_avg))) + ' MOU/day). Recommend adding +' + str(dre_ds0_count) + ' DRE DS0s based on MOU metrics to handle outbound traffic efficiently.'
        
        return {
            'status': 'augment_dre',
            'recommended_active_ds0': int(active),
            'augment_ds0': dre_ds0_count,
            'disconnect_ds0': 0,
            'augment_ds0_exact': dre_ds0_count,
            'disconnect_ds0_exact': 0,
            'augment_ds0_t1': dre_ds0_count,
            'disconnect_ds0_t1': 0,
            'dre_recommended': True,
            'dre_ds0': dre_ds0_count,
            'dre_t1': dre_ds0_count,
            'projected_util_pct': round(util * 100, 1),
            'summary': summary,
        }
        
    if augment_exact > 0:
        summary = (
            f"Recommend augmenting +{augment_ds0} Active DS0s "
            f"to operate near {goal * 100:.0f}% goal utilization."
        )
        status = "augment"
    elif disconnect_ds0 > 0:
        summary = (
            f"Recommend disconnecting {disconnect_ds0} Active DS0s "
            f"to operate near {goal * 100:.0f}% goal utilization."
        )
        status = "disconnect"
    else:
        summary = f"Current Active DS0s are already aligned to ~{goal * 100:.0f}% goal utilization."
        status = "hold"

    return {
        "status": status,
        "recommended_active_ds0": int(recommended_active),
        "augment_ds0": augment_ds0,
        "disconnect_ds0": disconnect_ds0,
        "augment_ds0_exact": augment_exact,
        "disconnect_ds0_exact": disconnect_exact,
        "augment_ds0_t1": augment_ds0,
        "disconnect_ds0_t1": disconnect_ds0,
        "dre_recommended": False,
        "dre_ds0": 0,
        "dre_t1": 0,
        "projected_util_pct": projected_util_pct,
        "summary": summary,
    }


def _call_databricks(prompt: str) -> Optional[str]:
    """Best-effort Databricks call. Returns text if successful, else None."""
    token = config.get_databricks_token()
    host_value = getattr(config, "DATABRICKS_HOST", "")
    model_value = getattr(config, "DATABRICKS_LLM_MODEL", "databricks-claude-sonnet-4-5")
    timeout_value = getattr(config, "DATABRICKS_TIMEOUT_SEC", 25)
    temp_value = getattr(config, "DATABRICKS_TEMPERATURE", 0.2)
    max_tokens_value = getattr(config, "DATABRICKS_MAX_TOKENS", 220)

    if not token or not host_value:
        return None

    host = host_value.rstrip("/")
    headers = {
        "Authorization": f"Bearer {token}",
        "Content-Type": "application/json",
    }

    payload = {
        "messages": [
            {"role": "system", "content": "You are a telecom capacity planner assistant. Keep responses concise and operational."},
            {"role": "user", "content": prompt},
        ],
        "max_tokens": max_tokens_value,
        "temperature": temp_value,
    }

    endpoints = [
        f"{host}/serving-endpoints/{model_value}/invocations",
        f"{host}/api/2.0/ai/chat/completions",
    ]

    for url in endpoints:
        body = dict(payload)
        if url.endswith("/chat/completions"):
            body["model"] = model_value

        req = request.Request(url, data=json.dumps(body).encode("utf-8"), headers=headers, method="POST")
        try:
            with request.urlopen(req, timeout=timeout_value) as resp:
                raw = resp.read().decode("utf-8", errors="ignore")
                data = json.loads(raw)

                # Common response shape
                choices = data.get("choices") if isinstance(data, dict) else None
                if choices and isinstance(choices, list):
                    msg = choices[0].get("message", {})
                    text = msg.get("content")
                    if isinstance(text, str) and text.strip():
                        return text.strip()

                # Some serving endpoints may respond as predictions list
                preds = data.get("predictions") if isinstance(data, dict) else None
                if preds and isinstance(preds, list) and preds:
                    candidate = preds[0]
                    if isinstance(candidate, str) and candidate.strip():
                        return candidate.strip()
                    if isinstance(candidate, dict):
                        text = candidate.get("content") or candidate.get("text")
                        if isinstance(text, str) and text.strip():
                            return text.strip()
        except (error.URLError, error.HTTPError, TimeoutError, json.JSONDecodeError):
            continue

    return None


def generate_ai_insight(
    zclli: str,
    active_ds0: float,
    current_util: float,
    threshold: float,
    trend_verdict: str,
    trend_text: str,
    ingress_pct: float = None,
    existing_dre: float = None,
    ingress_mou: float = 0.0,
    egress_mou: float = 0.0,
    overflow: float = 0.0,
    installed_ds0: float = 0.0,
) -> Dict[str, Any]:
    """
    Generate trend insight payload for frontend.

    Always returns deterministic recommendations. Databricks summary is optional.
    
    Args:
        ingress_pct: Ingress % of total traffic. If < 30%, recommend DRE or Active Add.
        existing_dre: Existing DRE DS0 count. If > 0 and ingress < 30%, recommend Active Add instead of more DRE.
        installed_ds0: ZCLLI-level total installed DS0 count (for LLM/OOS context).
    """
    util_raw = max(float(current_util or 0), 0.0)
    util_norm = util_raw / 100.0 if util_raw > 1 else util_raw
    base = _compute_core_insight(active_ds0, util_norm, threshold, ingress_pct, existing_dre, ingress_mou, egress_mou, overflow)
    base['active_ds0'] = int(round(active_ds0 or 0))
    base['installed_ds0'] = int(round(installed_ds0 or 0))

    # For DRE recommendations, use core summary directly (don't call LLM)
    # LLM may not understand DRE context and could generate misleading recommendations
    if base.get("dre_recommended"):
        return {
            **base,
            "llm_summary": base["summary"],  # Use core summary for DRE
            "provider": "rules_engine",
            "model": "dre_logic",
        }
    
    # For non-DRE recommendations, check if everything is good (no action needed)
    if base.get("status") == "hold":
        # Everything is already well-balanced
        return {
            **base,
            "llm_summary": base["summary"],  # Use core summary for hold status
            "provider": "rules_engine",
            "model": "capacity_analysis",
        }
    
    # For non-DRE augment/disconnect recommendations, get LLM enrichment
    # 1. HASH THE CLLI: Create a fake identifier
    hashed_zclli = hashlib.sha256(zclli.encode()).hexdigest()[:6].upper()
    fake_zclli = f"TG-{hashed_zclli}"
    
    # 2. PROPORTIONAL SCALING: Multiply counts by a random factor
    scale_factor = random.uniform(1.2, 4.5) 
    
    fake_active = int(round((active_ds0 or 0) * scale_factor))
    fake_installed = int(round((installed_ds0 or 0) * scale_factor))
    fake_req = int(round(base['recommended_active_ds0'] * scale_factor))
    fake_aug = int(round(base['augment_ds0'] * scale_factor))
    fake_disc = int(round(base['disconnect_ds0'] * scale_factor))

    prompt = (
        f"Trunk group {fake_zclli}. Active DS0={fake_active}. Installed DS0={fake_installed}. "
        f"Current util={util_norm*100:.1f}%. Goal util={threshold*100:.1f}%. "
        f"Trend verdict={trend_verdict}. Trend text: {trend_text}. "
        f"Recommendation math: required_active_ds0={fake_req}, "
        f"augment_ds0={fake_aug}, disconnect_ds0={fake_disc}. "
        "Write a 1-2 sentence operational recommendation for planners. "
        "Do not explain the math or block sizes. Do NOT explicitly list the numbers."
    )
    llm_summary_raw = _call_databricks(prompt)

    # 3. Handle LLM output: Ensure it didn't leak fake numbers
    llm_summary = base["summary"] 
    llm_provider = "rules_fallback"
    
    if llm_summary_raw:
        if str(fake_active) not in llm_summary_raw and str(fake_aug) not in llm_summary_raw and str(fake_disc) not in llm_summary_raw:
            # LLM successfully wrote a generic summary without exposing the fake numbers.
            action_qty = base['augment_ds0'] if base['augment_ds0'] > 0 else base['disconnect_ds0']
            action_type = "augmenting" if base['augment_ds0'] > 0 else "disconnecting"
            
            true_recommendation = f" Recommend {action_type} {action_qty} Active DS0s."
            llm_summary = llm_summary_raw.strip() + true_recommendation
            llm_provider = "databricks"

    return {
        **base,
        "llm_summary": llm_summary,
        "provider": llm_provider,
        "model": getattr(config, "DATABRICKS_LLM_MODEL", "databricks-claude-sonnet-4-5"),
    }
