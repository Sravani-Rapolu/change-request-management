-- BLOCKING.SQL
-- Blocking report data for past 2 weeks
-- Returns pre-calculated BlockingPoints from BlockingReport table with per-trunk GoalUtilization

SELECT 
    br.[Network],
    br.[ReportDate],
    br.[Planner],
    br.[BlockingPoints],
    br.[LATA],
    br.[ST],
    br.[ZCLLI],
    br.[OCNAME],
    br.[TGType],
    br.[TrunkGroupCount],
    br.[FirstSwitch],
    br.[FirstTrunkGroup],
    br.[AffiliateNetwork],
    br.[TotalInstalled],
    br.[TotalActive],
    br.[TotalPending],
    br.[DRE],
    br.[TwoWeekIngressMOU],
    br.[TwoWeekEgressMOU],
    br.[PctOrig],
    br.[TwoWeekOvfl],
    br.[TwoWeekDefl],
    br.[PlannedCostPerT1],
    br.[TwoWeekMaxUtilization],
    CAST(COALESCE(tg.GoalUtilization, 0.85) AS FLOAT) AS [GoalUtil],
    br.[Notes],
    br.[NoteDate]
FROM [SWATStrategicPlanning].[dbo].[BlockingReport] br
LEFT JOIN [SWATStrategicPlanning].[dbo].[CTLTrunkGroup] tg
    ON br.[FirstTrunkGroup] = tg.[TGCLLI]
    AND br.[Network] = tg.[Network]
WHERE br.[ReportDate] >= DATEADD(day, -30, CAST(GETDATE() AS date))
ORDER BY br.[ReportDate] DESC, br.[Planner], br.[BlockingPoints] DESC
