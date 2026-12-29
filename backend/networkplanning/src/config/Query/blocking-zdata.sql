-- BLOCKING-ZDATA.SQL
-- Historical blocking data for 6 months by trunk group (TGCLLI)
-- Returns daily utilization breakdown and blocking points per trunk group
-- Parameter: @TGCLLI - FirstTrunkGroup to query

DECLARE @TGCLLI varchar(20) = ?;
DECLARE @Network varchar(20) = 'CTL FGD';
DECLARE @MaxTrafficDate date = (
    SELECT MAX(CAST(TrafficDate AS date))
    FROM dbo.CTLTGDaily
    WHERE Network = @Network
);

WITH Daily180 AS (
    SELECT
        d.ZCLLI,
        CAST(d.TrafficDate AS date) AS TrafficDate,
        MAX(CAST(d.MAXBU AS float) / NULLIF(d.Active, 0)) AS DailyUtil,
        CASE WHEN SUM(d.Active) > 0 THEN CAST(SUM(d.MAXBU) AS float) / SUM(d.Active) ELSE 0 END AS IngressUtil,
        CASE WHEN SUM(d.Active) > 0 THEN CAST(SUM(d.BHReqd) AS float) / SUM(d.Active) ELSE 0 END AS EgressUtil,
        SUM(d.IngressMOU) AS IngressMOU,
        SUM(d.EgressMOU) AS EgressMOU,
        SUM(d.Overflows) AS Overflows,
        SUM(d.Deflections) AS Deflections,
        MAX(d.Active) AS Active
    FROM dbo.CTLTGDaily d
    WHERE d.Network = @Network
      AND CAST(d.TrafficDate AS date) BETWEEN DATEADD(day, -179, @MaxTrafficDate) AND @MaxTrafficDate
    GROUP BY d.ZCLLI, CAST(d.TrafficDate AS date)
),
TG AS (
    SELECT DISTINCT
        tg.Network,
        tg.Planner,
        tg.Switch,
        tg.TGCLLI,
        tg.ZCLLI,
        tg.OCName,
        tg.ST,
        tg.LATA,
        tg.DRE,
        tg.GoalUtilization,
        ROW_NUMBER() OVER (PARTITION BY tg.ZCLLI ORDER BY tg.Network DESC) AS rn
    FROM dbo.CTLTrunkGroup tg
    WHERE tg.Network = @Network
      AND tg.TGCLLI = @TGCLLI
),
LatestTG AS (
    SELECT Network, Planner, Switch, TGCLLI, ZCLLI, OCName, ST, LATA, DRE, GoalUtilization
    FROM TG WHERE rn = 1
),
BlockingMetrics AS (
    SELECT
        tg.Network,
        tg.Planner,
        tg.Switch,
        tg.TGCLLI,
        tg.ZCLLI,
        tg.OCName,
        tg.ST,
        tg.LATA,
        tg.DRE,
        tg.GoalUtilization,
        d.TrafficDate,
        CAST(ROUND(COALESCE(d.DailyUtil, 0) * 100, 2) AS numeric(10, 2)) AS UtilizationPercent,
        CAST(ROUND(COALESCE(d.IngressUtil, 0) * 100, 2) AS numeric(10, 2)) AS IngressUtilPercent,
        CAST(ROUND(COALESCE(d.EgressUtil, 0) * 100, 2) AS numeric(10, 2)) AS EgressUtilPercent,
        d.DailyUtil,
        d.IngressMOU,
        d.EgressMOU,
        d.Overflows,
        d.Deflections,
        d.Active,
        CASE WHEN d.DailyUtil >= 0.85 THEN 1 ELSE 0 END +
        CASE WHEN d.DailyUtil >= 0.95 THEN 1 ELSE 0 END +
        CASE WHEN d.DailyUtil >= 1.00 THEN 1 ELSE 0 END AS BlockingPoints
    FROM LatestTG tg
    LEFT JOIN Daily180 d
        ON tg.ZCLLI = d.ZCLLI
)
SELECT
    Network,
    Planner,
    Switch,
    TGCLLI,
    ZCLLI,
    OCName,
    ST,
    LATA,
    DRE,
    GoalUtilization,
    TrafficDate,
    UtilizationPercent,
    IngressUtilPercent,
    EgressUtilPercent,
    DailyUtil,
    IngressMOU,
    EgressMOU,
    Overflows,
    Deflections,
    Active,
    BlockingPoints
FROM BlockingMetrics
WHERE TrafficDate IS NOT NULL
ORDER BY Planner, ZCLLI, TrafficDate DESC
