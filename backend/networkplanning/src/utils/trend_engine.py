"""
Trend engine - automated trend analysis.
Replaces the manual zData macro with automated analysis.

Analyzes 120 days of history to detect:
- Real traffic growth
- Declining traffic
- Suspect loops (calls spike but MOU flat)
- Overflow spikes
- Days to threshold
"""

from statistics import mean
from scipy.stats import linregress
from . import config


def analyze_trend(history_rows, threshold):
    """
    Analyze trend for a trunk group over ~120 days of history.
    
    Args:
        history_rows: List of dicts from get_trend_history() — OLDEST FIRST
        threshold: GoalUtilization for this TG (e.g. 0.85)
        
    Returns:
        Dict with keys: verdict, text, slope_all, slope_30d, mou_change, 
        calls_change, suspect_loop, ovfl_spike, current_util, threshold,
        days_to_threshold, series
    """
    # Filter out zero-active days (data gaps)
    rows = [r for r in history_rows if r['active'] > 0]
    
    if len(rows) < 10:
        return {
            'verdict': 'INSUFFICIENT_DATA',
            'text': 'Less than 10 days of history available.',
            'slope_all': 0,
            'slope_30d': 0,
            'mou_change': 0,
            'calls_change': 0,
            'suspect_loop': False,
            'ovfl_spike': False,
            'current_util': 0,
            'threshold': threshold,
            'days_to_threshold': None,
            'series': {'dates': [], 'utils': [], 'util': [], 'mou': [], 'ingress': [], 'egress': [], 'overflow': [], 'calls': []}
        }
    
    # Build series
    utils = [r['util'] for r in rows]
    ings = [r['ingress'] for r in rows]
    calls = [r['calls'] for r in rows]
    ovfls = [r['overflow'] for r in rows]
    dates = [r['date'] for r in rows]

    # Build direction-specific utilization percentages from MAXBUOrig/MAXBUTerm and Active.
    ingress_utils = []
    egress_utils = []
    for r in rows:
        active = float(r.get('active', 0) or 0)
        if active > 0:
            ingress_utils.append((float(r.get('maxbu_orig', 0) or 0) / active) * 100)
            egress_utils.append((float(r.get('maxbu_term', 0) or 0) / active) * 100)
        else:
            ingress_utils.append(0.0)
            egress_utils.append(0.0)

    goal_util = [threshold * 100 for _ in rows]
    n = len(utils)
    
    # Overall slope (all days)
    slope_all = linregress(range(n), utils).slope
    
    # 30-day slope (most recent 30 days)
    last30 = utils[-30:] if n >= 30 else utils
    slope_30 = linregress(range(len(last30)), last30).slope
    
    # MOU change (last 30 days vs first 30 days)
    first30_mou = mean(ings[:30]) if n >= 30 else mean(ings)
    last30_mou = mean(ings[-30:]) if n >= 30 else mean(ings)
    mou_change = (last30_mou - first30_mou) / max(first30_mou, 1)
    
    # Calls change
    first30_calls = mean(calls[:30]) if n >= 30 else mean(calls)
    last30_calls = mean(calls[-30:]) if n >= 30 else mean(calls)
    calls_change = (last30_calls - first30_calls) / max(first30_calls, 1)
    
    # Overflow spike detection
    recent_ovfl = sum(ovfls[-30:]) if n >= 30 else sum(ovfls)
    earlier_ovfl = sum(ovfls[-60:-30]) if n >= 60 else sum(ovfls[:30]) if n >= 30 else 0
    ovfl_spike = (recent_ovfl > config.OVFL_SPIKE_RATIO * max(earlier_ovfl, 1)
                  and recent_ovfl > config.OVFL_SPIKE_MIN)
    
    # Loop guard: calls spike but MOU flat
    suspect_loop = (calls_change > 0.5 and abs(mou_change) < 0.10)
    
    current_util = utils[-1]
    
    # Verdict
    if suspect_loop:
        verdict = 'SUSPECT_LOOP'
        text = (f"Call count surged {calls_change*100:+.0f}% but MOU only "
                f"{mou_change*100:+.0f}% — likely robocall/routing loop. "
                f"Do NOT augment until investigated.")
    elif slope_30 > config.SLOPE_ALERT:  # 0.002 = +0.2%/day
        days_to = int((threshold - current_util) / slope_30) if current_util < threshold else 0
        verdict = 'REAL_GROWTH'
        text = (f"Traffic growing +{slope_30*100:.2f}%/day over last 30 days. "
                f"MOU {mou_change*100:+.0f}% and calls {calls_change*100:+.0f}% "
                f"rising together (real traffic). "
                + (f"Will hit {threshold*100:.0f}% threshold in ~{days_to} days."
                   if days_to > 0 else "Already at or above threshold."))
    elif slope_30 < -config.SLOPE_ALERT:  # -0.002
        verdict = 'DECLINING'
        text = (f"Traffic trending down {slope_30*100:.2f}%/day. "
                f"No augment needed. Consider disconnect review.")
    else:
        verdict = 'FLAT'
        text = (f"Traffic stable (slope {slope_30*100:+.4f}%/day). "
                f"Continue monitoring.")
    
    # Add overflow spike warning to text
    if ovfl_spike:
        text += (f" NOTE: Overflow spiked to {recent_ovfl:,.0f} in last 30 days "
                 f"vs {earlier_ovfl:,.0f} prior — investigate cause.")
    
    return {
        'verdict': verdict,
        'text': text,
        'slope_all': slope_all,
        'slope_30d': slope_30,
        'mou_change': mou_change,
        'calls_change': calls_change,
        'suspect_loop': suspect_loop,
        'ovfl_spike': ovfl_spike,
        'current_util': current_util,
        'threshold': threshold,
        'days_to_threshold': int((threshold - current_util) / slope_30)
                             if slope_30 > 0 and current_util < threshold else None,
        'series': {
            'dates': dates,
            'utils': [u * 100 for u in utils],  # convert to % for chart
            'util': [u * 100 for u in utils],   # alias for frontend compatibility
            'ingress_util_pct': ingress_utils,
            'egress_util_pct': egress_utils,
            'goal_util_pct': goal_util,
            'mou': ings,                         # alias for Minutes of Use (legacy)
            'ingress': ings,
            'egress': [r['egress'] for r in rows],
            'ingress_mou': ings,                 # actual ingress MOU for graph
            'egress_mou': [r['egress'] for r in rows],  # actual egress MOU for graph
            'overflow': ovfls,
            'calls': calls
        }
    }


def check_alerts(master_rows, daily_by_zclli, our_session):
    """
    Check for alert conditions and insert into alert_log.
    
    Args:
        master_rows: List of dicts from get_master_data()
        daily_by_zclli: Dict from get_daily_strip()
        our_session: SQLAlchemy session for our database
        
    Alerts generated:
    1. THRESHOLD_APPROACHING - projected to cross threshold in 7 days
    2. STALE_NOTE - note older than 30 days but util still high
    3. LOOP_SUSPECT - high calls but low MOU
    """
    from .models import AlertLog, PlannerNote
    from datetime import datetime
    
    for row in master_rows:
        zclli = row['zclli']
        strip = daily_by_zclli.get(zclli, [])
        
        if len(strip) < 5:
            continue
        
        threshold = row['threshold']
        utils_30 = [d['util'] for d in strip]  # last 12 days only here
        current_util = utils_30[0]  # strip is newest first
        
        # Reverse for slope calculation (oldest to newest)
        utils_asc = list(reversed(utils_30))
        slope = linregress(range(len(utils_asc)), utils_asc).slope if len(utils_asc) >= 2 else 0
        
        # Alert 1: THRESHOLD_APPROACHING
        projected_7d = current_util + slope * 7
        if (projected_7d >= threshold
            and current_util < threshold
            and not already_alerted(our_session, zclli, 'THRESHOLD_APPROACHING')):
            
            days_to = int((threshold - current_util) / slope) if slope > 0 else 99
            
            alert = AlertLog(
                zclli=zclli,
                planner=row['planner'],
                alert_type='THRESHOLD_APPROACHING',
                message=f"{zclli} is at {current_util*100:.0f}% today, "
                        f"rising +{slope*100:.2f}%/day — "
                        f"expected to cross {threshold*100:.0f}% in ~{days_to} days.",
                current_util=current_util,
                threshold=threshold,
                days_to_hit=days_to
            )
            our_session.add(alert)
        
        # Alert 2: STALE_NOTE
        latest_note = get_latest_note(our_session, zclli)
        if latest_note:
            note_age = (datetime.now() - latest_note.created_at).days
            if note_age > config.STALE_NOTE_DAYS and current_util >= threshold:
                if not already_alerted(our_session, zclli, 'STALE_NOTE'):
                    alert = AlertLog(
                        zclli=zclli,
                        planner=row['planner'],
                        alert_type='STALE_NOTE',
                        message=f"{zclli} note is {note_age} days old but "
                                f"util is now {current_util*100:.0f}% — review needed.",
                        current_util=current_util,
                        threshold=threshold
                    )
                    our_session.add(alert)
        
        # Alert 3: LOOP_SUSPECT
        if (row['call_count'] > config.LOOP_CALLS_MIN
            and row['ingress_mou'] < config.LOOP_MOU_MAX):
            if not already_alerted(our_session, zclli, 'LOOP_SUSPECT'):
                alert = AlertLog(
                    zclli=zclli,
                    planner=row['planner'],
                    alert_type='LOOP_SUSPECT',
                    message=f"{zclli} has {row['call_count']:,.0f} calls but only "
                            f"{row['ingress_mou']:,.0f} ingress MOU — possible loop.",
                    current_util=current_util,
                    threshold=threshold
                )
                our_session.add(alert)
    
    our_session.commit()


def already_alerted(session, zclli, alert_type):
    """Check if an active alert of this type exists for this ZCLLI in last 7 days."""
    from .models import AlertLog
    from datetime import datetime, timedelta
    
    cutoff = datetime.now() - timedelta(days=7)
    
    alert = session.query(AlertLog).filter(
        AlertLog.zclli == zclli,
        AlertLog.alert_type == alert_type,
        AlertLog.dismissed == 0,
        AlertLog.sent_at >= cutoff
    ).first()
    
    return alert is not None


def get_latest_note(session, zclli):
    """Get the most recent note for a trunk group."""
    from .models import PlannerNote
    
    note = session.query(PlannerNote).filter(
        PlannerNote.zclli == zclli
    ).order_by(PlannerNote.created_at.desc()).first()
    
    return note


if __name__ == "__main__":
    from .data_service import get_trend_history, get_master_data
    
    print("Testing trend engine...")
    
    # Get a sample trunk group
    master = get_master_data("Angie Mohler")
    if not master:
        print("No data found for Angie Mohler")
        exit(1)
    
    test_zclli = master[0]['zclli']
    test_threshold = master[0]['threshold']
    
    print(f"\nAnalyzing trend for {test_zclli}...")
    print(f"Threshold: {test_threshold*100:.0f}%")
    
    history = get_trend_history(test_zclli)
    print(f"History days: {len(history)}")
    
    if history:
        result = analyze_trend(history, test_threshold)
        
        print(f"\nVerdict: {result['verdict']}")
        print(f"Text: {result['text']}")
        print(f"\n30-day slope: {result['slope_30d']*100:+.4f}%/day")
        print(f"MOU change: {result['mou_change']*100:+.1f}%")
        print(f"Calls change: {result['calls_change']*100:+.1f}%")
        print(f"Suspect loop: {result['suspect_loop']}")
        print(f"Overflow spike: {result['ovfl_spike']}")
        print(f"Current util: {result['current_util']*100:.1f}%")
        if result['days_to_threshold']:
            print(f"Days to threshold: {result['days_to_threshold']}")
