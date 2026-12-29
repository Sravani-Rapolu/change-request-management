"""
Data service module - Blocking Forecast Only
Reads from Query/blocking.sql and returns blocking data.
All queries are READ ONLY against Rob's SWATStrategicPlanning database.
"""

import os
import threading
import time
from .db import get_rob_connection


def read_sql_file(filename):
    """
    Read SQL file from Query folder.
    Enables dynamic query updates without code changes.
    
    Args:
        filename: Name of .sql file in Query folder (e.g. 'blocking.sql')
        
    Returns:
        SQL query string or empty string if file not found
    """
    query_folder = os.path.join(
        os.path.dirname(__file__),
        '..',
        'config',
        'Query'
    )
    filepath = os.path.join(query_folder, filename)
    
    if not os.path.exists(filepath):
        print(f'WARNING: SQL file not found: {filepath}')
        return ''
    
    with open(filepath, 'r', encoding='utf-8') as f:
        return f.read().strip()


_BLOCKING_ROWS_CACHE = {'data': None, 'loaded_at': 0.0}
_BLOCKING_ROWS_TTL_SECONDS = 60
_BLOCKING_ROWS_LOCK = threading.Lock()


def _get_blocking_rows():
    """Run blocking.sql at most once per TTL and share the rows across all blocking
    endpoints. The "All Planners" team view otherwise re-runs this heavy full-table
    query dozens of times concurrently, saturating the thread pool and SQL server.
    The lock also collapses a concurrent burst into a single in-flight query."""
    with _BLOCKING_ROWS_LOCK:
        now = time.time()
        cached = _BLOCKING_ROWS_CACHE['data']
        if cached is not None and now - _BLOCKING_ROWS_CACHE['loaded_at'] <= _BLOCKING_ROWS_TTL_SECONDS:
            return cached

        sql = read_sql_file('blocking.sql')
        if not sql:
            return []

        conn = get_rob_connection()
        try:
            cursor = conn.cursor()
            cursor.execute(sql)
            rows = cursor.fetchall()
        finally:
            conn.close()

        _BLOCKING_ROWS_CACHE['data'] = rows
        _BLOCKING_ROWS_CACHE['loaded_at'] = now
        return rows


_DISCONNECT_ROWS_CACHE = {'data': None, 'loaded_at': 0.0}
_DISCONNECT_ROWS_TTL_SECONDS = 60
_DISCONNECT_ROWS_LOCK = threading.Lock()


def _get_disconnect_rows():
    """Run disconnect.sql at most once per TTL and share the rows across the
    team-view fan-out (one disconnect request per planner otherwise re-runs it).
    The lock collapses a concurrent burst into a single in-flight query."""
    with _DISCONNECT_ROWS_LOCK:
        now = time.time()
        cached = _DISCONNECT_ROWS_CACHE['data']
        if cached is not None and now - _DISCONNECT_ROWS_CACHE['loaded_at'] <= _DISCONNECT_ROWS_TTL_SECONDS:
            return cached

        sql = read_sql_file('disconnect.sql')
        if not sql:
            return []

        conn = get_rob_connection()
        try:
            cursor = conn.cursor()
            cursor.execute(sql)
            rows = cursor.fetchall()
        finally:
            conn.close()

        _DISCONNECT_ROWS_CACHE['data'] = rows
        _DISCONNECT_ROWS_CACHE['loaded_at'] = now
        return rows


def get_blocking_cards(planner=None):
    """
    Fetch blocking trunk groups from Query/blocking.sql (past 2 weeks data).
    Returns only the latest date snapshot, filtered by planner if specified.
    Returns pre-calculated BlockingPoints with all 26 fields.
    SQL file can be edited independently - changes take effect immediately.
    """
    rows = _get_blocking_rows()

    if not rows:
        return []

    # Get the latest date from the results
    latest_date = rows[0].ReportDate if rows else None

    # Convert to list of dicts with snake_case field names, filter to latest date and planner
    cards = []
    for row in rows:
        # Only include records from the latest date
        if row.ReportDate != latest_date:
            continue
        
        # Filter by planner if specified
        if planner and row.Planner != planner:
            continue
        
        cards.append({
            'network': row.Network,
            'report_date': str(row.ReportDate)[:10] if row.ReportDate else None,
            'planner': row.Planner,
            'blocking_points': int(row.BlockingPoints or 0),
            'lata': row.LATA,
            'state': row.ST,
            'zclli': row.ZCLLI,
            'oc_name': row.OCNAME,
            'tg_type': row.TGType,
            'trunk_group_count': int(row.TrunkGroupCount or 0),
            'first_switch': row.FirstSwitch,
            'first_trunk_group': row.FirstTrunkGroup,
            'affiliate_network': row.AffiliateNetwork,
            'total_installed': int(row.TotalInstalled or 0),
            'total_active': int(row.TotalActive or 0),
            'total_pending': int(row.TotalPending or 0),
            'dre': int(row.DRE or 0),
            'two_week_ingress_mou': int(row.TwoWeekIngressMOU or 0),
            'two_week_egress_mou': int(row.TwoWeekEgressMOU or 0),
            'pct_orig': float(row.PctOrig or 0),
            'two_week_ovfl': int(row.TwoWeekOvfl or 0),
            'two_week_defl': int(row.TwoWeekDefl or 0),
            'planned_cost_per_t1': float(row.PlannedCostPerT1 or 0),
            'two_week_max_utilization': int(row.TwoWeekMaxUtilization or 0),
            'goal_util': int(row.GoalUtil or 0),
            'notes': row.Notes,
            'note_date': str(row.NoteDate)[:10] if row.NoteDate else None,
        })
    
    return cards


def get_blocking_summary(planner=None):
    """
    Aggregate blocking KPIs from Query/blocking.sql data.
    Calculates counts for At >=75% and At >=90% utilization.
    Summary updates automatically when SQL file is modified.
    """
    trunks = get_blocking_trunks(planner)
    
    if not trunks:
        return {
            'tg_count': 0,
            'total_blocking_points': 0,
            'avg_blocking_points': 0,
            'total_active_ds0s': 0,
            'at_75_count': 0,
            'at_90_count': 0,
            'report_date': None,
        }
    
    # Count trunk groups at utilization thresholds (utilization is stored as decimal 0-1)
    at_75_count = sum(1 for t in trunks if t['max_2week_util'] >= 0.75)
    at_90_count = sum(1 for t in trunks if t['max_2week_util'] >= 0.90)
    
    # Calculate total blocking points and active DS0s
    total_blocking_points = sum(int(t.get('blocking_label') == 'AUGMENT') for t in trunks)
    total_active = sum(t['total_active'] for t in trunks)
    
    return {
        'tg_count': len(trunks),
        'total_blocking_points': int(total_blocking_points),
        'avg_blocking_points': float(total_blocking_points / len(trunks)) if trunks else 0,
        'total_active_ds0s': int(total_active),
        'at_75_count': at_75_count,
        'at_90_count': at_90_count,
        'report_date': trunks[0]['report_date'] if len(trunks) > 0 else None,
    }


def get_trend_data(tgclli, mode='blocking', zclli=None):
    """
    Fetch 6-month trend data for a specific trunk group.
    - BLOCKING mode: Daily utilization, MOUs, overflows from blocking-zdata.sql (keyed by TGCLLI)
    - DISCONNECT mode: Historical DiscoReport snapshots from disconnect-zdata.sql (keyed by ZCLLI,
      since DiscoReport rolls multiple trunk groups into a literal "Multiple" TGCLLI value)
    Used for trend visualization when clicking "View Trend" on a trunk group.
    
    Args:
        tgclli: Trunk group CLLI identifier (used for blocking mode)
        mode: 'blocking' for utilization trends, 'disconnect' for disconnect savings trends
        zclli: ZCLLI identifier (required for disconnect mode)
    """
    identifier = zclli if mode == 'disconnect' else tgclli
    if not identifier or not identifier.strip():
        return None
    
    conn = get_rob_connection()
    cursor = conn.cursor()
    
    # Select SQL based on mode
    if mode == 'disconnect':
        sql = read_sql_file('disconnect-zdata.sql')
    else:
        sql = read_sql_file('blocking-zdata.sql')
    
    if not sql:
        return None
    
    # Both queries are parameterized by their identifier (ZCLLI for disconnect, TGCLLI for blocking)
    cursor.execute(sql, (identifier,))
    rows = cursor.fetchall()
    
    conn.close()
    
    if not rows:
        return None
    
    # Mode-specific data parsing
    if mode == 'disconnect':
        return _parse_disconnect_trend(rows, identifier)
    else:
        return _parse_blocking_trend(rows)




def _parse_blocking_trend(rows):
    """Parse blocking trend data from blocking-zdata.sql (daily utilization)"""
    # Extract Active DS0, DRE, and GoalUtilization from first row (latest data)
    first_row = rows[0]
    active_ds0 = getattr(first_row, 'Active', None)
    dre = getattr(first_row, 'DRE', None)
    goal_util = getattr(first_row, 'GoalUtilization', None)
    if goal_util is None or goal_util == '':
        goal_util = 0.75
    else:
        goal_util = float(goal_util)
    
    # Convert to pivoted format (arrays for each metric)
    dates = []
    util_pct_vals = []
    ingress_util_pct_vals = []
    egress_util_pct_vals = []
    goal_util_pct_vals = []
    ingress_mou_vals = []
    egress_mou_vals = []
    mou_vals = []
    overflow_vals = []
    deflection_vals = []
    
    
    for row in rows:
        traffic_date = getattr(row, 'TrafficDate', None)
        if traffic_date:
            dates.append(str(traffic_date)[:10])
        else:
            continue
        
        # Utilization as percentage (0-100) - multiply by 100
        util_decimal = float(getattr(row, 'DailyUtil', 0) or 0)
        util_pct = util_decimal * 100
        util_pct_vals.append(util_pct)
        
        # Read ingress and egress utilization percentages directly from SQL (already as %)
        ingress_util_pct = float(getattr(row, 'IngressUtilPercent', 0) or 0)
        egress_util_pct = float(getattr(row, 'EgressUtilPercent', 0) or 0)
        ingress_util_pct_vals.append(ingress_util_pct)
        egress_util_pct_vals.append(egress_util_pct)
        
        # Goal utilization threshold - use database value (0-1 decimal) converted to percentage
        goal_util_pct = goal_util * 100 if goal_util <= 1 else goal_util
        goal_util_pct_vals.append(goal_util_pct)
        
        # MOUs - convert raw values
        ingress_mou = int(getattr(row, 'IngressMOU', 0) or 0)
        egress_mou = int(getattr(row, 'EgressMOU', 0) or 0)
        total_mou = ingress_mou + egress_mou
        
        ingress_mou_vals.append(ingress_mou)
        egress_mou_vals.append(egress_mou)
        mou_vals.append(total_mou)
        
        # Overflow
        overflow_vals.append(int(getattr(row, 'Overflows', 0) or 0))
        deflection_vals.append(int(getattr(row, 'Deflections', 0) or 0))
    
    # Calculate trend analysis based on percentage thresholds
    avg_util = sum(util_pct_vals) / len(util_pct_vals) if util_pct_vals else 0
    max_util = max(util_pct_vals) if util_pct_vals else 0
    high_util_days = sum(1 for u in util_pct_vals if u >= 90)
    
    # Blocking mode - original logic
    if max_util >= 95:
        verdict = 'CRITICAL'
        text = f'Critical utilization detected. Max {max_util:.0f}% on {high_util_days} days. Immediate action recommended.'
    elif max_util >= 85:
        verdict = 'HIGH'
        text = f'High utilization trend. Max {max_util:.0f}%, avg {avg_util:.0f}%. Monitor for potential blocking events.'
    elif max_util >= 75:
        verdict = 'ELEVATED'
        text = f'Elevated utilization observed. Max {max_util:.0f}%, avg {avg_util:.0f}%. Consider capacity planning.'
    else:
        verdict = 'NORMAL'
        text = f'Normal utilization. Max {max_util:.0f}%, avg {avg_util:.0f}%. No action needed.'
    
    return {
        'series': {
            'dates': dates,
            'util': util_pct_vals,
            'ingress_util_pct': ingress_util_pct_vals,
            'egress_util_pct': egress_util_pct_vals,
            'goal_util_pct': goal_util_pct_vals,
            'mou': mou_vals,
            'ingress_mou': ingress_mou_vals,
            'egress_mou': egress_mou_vals,
            'overflow': overflow_vals,
            'deflections': deflection_vals,
        },
        'verdict': verdict,
        'text': text,
        'active_ds0': active_ds0,
        'dre': dre,
    }


def _parse_disconnect_trend(rows, zclli):
    """Parse disconnect trend data from disconnect-zdata.sql (daily traffic + sparse DiscoReport snapshots)"""
    if not rows:
        return None
    
    # Extract DRE and GoalUtil (same for every row - one trunk group's static attributes)
    last_row = rows[-1]
    dre = getattr(last_row, 'DRE', None)
    goal_util = getattr(last_row, 'GoalUtil', 0.75)
    goal_util = 0.75 if goal_util is None else float(goal_util)
    tgclli_list = getattr(last_row, 'TGCLLIList', None)
    
    # Convert to pivoted format (arrays for each metric) - one point per day of traffic
    dates = []
    needed_ds0s_vals = []
    util_vals = []
    ingress_util_pct_vals = []
    egress_util_pct_vals = []
    savings_vals = []
    ingress_mou_vals = []
    egress_mou_vals = []
    overflow_vals = []
    deflection_vals = []
    
    for row in rows:
        traffic_date = getattr(row, 'TrafficDate', None)
        if traffic_date:
            dates.append(str(traffic_date)[:10])
        else:
            continue
        
        util_vals.append(float(getattr(row, 'UtilizationPercent', 0) or 0))
        ingress_util_pct_vals.append(float(getattr(row, 'IngressUtilPercent', 0) or 0))
        egress_util_pct_vals.append(float(getattr(row, 'EgressUtilPercent', 0) or 0))
        ingress_mou_vals.append(int(getattr(row, 'IngressMOU', 0) or 0))
        egress_mou_vals.append(int(getattr(row, 'EgressMOU', 0) or 0))
        overflow_vals.append(int(getattr(row, 'Overflows', 0) or 0))
        deflection_vals.append(int(getattr(row, 'Deflections', 0) or 0))
        
        # NeededDisco/Savings only populate on days with a matching DiscoReport snapshot
        raw_needed_disco = getattr(row, 'NeededDisco', None)
        if raw_needed_disco is None:
            needed_ds0s_vals.append(None)
        else:
            raw_needed_disco = int(raw_needed_disco)
            needed_ds0s_vals.append(abs(raw_needed_disco) if raw_needed_disco < 0 else 0)
        
        raw_savings = getattr(row, 'Savings', None)
        savings_vals.append(None if raw_savings is None else float(raw_savings))
    
    # Calculate disconnect opportunity analysis from the sparse snapshot points only
    known_needed = [v for v in needed_ds0s_vals if v is not None]
    known_savings = [v for v in savings_vals if v is not None]
    max_opportunity = max(known_needed) if known_needed else 0
    total_potential_savings = max(known_savings) if known_savings else 0
    snapshots_with_opportunity = sum(1 for ds0 in known_needed if ds0 > 0)
    
    # Generate verdict and text based on disconnect opportunities
    if not known_needed:
        verdict = 'STABLE'
        text = f'No disconnect report snapshot available yet for this trunk group.'
    elif max_opportunity == 0:
        verdict = 'STABLE'
        text = f'No disconnect opportunity detected across {len(known_needed)} report snapshot(s).'
    elif snapshots_with_opportunity >= max(len(known_needed) * 0.5, 1):
        verdict = 'OPPORTUNITY'
        text = f'Consistent disconnect opportunity. Potential savings: ${total_potential_savings:,.0f}. DS0s available: {max_opportunity}.'
    else:
        verdict = 'POTENTIAL'
        text = f'Intermittent disconnect opportunity. Savings available in {snapshots_with_opportunity} of {len(known_needed)} snapshot(s).'
    
    return {
        'series': {
            'dates': dates,
            'needed_ds0s': needed_ds0s_vals,
            'util': util_vals,
            'ingress_util_pct': ingress_util_pct_vals,
            'egress_util_pct': egress_util_pct_vals,
            'savings': savings_vals,
            'ingress_mou': ingress_mou_vals,
            'egress_mou': egress_mou_vals,
            'overflow': overflow_vals,
            'deflections': deflection_vals,
        },
        'verdict': verdict,
        'text': text,
        'dre': dre,
        'goal_util': goal_util,
        'tgclli_list': tgclli_list,
        'total_ds0_opportunities': max_opportunity,
        'total_potential_savings': total_potential_savings,
    }


_UTIL_MAP_CACHE = {'data': None, 'loaded_at': 0.0}
_UTIL_MAP_TTL_SECONDS = 60
_UTIL_MAP_LOCK = threading.Lock()


def get_latest_utilization_map():
    """Cached wrapper around _load_latest_utilization_map. The utilization CTE is
    heavy and was recomputed on every trunks/summary call; share one result across
    the team-view fan-out (single in-flight query via the lock)."""
    with _UTIL_MAP_LOCK:
        now = time.time()
        if _UTIL_MAP_CACHE['data'] is not None and now - _UTIL_MAP_CACHE['loaded_at'] <= _UTIL_MAP_TTL_SECONDS:
            return _UTIL_MAP_CACHE['data']
        data = _load_latest_utilization_map()
        if data:
            _UTIL_MAP_CACHE['data'] = data
            _UTIL_MAP_CACHE['loaded_at'] = now
        return data


def _load_latest_utilization_map():
    """
    Get the latest utilization and days high (>=75%) for each trunk group from zdata.
    Returns a dict mapping TGCLLI (or FirstTrunkGroup) -> {'latest_util': decimal, 'days_high': count}
    """
    try:
        conn = get_rob_connection()
        cursor = conn.cursor()
        
        # Query to get the latest utilization and days high for each trunk (past 14 days)
        sql = """
        DECLARE @Network varchar(20) = 'CTL FGD';
        DECLARE @MaxTrafficDate date = (
            SELECT MAX(CAST(TrafficDate AS date))
            FROM dbo.CTLTGDaily
            WHERE Network = @Network
        );
        
        WITH Latest14Days AS (
            SELECT
                TGCLLI,
                CAST(d.MAXBU AS float) / NULLIF(d.Active, 0) AS DailyUtil,
                CAST(d.TrafficDate AS date) AS TrafficDate
            FROM dbo.CTLTGDaily d
            WHERE d.Network = @Network
              AND CAST(d.TrafficDate AS date) BETWEEN DATEADD(day, -13, @MaxTrafficDate) AND @MaxTrafficDate
        ),
        LatestUtil AS (
            SELECT
                TGCLLI,
                ROW_NUMBER() OVER (PARTITION BY TGCLLI ORDER BY TrafficDate DESC) AS rn,
                DailyUtil
            FROM Latest14Days
        ),
        DaysHigh AS (
            SELECT
                TGCLLI,
                COUNT(CASE WHEN DailyUtil >= 0.75 THEN 1 END) AS DaysHigh75,
                MAX(DailyUtil) AS LatestUtil
            FROM Latest14Days
            WHERE TrafficDate = (SELECT MAX(TrafficDate) FROM Latest14Days)
            GROUP BY TGCLLI
            UNION ALL
            SELECT DISTINCT
                TGCLLI,
                0 AS DaysHigh75,
                (SELECT TOP 1 DailyUtil FROM Latest14Days WHERE TGCLLI = Latest14Days.TGCLLI ORDER BY TrafficDate DESC)
            FROM Latest14Days
            WHERE TGCLLI NOT IN (SELECT DISTINCT TGCLLI FROM Latest14Days WHERE DATEADD(day, -13, @MaxTrafficDate) <= TrafficDate)
        )
        SELECT DISTINCT
            TGCLLI,
            COUNT(CASE WHEN DailyUtil >= 0.75 THEN 1 END) AS DaysHigh75,
            (SELECT TOP 1 DailyUtil FROM Latest14Days l2 WHERE l2.TGCLLI = Latest14Days.TGCLLI ORDER BY TrafficDate DESC) AS LatestUtil,
            (SELECT TOP 1 TrafficDate FROM Latest14Days l2 WHERE l2.TGCLLI = Latest14Days.TGCLLI ORDER BY TrafficDate DESC) AS LatestDate
        FROM Latest14Days
        GROUP BY TGCLLI
        """
        
        cursor.execute(sql)
        rows = cursor.fetchall()
        conn.close()
        
        # Create a mapping from TGCLLI to latest utilization and days high
        util_map = {}
        for row in rows:
            if hasattr(row, 'TGCLLI'):
                tgclli = str(row.TGCLLI or '')
                latest_util = float(row.LatestUtil or 0) if hasattr(row, 'LatestUtil') else 0
                days_high = int(row.DaysHigh75 or 0) if hasattr(row, 'DaysHigh75') else 0
                latest_date = str(row.LatestDate)[:10] if hasattr(row, 'LatestDate') and row.LatestDate else None
                util_map[tgclli] = {
                    'latest_util': latest_util,
                    'days_high': days_high,
                    'latest_date': latest_date
                }
        
        return util_map
    except Exception as e:
        print(f"Error fetching latest utilization: {e}")
        return {}


_TSC_CACHE = {'data': None, 'loaded_at': 0.0}
_TSC_CACHE_TTL_SECONDS = 3600
_TSC_CACHE_LOCK = threading.Lock()


def get_tsc_map():
    """Cached wrapper around _load_tsc_map (TSC assignments change rarely; the query is slow)."""
    with _TSC_CACHE_LOCK:
        now = time.time()
        if _TSC_CACHE['data'] is None or now - _TSC_CACHE['loaded_at'] > _TSC_CACHE_TTL_SECONDS:
            data = _load_tsc_map()
            if data[0] or data[1]:
                _TSC_CACHE['data'] = data
                _TSC_CACHE['loaded_at'] = now
            return data
        return _TSC_CACHE['data']


def _load_tsc_map():
    """
    Map TGCLLI and ZCLLI to their TSC values from CTLTrunkGroup (TSC + TSCString)
    and CTLTGDaily (last 14 days).
    Returns (tsc_by_tgclli, tsc_by_zclli), each a dict of upper-cased key -> set of TSCs.
    """
    tsc_by_tgclli = {}
    tsc_by_zclli = {}
    try:
        conn = get_rob_connection()
        cursor = conn.cursor()
        # No network filter: a CTL FGD ZCLLI's TSCs may only be recorded under another network (e.g. CTL ACQ).
        # CTLTGDaily.TSC is NULL for CTL FGD, so CTLTrunkGroup is the main source.
        cursor.execute("""
        DECLARE @MaxTrafficDate date = (SELECT MAX(CAST(TrafficDate AS date)) FROM dbo.CTLTGDaily);
        SELECT DISTINCT TGCLLI, ZCLLI, TSC, TSCString
        FROM dbo.CTLTrunkGroup
        WHERE ISNULL(LTRIM(RTRIM(TSC)), '') <> '' OR ISNULL(LTRIM(RTRIM(TSCString)), '') <> ''
        UNION
        SELECT DISTINCT TGCLLI, ZCLLI, TSC, NULL
        FROM dbo.CTLTGDaily
        WHERE TrafficDate >= DATEADD(day, -13, @MaxTrafficDate)
          AND TSC IS NOT NULL AND LTRIM(RTRIM(TSC)) <> ''
        """)
        rows = cursor.fetchall()
        conn.close()
        for row in rows:
            # TSCString can hold several comma-separated TSCs
            tscs = {t.strip() for t in f"{row.TSC or ''},{row.TSCString or ''}".split(',') if t.strip()}
            if row.TGCLLI:
                tsc_by_tgclli.setdefault(str(row.TGCLLI).strip().upper(), set()).update(tscs)
            if row.ZCLLI:
                tsc_by_zclli.setdefault(str(row.ZCLLI).strip().upper(), set()).update(tscs)
    except Exception as e:
        print(f"Error fetching TSC map: {e}")
    return tsc_by_tgclli, tsc_by_zclli


def _lookup_tsc(tsc_maps, zclli, tgclli):
    tsc_by_tgclli, tsc_by_zclli = tsc_maps
    found = set(tsc_by_tgclli.get(str(tgclli or '').strip().upper(), set()))
    found |= tsc_by_zclli.get(str(zclli or '').strip().upper(), set())
    return sorted(found)


BLOCKING_LABEL_PRIORITY = {'OOS': 0, 'IN_PROGRESS': 1, 'AUGMENT': 2, 'MONITOR': 3, 'OK': 4}


def get_blocking_trunks(planner=None):
    """
    Fetch all unique trunk groups from blocking.sql (past 2 weeks data).
    Returns only the latest date snapshot.
    Includes latest utilization from zdata.
    Multiple rows can share a ZCLLI (e.g. paired IH/AF trunk groups); each row's
    label is computed individually, then the highest-priority label wins per ZCLLI
    so an OOS/AUGMENT sibling is never masked by a healthier one. Filters by planner if specified.
    
    Args:
        planner: Optional planner name to filter results
        
    Returns:
        List of dicts with trunk group metrics, or empty list if no data
    """
    rows = _get_blocking_rows()

    if not rows:
        return []

    # Get the latest utilization map for all trunks
    latest_util_map = get_latest_utilization_map()
    tsc_maps = get_tsc_map()
    
    # Get the latest date from the results
    latest_date = rows[0].ReportDate if rows else None
    
    # Build a candidate dict per row (all rows for the latest date), grouped by ZCLLI
    candidates_by_zclli = {}
    
    for row in rows:
        # Only include records from the latest date
        if row.ReportDate != latest_date:
            continue
        
        # Filter by planner if specified
        if planner and (not hasattr(row, 'Planner') or row.Planner != planner):
            continue
        
        zclli = str(row.ZCLLI or '')
        
        # Extract and convert field values
        goal_util = float(row.GoalUtil) if row.GoalUtil else 0.85  # Already a 0-1 fraction from SQL
        max_util = float(row.TwoWeekMaxUtilization or 0) / 100.0  # Convert to decimal
        ingress_mou = float(row.TwoWeekIngressMOU or 0)
        egress_mou = float(row.TwoWeekEgressMOU or 0)
        overflow = int(row.TwoWeekOvfl or 0)
        dre = int(row.DRE or 0)
        pending = int(row.TotalPending or 0)
        installed = int(row.TotalInstalled or 0)
        active = int(row.TotalActive or 0)
        
        # Calculate blocking filter label based on rules engine logic
        blocking_label = 'MONITOR'  # Default
        max_theoretical_mou = (active / 24.0) * 10000.0 if active > 0 else 0

        # Priority 0: OOS (Out of Service) - Installed/Active mismatch, no recommendation given
        if installed != active:
            blocking_label = 'OOS'
        # Priority 1: IN_PROGRESS (pending changes)
        elif pending > 0:
            blocking_label = 'IN_PROGRESS'
        # Priority 2: AUGMENT (needs capacity) - per EOPS-Network Planning Logics doc
        elif max_util > goal_util and ingress_mou >= 100:
            blocking_label = 'AUGMENT'
        # Priority 2.5: High MOU override - actual MOUs exceed theoretical max for active DS0s
        elif (ingress_mou + egress_mou) > max_theoretical_mou and active > 0:
            blocking_label = 'AUGMENT'
        # Priority 3: OK (no action needed)
        else:
            # NO_ACTION path 1: utilization at/below goal (doc condition is inclusive, <=)
            if max_util <= goal_util:
                blocking_label = 'OK'
            # NO_ACTION path 2: low ingress
            elif ingress_mou < 100:
                blocking_label = 'OK'
            # DRE_OK path: egress >= 10x ingress, dre > 0, no overflow
            elif egress_mou >= (10 * ingress_mou) and dre > 0 and overflow == 0:
                blocking_label = 'OK'
            # DRE Protecting Ingress path: existing DRE capacity (1 DRE = 450 MOU) covers ingress
            elif (dre * 450) >= ingress_mou and ingress_mou > 0:
                blocking_label = 'OK'
            # else: falls through to default MONITOR - matches doc's Condition B (over goal, no augment override met)
        
        candidate = {
            'zclli': zclli,
            'oc_name': str(row.OCNAME or ''),
            'planner': str(row.Planner or ''),
            'lata': str(row.LATA or ''),
            'state': str(row.ST or ''),
            'total_active': int(row.TotalActive or 0),
            'dre': int(row.DRE or 0),
            'pct_orig': float(row.PctOrig or 0),  # Already in percentage format from SQL
            'two_week_ovfl': int(row.TwoWeekOvfl or 0),
            'two_week_defl': int(row.TwoWeekDefl or 0),
            'max_2week_util': float(row.TwoWeekMaxUtilization or 0),
            'goal_util': float(row.GoalUtil or 85),
            'planned_cost_per_t1': float(row.PlannedCostPerT1 or 0),  # Cost per T1 (24 DS0s)
            'first_trunk_group': str(row.FirstTrunkGroup or zclli),
            'tsc_list': _lookup_tsc(tsc_maps, zclli, row.FirstTrunkGroup),
            'latest_util': latest_util_map.get(str(row.FirstTrunkGroup or zclli), {}).get('latest_util', 0),  # Latest util as decimal 0-1
            'latest_util_date': latest_util_map.get(str(row.FirstTrunkGroup or zclli), {}).get('latest_date'),  # Latest util date
            'days_high': latest_util_map.get(str(row.FirstTrunkGroup or zclli), {}).get('days_high', 0),  # Days >= 75%
            'ingress_mou': ingress_mou,
            'egress_mou': egress_mou,
            'overflow': overflow,
            'total_installed': installed,
            'total_active': active,
            'total_pending': pending,
            'blocking_label': blocking_label,
            'report_date': str(row.ReportDate)[:10] if row.ReportDate else None,
            'notes': row.Notes,
            'note_date': str(row.NoteDate)[:10] if row.NoteDate else None,
        }
        
        # Keep the highest-priority label per ZCLLI (OOS beats AUGMENT beats MONITOR beats OK, etc.)
        existing = candidates_by_zclli.get(zclli)
        if existing is None or BLOCKING_LABEL_PRIORITY[blocking_label] < BLOCKING_LABEL_PRIORITY[existing['blocking_label']]:
            candidates_by_zclli[zclli] = candidate
    
    return list(candidates_by_zclli.values())


def get_disconnect_trunks(planner=None):
    """
    Fetch all disconnect opportunities from Query/disconnect.sql (SWATStrategicPlanning.dbo.DiscoReport).
    Applies disconnect filter label logic based on needed_disco and savings.
    Uses pre-calculated NeededDisco and NetSavingsIfFullDisco from SQL.
    Returns only the latest ReportDate snapshot, filtered by planner if specified.
    
    Args:
        planner: Optional planner name to filter results
        
    Returns:
        List of dicts with disconnect opportunity metrics, or empty list if no data
    """
    rows = _get_disconnect_rows()

    if not rows:
        return []

    # Get the latest report date from the results (rows are ordered by ReportDate DESC)
    latest_date = rows[0].ReportDate if hasattr(rows[0], 'ReportDate') else None
    
    tsc_maps = get_tsc_map()

    # Process rows and apply disconnect filter labels
    opportunities = []
    
    for row in rows:
        # Only include records from the latest snapshot
        if latest_date is not None and hasattr(row, 'ReportDate') and row.ReportDate != latest_date:
            continue
        
        # Filter by planner if specified
        if planner and (not hasattr(row, 'Planner') or row.Planner != planner):
            continue
        
        # Extract values from SQL. NeededDisco is NEGATIVE in DiscoReport when there is a
        # real disconnect opportunity (e.g. -168 DS0s to disconnect); 0/positive means none.
        raw_needed_disco = int(row.NeededDisco or 0) if hasattr(row, 'NeededDisco') else 0
        needed_disco = abs(raw_needed_disco) if raw_needed_disco < 0 else 0
        
        # Savings is the pre-calculated positive dollar figure for the needed disconnect
        # (NetSavingsIfFullDisco is a different, unrelated "disconnect everything" projection).
        net_savings = float(row.Savings or 0) if hasattr(row, 'Savings') else float(needed_disco) * float(row.CostPerT1 or 0)
        
        pending_disco = int(row.Pending or 0)  # Pending add/disco combined
        
        # Disconnect filter label logic (priority-based)
        disconnect_label = 'OK'
        
        if pending_disco < 0:
            # IN_PROGRESS: already pending disconnections in process
            disconnect_label = 'IN_PROGRESS'
        elif needed_disco > 0:
            # Has opportunity to disconnect
            if net_savings > 0:
                disconnect_label = 'SAVINGS_OPPORTUNITY'
            else:
                disconnect_label = 'NON_SAVING_OPPORTUNITY'
        
        # Active/required DS0s and goal DS0s are pre-calculated in the report
        active_ds0s = int(row.Active or 0) if hasattr(row, 'Active') else 0
        required_ds0s = int(row.Required or 0) if hasattr(row, 'Required') else 0
        active_after_pending = int(row.ActiveAfterPending or 0) if hasattr(row, 'ActiveAfterPending') else active_ds0s
        
        goal_ds0s = int(row.GoalDS0s or 0) if hasattr(row, 'GoalDS0s') else max(active_ds0s - needed_disco, 0)
        
        # Current utilization % from SQL (stored as a 0-1 decimal, so convert to a percentage),
        # or calculated from active/required if not available
        if hasattr(row, 'Utilization'):
            util_raw = float(row.Utilization or 0)
            utilization_pct = util_raw * 100 if util_raw <= 1 else util_raw
        else:
            utilization_pct = (active_ds0s / required_ds0s * 100) if required_ds0s > 0 else 0
        
        opportunities.append({
            'switch': row.Switch if hasattr(row, 'Switch') else '',
            'zclli': row.ZCLLI,
            'tgclli': row.TGCLLI,
            'tsc_list': _lookup_tsc(tsc_maps, row.ZCLLI, row.TGCLLI),
            'oc_name': row.OCName if hasattr(row, 'OCName') else '',
            'planner': row.Planner if hasattr(row, 'Planner') else '',
            'lata': row.LATA if hasattr(row, 'LATA') else '',
            'state': row.ST if hasattr(row, 'ST') else '',
            'active': active_ds0s,
            'active_after_pending': active_after_pending,
            'installed': int(row.Installed or 0) if hasattr(row, 'Installed') else active_ds0s,
            'required_num': required_ds0s,
            'goal_ds0s': goal_ds0s,
            'needed_disco': needed_disco,
            'net_savings': net_savings,
            'cost_per_t1': float(row.CostPerT1 or 0) if hasattr(row, 'CostPerT1') else 0,
            'pending': int(row.Pending or 0) if hasattr(row, 'Pending') else 0,
            'dre': int(row.DRE or 0) if hasattr(row, 'DRE') else 0,
            'node_type': str(row.NodeType or '') if hasattr(row, 'NodeType') else '',
            'utilization_pct': utilization_pct,
            'latest_week': str(row.ReportDate)[:10] if hasattr(row, 'ReportDate') and row.ReportDate else None,
            'disconnect_label': disconnect_label,
            'notes': row.PlannerNotes,
            'note_date': str(row.NoteDate)[:10] if row.NoteDate else None,
        })
    
    return opportunities


def get_disconnect_summary(planner=None):
    """
    Aggregate disconnect KPIs from disconnect opportunities.
    Returns total savings and count by label.
    """
    opportunities = get_disconnect_trunks(planner)
    
    if not opportunities:
        return {
            'total_savings': 0,
            'savings_count': 0,
            'non_saving_count': 0,
            'in_progress_count': 0,
            'ok_count': 0,
        }
    
    total_savings = sum(o['net_savings'] for o in opportunities)
    savings_count = sum(1 for o in opportunities if o['disconnect_label'] == 'SAVINGS_OPPORTUNITY')
    non_saving_count = sum(1 for o in opportunities if o['disconnect_label'] == 'NON_SAVING_OPPORTUNITY')
    in_progress_count = sum(1 for o in opportunities if o['disconnect_label'] == 'IN_PROGRESS')
    ok_count = sum(1 for o in opportunities if o['disconnect_label'] == 'OK')
    
    return {
        'total_savings': int(total_savings),
        'savings_count': savings_count,
        'non_saving_count': non_saving_count,
        'in_progress_count': in_progress_count,
        'ok_count': ok_count,
    }


def get_ai_insight(zclli: str):
    """
    Generate AI insight for a specific trunk group (ZCLLI).
    Analyzes 4 months (26 weeks) of trend data to generate recommendations.
    Uses P95 PERCENTILE utilization for recommendations - industry-standard approach.
    Uses per-trunk GoalUtilization from database (0.70, 0.75, 0.85, or 1.00).
    
    Key Logic:
    - P95 percentile covers 95% of traffic patterns, ignores top 5% outlier spikes
    - Better than peak (no over-provisioning for rare events) 
    - Better than average (protects against sustained high-load periods)
    - Per-trunk goal determines target utilization for each trunk
    - If ingress < 30% and augment needed, check DRE capacity first
    
    Args:
        zclli: Trunk group CLLI identifier
        
    Returns:
        Dict with AI insight data or None if trunk not found
    """
    from .ai_insights import generate_ai_insight as gen_ai
    
    # Get all trunks to find the one with matching ZCLLI
    all_trunks = get_blocking_trunks()
    trunk = None
    for t in all_trunks:
        if t['zclli'] == zclli:
            trunk = t
            break
    
    if not trunk:
        return None
    
    # Get 4-month (26 weeks) trend data for this trunk using TGCLLI
    tgclli = trunk.get('first_trunk_group', zclli)
    trend_data = get_trend_data(tgclli, mode='blocking')
    if not trend_data or not trend_data.get('series'):
        return None
    
    # Extract 4-month trend analysis
    series = trend_data.get('series', {})
    util_trend = series.get('util', [])  # 26 weeks of utilization percentages (0-100)
    ingress_mou_trend = series.get('ingress_mou', [])
    egress_mou_trend = series.get('egress_mou', [])
    
    # ===== ENHANCED: Analyze 4 months of data for sustainable high utilization =====
    
    if len(util_trend) == 0:
        return None
    
    # Calculate 4-month statistics
    peak_4month_util = max(util_trend)
    avg_4month_util = sum(util_trend) / len(util_trend)
    median_util = sorted(util_trend)[len(util_trend) // 2]  # Median utilization
    
    # High utilization days (>= 75%) in 4 months for risk assessment
    high_util_days_4month = sum(1 for u in util_trend if u >= 75)
    pct_high_util_days = (high_util_days_4month / len(util_trend)) * 100
    
    # Trend analysis: Compare first third vs last third of 4-month period for growth rate
    third_len = max(1, len(util_trend) // 3)
    first_third_avg = sum(util_trend[:third_len]) / third_len if third_len > 0 else util_trend[0]
    last_third_avg = sum(util_trend[-third_len:]) / third_len if third_len > 0 else util_trend[-1]
    growth_rate = ((last_third_avg - first_third_avg) / first_third_avg * 100) if first_third_avg > 0 else 0
    
    # Determine trend verdict and text from 4-month trend
    trend_verdict = 'stable'
    trend_text = 'Utilization trend is stable'
    
    if growth_rate > 10:
        trend_verdict = 'rising'
        trend_text = f'4-month trend shows rising utilization (+{growth_rate:.1f}% growth). Active capacity planning recommended.'
    elif growth_rate < -10:
        trend_verdict = 'declining'
        trend_text = f'4-month trend shows declining utilization ({growth_rate:.1f}% change). Disconnect opportunities may exist.'
    
    # Calculate average MOUs from trend (ingress/egress percentages)
    total_ingress_mou = sum(ingress_mou_trend) if ingress_mou_trend else 0
    total_egress_mou = sum(egress_mou_trend) if egress_mou_trend else 0
    total_mou = total_ingress_mou + total_egress_mou
    
    ingress_pct = (total_ingress_mou / total_mou * 100) if total_mou > 0 else 50
    egress_pct = (total_egress_mou / total_mou * 100) if total_mou > 0 else 50
    
    # ===== KEY FIX: Use P95 Percentile utilization (not peak) for recommendations =====
    # Rationale: Peak utilization on rare days should not drive capacity decisions
    # P95 percentile = covers 95% of traffic patterns, ignores top 5% outlier spikes
    # This is industry-standard for capacity planning (SLAs typically guarantee 95% uptime)
    # Much better than peak (no over-provisioning) and better than average (protects spikes)
    
    # Calculate P95 percentile utilization
    sorted_utils = sorted(util_trend)
    p95_index = int(len(sorted_utils) * 0.95)
    p95_util = sorted_utils[p95_index]
    
    # Use P95 for recommendation - covers 95% of traffic patterns
    # Convert from percentage (0-100) to decimal (0-1)
    recommendation_util_to_use = p95_util / 100
    utilization_source = "p95_percentile"
    
    # Call AI insight generator with 4-month metrics
    insight = gen_ai(
        zclli=zclli,
        active_ds0=float(trunk.get('total_active', 0)),
        current_util=recommendation_util_to_use,
        threshold=float(trunk.get('goal_util', 0.75)),
        trend_verdict=trend_verdict,
        trend_text=trend_text,
        ingress_pct=ingress_pct,
        existing_dre=float(trunk.get('dre', 0)),
        ingress_mou=float(trunk.get('ingress_mou', 0)),
        egress_mou=float(trunk.get('egress_mou', 0)),
        overflow=float(trunk.get('overflow', 0)),
        installed_ds0=float(trunk.get('total_installed', 0)),
    )
    
    # Add additional 4-month metrics to response for UI display
    if insight:
        insight['peak_4month_util'] = peak_4month_util
        insight['avg_4month_util'] = avg_4month_util
        insight['median_util'] = median_util
        insight['p95_percentile_util'] = p95_util
        insight['high_util_days'] = high_util_days_4month
        insight['pct_high_util_days'] = pct_high_util_days
        insight['growth_rate'] = growth_rate
        insight['ingress_pct'] = ingress_pct
        insight['egress_pct'] = egress_pct
        insight['utilization_source'] = utilization_source  # Track which utilization was used
        
        # Add context note explaining P95 percentile approach
        insight['recommendation_note'] = (
            f"Recommendation based on P95 percentile ({p95_util:.0f}%) utilization. "
            f"This approach covers 95% of traffic patterns while ignoring top 5% outlier spikes. "
            f"Peak: {peak_4month_util:.0f}%, Average: {avg_4month_util:.0f}%, P95: {p95_util:.0f}%"
        )
    
    return insight


def get_disconnect_ai_insight(zclli: str):
    """
    Generate AI insight for a disconnect-side trunk group (ZCLLI).
    Mirrors get_ai_insight() but sources utilization history from the disconnect
    dataset (disconnect-zdata.sql: daily CTLTGDaily traffic by ZCLLI) instead of
    the blocking dataset, so trunk groups absent from BlockingReport can still
    get a recommendation as long as they have disconnect opportunity data.
    
    Args:
        zclli: Trunk group CLLI identifier
        
    Returns:
        Dict with AI insight data or None if trunk/trend not found
    """
    from .ai_insights import generate_ai_insight as gen_ai
    
    all_trunks = get_disconnect_trunks()
    trunk = None
    for t in all_trunks:
        if t['zclli'] == zclli:
            trunk = t
            break
    
    if not trunk:
        return None
    
    trend_data = get_trend_data(trunk.get('tgclli', zclli), mode='disconnect', zclli=zclli)
    if not trend_data or not trend_data.get('series'):
        return None
    
    series = trend_data.get('series', {})
    util_trend = [u for u in series.get('util', []) if u is not None]
    ingress_mou_trend = [v for v in series.get('ingress_mou', []) if v is not None]
    egress_mou_trend = [v for v in series.get('egress_mou', []) if v is not None]
    overflow_trend = [v for v in series.get('overflow', []) if v is not None]
    
    if not util_trend:
        return None
    
    # Same 4-month/P95 statistics as blocking, computed from daily disconnect traffic
    peak_util = max(util_trend)
    avg_util = sum(util_trend) / len(util_trend)
    median_util = sorted(util_trend)[len(util_trend) // 2]
    high_util_days = sum(1 for u in util_trend if u >= 75)
    pct_high_util_days = (high_util_days / len(util_trend)) * 100
    
    third_len = max(1, len(util_trend) // 3)
    first_third_avg = sum(util_trend[:third_len]) / third_len
    last_third_avg = sum(util_trend[-third_len:]) / third_len
    growth_rate = ((last_third_avg - first_third_avg) / first_third_avg * 100) if first_third_avg > 0 else 0
    
    trend_verdict = 'stable'
    trend_text = 'Utilization trend is stable'
    if growth_rate > 10:
        trend_verdict = 'rising'
        trend_text = f'Trend shows rising utilization (+{growth_rate:.1f}% growth). Active capacity planning recommended.'
    elif growth_rate < -10:
        trend_verdict = 'declining'
        trend_text = f'Trend shows declining utilization ({growth_rate:.1f}% change). Disconnect opportunities may exist.'
    
    total_ingress_mou = sum(ingress_mou_trend)
    total_egress_mou = sum(egress_mou_trend)
    total_mou = total_ingress_mou + total_egress_mou
    ingress_pct = (total_ingress_mou / total_mou * 100) if total_mou > 0 else 50
    egress_pct = (total_egress_mou / total_mou * 100) if total_mou > 0 else 50
    
    sorted_utils = sorted(util_trend)
    p95_index = min(int(len(sorted_utils) * 0.95), len(sorted_utils) - 1)
    p95_util = sorted_utils[p95_index]
    recommendation_util_to_use = p95_util / 100
    
    # Goal Util is authoritative from DiscoReport (see disconnect-zdata.sql) - surfaced explicitly
    # below since it's the key threshold driving the augment/disconnect recommendation.
    goal_util = float(trend_data.get('goal_util', 0.75))
    
    insight = gen_ai(
        zclli=zclli,
        active_ds0=float(trunk.get('active', 0)),
        current_util=recommendation_util_to_use,
        threshold=goal_util,
        trend_verdict=trend_verdict,
        trend_text=trend_text,
        ingress_pct=ingress_pct,
        existing_dre=float(trunk.get('dre', 0)),
        ingress_mou=total_ingress_mou,
        egress_mou=total_egress_mou,
        overflow=sum(overflow_trend),
        installed_ds0=float(trunk.get('installed', trunk.get('active', 0))),
    )
    
    if insight:
        insight['peak_4month_util'] = peak_util
        insight['avg_4month_util'] = avg_util
        insight['median_util'] = median_util
        insight['p95_percentile_util'] = p95_util
        insight['high_util_days'] = high_util_days
        insight['pct_high_util_days'] = pct_high_util_days
        insight['growth_rate'] = growth_rate
        insight['ingress_pct'] = ingress_pct
        insight['egress_pct'] = egress_pct
        insight['utilization_source'] = 'p95_percentile'
        insight['goal_util'] = goal_util
        insight['goal_util_pct'] = round(goal_util * 100, 1)
        insight['recommendation_note'] = (
            f"Recommendation based on P95 percentile ({p95_util:.0f}%) utilization from daily disconnect traffic, "
            f"against a goal utilization of {goal_util * 100:.0f}%. "
            f"Peak: {peak_util:.0f}%, Average: {avg_util:.0f}%, P95: {p95_util:.0f}%"
        )
    
    return insight

