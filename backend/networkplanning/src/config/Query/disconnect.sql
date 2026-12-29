-- DISCONNECT.SQL
-- Disconnect opportunity dataset from the pre-calculated DiscoReport table
-- NeededDisco, GoalDS0s, GoalUtil, Savings and NetSavingsIfFullDisco are computed upstream in SQL

SELECT
    dr.[Network],
    dr.[ReportDate],
    dr.[LATA],
    dr.[ST],
    dr.[Planner],
    dr.[Switch],
    dr.[TGCLLI],
    dr.[ZCLLI],
    dr.[Tandem],
    COALESCE(dr.[FinalTGCLLI], dr.[TGCLLI]) AS FinalTGCLLI,
    COALESCE(dr.[NodeType], '') AS NodeType,
    dr.[OCName],
    dr.[OCNCategory],
    dr.[OCNGroup],
    dr.[AffiliateNetwork],
    COALESCE(dr.[Installed], 0) AS Installed,
    COALESCE(dr.[Active], 0) AS Active,
    COALESCE(dr.[Required], 0) AS Required,
    COALESCE(dr.[Utilization], 0) AS Utilization,
    COALESCE(dr.[Pending], 0) AS Pending,
    COALESCE(dr.[NewTraffic], 0) AS NewTraffic,
    COALESCE(dr.[OverflowToTandem], 0) AS OverflowToTandem,
    COALESCE(dr.[OverflowReceived], 0) AS OverflowReceived,
    COALESCE(dr.[TotalRequired], 0) AS TotalRequired,
    COALESCE(dr.[ActiveAfterPending], 0) AS ActiveAfterPending,
    COALESCE(dr.[UtilizationAfterPending], 0) AS UtilizationAfterPending,
    COALESCE(dr.[DRE], 0) AS DRE,
    CAST(COALESCE(dr.[GoalUtil], 0) AS FLOAT) AS GoalUtil,
    COALESCE(dr.[GoalDS0s], 0) AS GoalDS0s,
    COALESCE(dr.[NeededDisco], 0) AS NeededDisco,
    COALESCE(dr.[CostPerT1], 0) AS CostPerT1,
    COALESCE(dr.[Savings], 0) AS Savings,
    dr.[PlannerNotes],
    dr.[NoteDate],
    COALESCE(dr.[MonthlyIngressMOU], 0) AS MonthlyIngressMOU,
    COALESCE(dr.[MonthlyEgressMOU], 0) AS MonthlyEgressMOU,
    COALESCE(dr.[PercentIngress], 0) AS PercentIngress,
    COALESCE(dr.[OrigVariableSavings], 0) AS OrigVariableSavings,
    COALESCE(dr.[TermVariableSavings], 0) AS TermVariableSavings,
    COALESCE(dr.[TandemCostPerT1], 0) AS TandemCostPerT1,
    COALESCE(dr.[NetSavingsIfFullDisco], 0) AS NetSavingsIfFullDisco,
    COALESCE(dr.[TrunksBehindTGCLLI], 0) AS TrunksBehindTGCLLI,
    COALESCE(dr.[MinDS0sAllowed], 0) AS MinDS0sAllowed,
    COALESCE(dr.[TotalTGCost], 0) AS TotalTGCost
FROM [SWATStrategicPlanning].[dbo].[DiscoReport] dr
WHERE dr.[LATA] IS NOT NULL
  AND CAST(dr.[ReportDate] AS date) >= DATEADD(day, -17, CAST(GETDATE() AS date))
ORDER BY dr.[ReportDate] DESC, dr.[Planner], dr.[LATA], dr.[Tandem], dr.[ZCLLI]
