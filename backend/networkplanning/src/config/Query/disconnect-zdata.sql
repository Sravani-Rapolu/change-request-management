-- DISCONNECT-ZDATA.SQL
-- Daily disconnect trend data for a single ZCLLI, mirroring blocking-zdata.sql's daily cadence.
-- Utilization/MOU/Overflow/Deflections come from daily traffic (CTLTGDaily), same as blocking.
-- NeededDisco/Savings come from the periodic DiscoReport snapshots and are joined onto the
-- matching TrafficDate (sparse - null on days without a report snapshot).
-- Filtered by ZCLLI (not TGCLLI) because DiscoReport rolls multiple trunk groups per ZCLLI up
-- into a literal "Multiple" TGCLLI value, so ZCLLI is the only reliable per-row identifier.
-- Parameter: @ZCLLI - ZCLLI to query

DECLARE @ZCLLI varchar(20) = ?;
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
      AND d.ZCLLI = @ZCLLI
      AND CAST(d.TrafficDate AS date) BETWEEN DATEADD(day, -179, @MaxTrafficDate) AND @MaxTrafficDate
    GROUP BY d.ZCLLI, CAST(d.TrafficDate AS date)
),
TG AS (
    SELECT
        tg.DRE,
        ROW_NUMBER() OVER (ORDER BY tg.Network DESC) AS rn
    FROM dbo.CTLTrunkGroup tg
    WHERE tg.Network = @Network
      AND tg.ZCLLI = @ZCLLI
),
LatestTG AS (
    SELECT DRE FROM TG WHERE rn = 1
),
TGGoalAvg AS (
    -- Average GoalUtilization across ALL trunk groups behind this ZCLLI (fallback only -
    -- DiscoReport's own GoalUtil below is authoritative when available).
    SELECT AVG(tg.GoalUtilization) AS GoalUtilization
    FROM dbo.CTLTrunkGroup tg
    WHERE tg.Network = @Network
      AND tg.ZCLLI = @ZCLLI
),
DiscoByDate AS (
    SELECT
        dr.ReportDate,
        dr.NeededDisco,
        dr.Savings,
        dr.CostPerT1
    FROM [SWATStrategicPlanning].[dbo].[DiscoReport] dr
    WHERE dr.ZCLLI = @ZCLLI
),
LatestDiscoGoal AS (
    -- DiscoReport's GoalUtil is authoritative (same value the disconnect list uses);
    -- CTLTrunkGroup.GoalUtilization is only a fallback when a ZCLLI has no report yet.
    SELECT TOP 1 dr.GoalUtil
    FROM [SWATStrategicPlanning].[dbo].[DiscoReport] dr
    WHERE dr.ZCLLI = @ZCLLI
    ORDER BY dr.ReportDate DESC
),
TGCLLIList AS (
    -- The actual trunk group CLLI(s) behind this ZCLLI (DiscoReport just shows "Multiple" when there's more than one)
    SELECT STUFF((
        SELECT DISTINCT ', ' + tg2.TGCLLI
        FROM dbo.CTLTrunkGroup tg2
        WHERE tg2.Network = @Network AND tg2.ZCLLI = @ZCLLI
        ORDER BY ', ' + tg2.TGCLLI
        FOR XML PATH('')
    ), 1, 2, '') AS TGCLLIList
)
SELECT
    d.TrafficDate,
    CAST(ROUND(COALESCE(d.DailyUtil, 0) * 100, 2) AS numeric(10, 2)) AS UtilizationPercent,
    CAST(ROUND(COALESCE(d.IngressUtil, 0) * 100, 2) AS numeric(10, 2)) AS IngressUtilPercent,
    CAST(ROUND(COALESCE(d.EgressUtil, 0) * 100, 2) AS numeric(10, 2)) AS EgressUtilPercent,
    COALESCE(d.IngressMOU, 0) AS IngressMOU,
    COALESCE(d.EgressMOU, 0) AS EgressMOU,
    COALESCE(d.Overflows, 0) AS Overflows,
    COALESCE(d.Deflections, 0) AS Deflections,
    COALESCE(d.Active, 0) AS Active,
    tg.DRE,
    CAST(COALESCE(goal.GoalUtil, tggoal.GoalUtilization, 0.85) AS FLOAT) AS GoalUtil,
    disco.NeededDisco,
    disco.Savings,
    disco.CostPerT1,
    tgl.TGCLLIList
FROM Daily180 d
LEFT JOIN LatestTG tg ON 1 = 1
LEFT JOIN LatestDiscoGoal goal ON 1 = 1
LEFT JOIN TGGoalAvg tggoal ON 1 = 1
LEFT JOIN TGCLLIList tgl ON 1 = 1
LEFT JOIN DiscoByDate disco ON disco.ReportDate = d.TrafficDate
ORDER BY d.TrafficDate ASC
