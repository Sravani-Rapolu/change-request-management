import pandas as pd

from src.data import DatasetConfig, build_training_frame, group_by_incident, load_tickets_file


def test_build_training_frame_filters_empty():
    df = pd.DataFrame(
        {
            "short_description": ["vpn broken", ""],
            "description": ["cannot connect", ""],
            "priority": ["high", "low"],
            "recommended_workflow": ["network_troubleshoot", ""],
        }
    )

    X, y = build_training_frame(
        df,
        DatasetConfig(
            text_columns=["short_description", "description", "priority"],
            target_column="recommended_workflow",
        ),
    )

    assert len(X) == 1
    assert y.iloc[0] == "network_troubleshoot"


def test_build_training_frame_with_metadata_columns():
    df = pd.DataFrame(
        {
            "short_description": ["vpn broken"],
            "description": ["cannot connect"],
            "recommended_workflow": ["network_troubleshoot"],
            "CI": ["srv-app-01"],
            "Company": ["Acme"],
        }
    )

    X, y = build_training_frame(
        df,
        DatasetConfig(
            text_columns=["short_description", "description"],
            target_column="recommended_workflow",
        ),
        metadata_columns=["CI", "Company"],
    )

    assert len(X) == 1
    assert "srv app 01" in X.iloc[0]
    assert "acme" in X.iloc[0]


def test_group_by_incident_aggregates_rows():
    df = pd.DataFrame(
        {
            "Incident_Number": ["INC001", "INC001", "INC002"],
            "Short_Description": ["disk full", "disk full", "vpn issue"],
            "Detailed_Description": ["check /var", "resized partition", "tunnel drops"],
            "Assigned_Group": ["Unix_T3", "Unix_T3", "HAN_T2"],
            "CI": ["srv-01", "srv-01", "vpn-gw"],
            "Company": ["Acme", "Acme", "Globex"],
        }
    )

    result = group_by_incident(
        df,
        text_columns=["Short_Description", "Detailed_Description"],
        target_column="Assigned_Group",
        incident_column="Incident_Number",
        metadata_columns=["CI", "Company"],
    )

    assert len(result) == 2
    inc1 = result[result["Incident_Number"] == "INC001"].iloc[0]
    assert "check /var" in inc1["Detailed_Description"]
    assert "resized partition" in inc1["Detailed_Description"]
    assert inc1["Assigned_Group"] == "Unix_T3"
    assert inc1["CI"] == "srv-01"


def test_load_tickets_file_reads_pipe_delimited_export(tmp_path):
    csv_path = tmp_path / "remedy_export.csv"
    csv_path.write_text(
        '"Short_Description"|"Detailed_Description"|"Description"|"Service_Type"|"Work_Log_Type"|"Assigned_Group"\n'
        '"VPN issue"|"Tunnel drops"|"User cannot connect"|"User Service Restoration"|"13500"|"NetworkOps"\n',
        encoding="utf-8",
    )

    df = load_tickets_file(str(csv_path))

    assert list(df.columns) == [
        "Short_Description",
        "Detailed_Description",
        "Description",
        "Service_Type",
        "Work_Log_Type",
        "Assigned_Group",
    ]
    assert df.iloc[0]["Assigned_Group"] == "NetworkOps"
