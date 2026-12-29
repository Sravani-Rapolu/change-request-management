"""
Rules engine - the core decision-making logic.
Evaluates trunk groups and returns recommendations (AUGMENT/MONITOR/DRE_OK/etc).

The decision rules are applied IN ORDER - first match wins.
NEVER change the rule order without updating the documentation.
"""

from . import config


def evaluate_trunk_group(row, daily_strip_list):
    """
    Evaluate a single trunk group and return a recommendation.
    
    Args:
        row: Dict from get_master_data() for one trunk group
        daily_strip_list: List of daily dicts for this ZCLLI from get_daily_strip()
        
    Returns:
        Dict with keys: label, severity, aug_ds0s, aug_cost, days_high, total_days, reason
    """
    # Count days where utilization is at or above threshold
    threshold = row['threshold']
    days_high = sum(1 for d in daily_strip_list if d['util'] >= threshold)
    total_days = len(daily_strip_list)
    
    # Rule 1 — IN_PROGRESS
    # If there's already an order in flight, no new action needed
    if row['pending_augment'] > 0 or row['pending_disco'] < 0:
        return {
            'label': 'IN_PROGRESS',
            'severity': 4,
            'aug_ds0s': None,
            'aug_cost': None,
            'days_high': days_high,
            'total_days': total_days,
            'reason': f"Order already in flight: +{row['pending_augment']:.0f} augment "
                      f"or {row['pending_disco']:.0f} disco DS0s pending. No new action needed."
        }
    
    # Rule 2 — NO_ACTION (below threshold)
    # Peak utilization is below the goal
    if row['max_util'] < row['threshold']:
        return {
            'label': 'NO_ACTION',
            'severity': 6,
            'aug_ds0s': None,
            'aug_cost': None,
            'days_high': days_high,
            'total_days': total_days,
            'reason': f"Peak util {row['max_util']*100:.1f}% is below "
                      f"{row['threshold']*100:.0f}% goal. No action needed."
        }
    
    # Rule 3 — NO_ACTION (ingress too low — egress-only traffic)
    # Very low ingress MOU means this is egress-only (terminating) traffic
    if row['ingress_mou'] < config.INGRESS_FLOOR:  # 100
        return {
            'label': 'NO_ACTION',
            'severity': 6,
            'aug_ds0s': None,
            'aug_cost': None,
            'days_high': days_high,
            'total_days': total_days,
            'reason': f"Ingress MOU is only {row['ingress_mou']:,.0f} — "
                      f"egress-only traffic (term). Per Paul's rule: no augment on egress-only TGs."
        }
    
    # Rule 4 — LOOP_SUSPECT (check before augment)
    # High call count but very low MOU suggests a robocall or routing loop
    if (row['call_count'] > config.LOOP_CALLS_MIN   # 50000
        and row['ingress_mou'] < config.LOOP_MOU_MAX):  # 500
        return {
            'label': 'LOOP_SUSPECT',
            'severity': 2,
            'aug_ds0s': None,
            'aug_cost': None,
            'days_high': days_high,
            'total_days': total_days,
            'reason': f"Call count {row['call_count']:,.0f} is very high but "
                      f"ingress MOU is only {row['ingress_mou']:,.0f}. "
                      f"Possible robocall/routing loop. INVESTIGATE before augmenting."
        }
    
    # Rule 5 — DRE_OK (egress dominant, ingress protected, nothing failing)
    # Egress traffic dominates but DRE reserves lanes for ingress
    if (row['egress_mou'] >= config.EGRESS_RATIO * max(row['ingress_mou'], 1)  # 10x
        and row['dre'] > 0
        and row['overflow'] == 0):
        ratio = row['egress_mou'] / max(row['ingress_mou'], 1)
        return {
            'label': 'DRE_OK',
            'severity': 5,
            'aug_ds0s': None,
            'aug_cost': None,
            'days_high': days_high,
            'total_days': total_days,
            'reason': f"Egress is dominant ({ratio:.0f}x ingress). "
                      f"DRE={row['dre']:.0f} reserves lanes for ingress. "
                      f"Overflow=0 — nothing failing. No augment needed."
        }
    
    # Rule 6 — AUGMENT (both directions material + real overflow)
    # Clear case for augmentation: high ingress and real overflow
    if (row['ingress_mou'] >= config.INGRESS_AUGMENT_MIN   # 500
        and row['overflow'] >= config.OVERFLOW_MIN):  # 200
        
        # Calculate ingress percentage for reference only (detailed logic in AI insights)
        total_mou = row['ingress_mou'] + row['egress_mou']
        ingress_pct = (row['ingress_mou'] / total_mou * 100) if total_mou > 0 else 50
        
        # Calculate augment size
        active = row['active']
        max_util = row['max_util']
        threshold = row['threshold']
        
        # How many DS0s needed to hit threshold?
        needed = active * max_util / threshold
        delta = needed - active
        
        if delta <= 0:
            aug_ds0s = config.T1_SIZE  # minimum 1 T1
        else:
            # Round up to nearest T1 (24 DS0s)
            aug_ds0s = max(config.T1_SIZE, int(((delta // config.T1_SIZE) + 1) * config.T1_SIZE))
        
        aug_cost = row['cost_per_t1'] * aug_ds0s / config.T1_SIZE
        
        # Single AUGMENT label for dashboard - detailed DRE/Active logic in AI insights
        return {
            'label': 'AUGMENT',
            'severity': 1,
            'aug_ds0s': int(aug_ds0s),
            'aug_cost': aug_cost,
            'days_high': days_high,
            'total_days': total_days,
            'reason': f"Util {max_util*100:.1f}% on {days_high}/{total_days} days. "
                      f"Both ingress ({row['ingress_mou']:,.0f} MOU) and "
                      f"overflow ({row['overflow']:,.0f}) are real. "
                      f"Augment +{aug_ds0s} DS0s (~${aug_cost:,.0f}). "
                      f"(Ingress {ingress_pct:.0f}% - AI insights will recommend DRE vs Active)"
        }
    
    # Rule 7 — MONITOR (above threshold but conditions ambiguous)
    # Default case: needs monitoring but not enough data to augment
    return {
        'label': 'MONITOR',
        'severity': 3,
        'aug_ds0s': None,
        'aug_cost': None,
        'days_high': days_high,
        'total_days': total_days,
        'reason': f"Util {row['max_util']*100:.1f}% on {days_high}/{total_days} days "
                  f"but overflow ({row['overflow']:,.0f}) or ingress ({row['ingress_mou']:,.0f}) "
                  f"do not clearly confirm augment. Monitor next 7 days."
    }


def evaluate_all(master_rows, daily_by_zclli):
    """
    Evaluate all trunk groups and merge results into master rows.
    
    Args:
        master_rows: List of dicts from get_master_data()
        daily_by_zclli: Dict from get_daily_strip()
        
    Returns:
        List of master rows with evaluation results added,
        sorted by severity ASC then aug_cost DESC
    """
    for row in master_rows:
        zclli = row['zclli']
        strip = daily_by_zclli.get(zclli, [])
        result = evaluate_trunk_group(row, strip)
        
        # Merge result into row
        row.update(result)
    
    # Sort: severity ascending (1=AUGMENT first), then by aug_cost descending
    master_rows.sort(key=lambda r: (
        r['severity'],
        -(r['aug_cost'] or 0)
    ))
    
    return master_rows


if __name__ == "__main__":
    from .data_service import get_master_data, get_daily_strip
    
    print("Testing rules engine...")
    print("\nFetching data for Angie Mohler...")
    
    master = get_master_data("Angie Mohler")
    daily = get_daily_strip("Angie Mohler")
    
    print(f"Master rows: {len(master)}")
    print(f"Daily data for ZCLLIs: {len(daily)}")
    
    print("\nEvaluating all trunk groups...")
    results = evaluate_all(master, daily)
    
    print(f"\n{'ZCLLI':<22} {'LABEL':<15} {'UTIL':<8} {'INGRESS':<12} {'OVERFLOW':<10}")
    print("-" * 75)
    
    # Show first 20 results
    for r in results[:20]:
        print(f"{r['zclli']:<22} {r['label']:<15} "
              f"{r['max_util']*100:>6.0f}% "
              f"{r['ingress_mou']:>10,.0f} "
              f"{r['overflow']:>9,.0f}")
    
    # Summary by label
    print("\n\nSummary by label:")
    labels = {}
    for r in results:
        label = r['label']
        labels[label] = labels.get(label, 0) + 1
    
    for label, count in sorted(labels.items(), key=lambda x: x[1], reverse=True):
        print(f"  {label:<15} {count:>3}")
