from sklearn.feature_extraction.text import TfidfVectorizer
from unittest.mock import Mock

import pytest
from src import config, vector_search

from src.predict import _compose_text, _record_matches_filters, find_similar_cases


def test_compose_text_accepts_generic_summary_for_remedy_columns():
    text_columns = ["Summary*", "Priority*", "Status*"]
    ticket = {"summary": "High CPU alert"}

    composed = _compose_text(ticket, text_columns)

    assert "high cpu alert" in composed


def test_compose_text_accepts_generic_detailed_description():
    text_columns = ["Summary*", "Priority*", "Status*"]
    ticket = {"detailed_description": "Tunnel drops after MFA"}

    composed = _compose_text(ticket, text_columns)

    assert "tunnel drops after mfa" in composed


def test_compose_text_uses_incident_number_lookup_from_reference_records():
    text_columns = ["Summary*", "Priority*", "Status*"]
    ticket = {"incident_number": "INC0001"}
    reference_records = [
        {
            "Incident ID*+": "INC0001",
            "Summary*": "Disk alert on node",
            "Priority*": "High",
            "Status*": "Closed",
            "Assigned Group*+": "WindowsUnix_T2",
        }
    ]

    composed = _compose_text(ticket, text_columns, reference_records=reference_records)

    assert "disk alert on node" in composed
    assert "high" in composed
    assert "closed" in composed


def test_find_similar_cases_tfidf_mode_works_without_faiss():
    vectorizer = TfidfVectorizer().fit(["vpn issue resolved", "linux auth timeout"])

    class _Model:
        named_steps = {"tfidf": vectorizer}

    model_bundle = {
        "model": _Model(),
        "text_columns": ["Description"],
        "reference_texts": ["vpn issue resolved", "linux auth timeout"],
        "reference_labels": ["ADAPTIVE_ServiceDesk", "WindowsUnix_T2"],
        "reference_records": [{"Description": "vpn issue resolved"}, {"Description": "linux auth timeout"}],
    }

    similar = find_similar_cases(
        {"Description": "vpn issue resolved"},
        model_bundle,
        top_n=1,
        retrieval_mode="tfidf",
    )

    assert len(similar) == 1
    assert similar[0].workflow == "ADAPTIVE_ServiceDesk"


def test_find_similar_cases_rejects_invalid_retrieval_mode():
    class _Vectorizer:
        def transform(self, texts):
            return [texts[0]] + ["ref"]

    class _Model:
        named_steps = {"tfidf": _Vectorizer()}

    model_bundle = {
        "model": _Model(),
        "text_columns": ["Description"],
        "reference_texts": ["vpn issue resolved"],
        "reference_labels": ["ADAPTIVE_ServiceDesk"],
        "reference_records": [{"Description": "vpn issue resolved"}],
    }

    try:
        find_similar_cases(
            {"Description": "vpn issue resolved"},
            model_bundle,
            top_n=1,
            retrieval_mode="bogus",
        )
    except ValueError as exc:
        assert "retrieval_mode" in str(exc)
    else:
        raise AssertionError("Expected ValueError for invalid retrieval mode")


def test_record_matches_filters_and_across_fields_or_within_field():
    record = {
        "Assigned_Group": "Network Support",
        "CI": "DEV-001",
        "Customer_Organization": "Acme Corporation",
    }

    assert _record_matches_filters(record, {}) is True
    assert _record_matches_filters(record, {"assigned_group": []}) is True
    assert (
        _record_matches_filters(
            record, {"assigned_group": ["Network Support", "Database Team"], "ci": ["DEV-001"]}
        )
        is True
    )
    assert _record_matches_filters(record, {"ci": ["CI99999"]}) is False
    assert _record_matches_filters(None, {"ci": ["DEV-001"]}) is False


def test_find_similar_cases_applies_advanced_search_filters():
    vectorizer = TfidfVectorizer().fit(["vpn issue resolved", "vpn issue escalated", "linux auth timeout"])

    class _Model:
        named_steps = {"tfidf": vectorizer}

    model_bundle = {
        "model": _Model(),
        "text_columns": ["Description"],
        "reference_texts": ["vpn issue resolved", "vpn issue escalated", "linux auth timeout"],
        "reference_labels": ["ADAPTIVE_ServiceDesk", "WindowsUnix_T2", "WindowsUnix_T2"],
        "reference_records": [
            {"Description": "vpn issue resolved", "Assigned_Group": "ADAPTIVE_ServiceDesk"},
            {"Description": "vpn issue escalated", "Assigned_Group": "WindowsUnix_T2"},
            {"Description": "linux auth timeout", "Assigned_Group": "WindowsUnix_T2"},
        ],
    }

    similar = find_similar_cases(
        {"Description": "vpn issue"},
        model_bundle,
        top_n=5,
        retrieval_mode="tfidf",
        filters={"assigned_group": ["WindowsUnix_T2"]},
    )

    assert similar
    assert all(s.workflow == "WindowsUnix_T2" for s in similar)
    assert all(s.record["Assigned_Group"] == "WindowsUnix_T2" for s in similar)


def test_find_similar_cases_returns_empty_when_filters_match_nothing():
    vectorizer = TfidfVectorizer().fit(["vpn issue resolved"])

    class _Model:
        named_steps = {"tfidf": vectorizer}

    model_bundle = {
        "model": _Model(),
        "text_columns": ["Description"],
        "reference_texts": ["vpn issue resolved"],
        "reference_labels": ["ADAPTIVE_ServiceDesk"],
        "reference_records": [{"Description": "vpn issue resolved", "Assigned_Group": "ADAPTIVE_ServiceDesk"}],
    }

    similar = find_similar_cases(
        {"Description": "vpn issue resolved"},
        model_bundle,
        top_n=5,
        retrieval_mode="tfidf",
        filters={"assigned_group": ["Nonexistent_Group"]},
    )

    assert similar == []


def test_ipcenter_index_routing_and_exact_lookup(monkeypatch):
    monkeypatch.setattr(config, "DATABRICKS_VS_ENDPOINT_NAME", "shared_endpoint")
    assert vector_search.index_settings("Remedy")["endpoint"] == "shared_endpoint"
    assert vector_search.index_settings("IPCenter")["endpoint"] == "shared_endpoint"
    monkeypatch.setattr(config, "IPCENTER_DATABRICKS_VS_INDEX_NAME", "catalog.schema.ipcenter_index")
    columns = ["incident_number", "ipradar_id", "search_text", "assigned_group"]
    monkeypatch.setattr(config, "IPCENTER_DATABRICKS_VS_COLUMNS", columns)
    client = Mock()
    index = client.get_index.return_value
    index.similarity_search.side_effect = [
        {"result": {"data_array": [["123", "456", "host recovered", "Operations", 0.8]]}},
        {"result": {"data_array": []}},
        {"result": {"data_array": [["123", "456", "host recovered", "Operations", 0.8]]}},
    ]
    monkeypatch.setattr(vector_search, "_vs_client", client)
    monkeypatch.setattr(vector_search, "_index_cache", {})
    rows = vector_search.query_similar_rows("host alert", 5, source="IPCenter", filters={"assigned_group": ["Operations"]})
    assert rows[0]["_score"] == 0.8
    client.get_index.assert_called_once_with(endpoint_name="shared_endpoint", index_name="catalog.schema.ipcenter_index")
    assert index.similarity_search.call_args.kwargs["filters"] == {"assigned_group": ["Operations"]}
    record = vector_search.find_incident_record("456", "IPCenter")
    assert record["incident_number"] == "123"
    assert index.similarity_search.call_args.kwargs["filters"] == {"ipradar_id": "456"}


def test_databricks_ipcenter_retrieval_does_not_require_local_corpus(monkeypatch):
    monkeypatch.setattr(config, "USE_DATABRICKS_VECTOR_SEARCH", True)
    monkeypatch.setattr(config, "IPCENTER_DATABRICKS_VS_INDEX_NAME", "catalog.schema.ipcenter_index")
    query = Mock(return_value=[{"assigned_group": "Operations", "search_text": "host recovered", "_score": 0.9}])
    monkeypatch.setattr(vector_search, "query_similar_rows", query)
    bundle = {"model": None, "text_columns": ["IPradar_Description", "LogEntry"]}
    results = find_similar_cases(
        {"description": "host alert"}, bundle, top_n=10, retrieval_mode="databricks", source="IPCenter",
        filters={"assigned_group": ["Operations"], "customer_organization": ["Acme"]},
    )
    assert results[0].source == "databricks"
    assert results[0].workflow == "Operations"
    query.assert_called_once_with("host alert", 10, source="IPCenter", filters={"assigned_group": ["Operations"], "company": ["Acme"]})


def _local_bundle():
    vectorizer = TfidfVectorizer().fit(["vpn issue resolved"])

    class _Model:
        named_steps = {"tfidf": vectorizer}

    return {
        "model": _Model(),
        "text_columns": ["Description"],
        "reference_texts": ["vpn issue resolved"],
        "reference_labels": ["ADAPTIVE_ServiceDesk"],
        "reference_records": [{"Description": "vpn issue resolved"}],
    }


@pytest.mark.parametrize("mode", ["faiss", "tfidf"])
def test_local_modes_rejected_when_local_search_disabled(monkeypatch, mode):
    monkeypatch.setattr(config, "LOCAL_VECTOR_SEARCH_ENABLED", False)
    with pytest.raises(ValueError, match="local vector search"):
        find_similar_cases({"Description": "vpn issue"}, _local_bundle(), retrieval_mode=mode)


def test_auto_mode_requires_databricks_when_local_search_disabled(monkeypatch):
    monkeypatch.setattr(config, "LOCAL_VECTOR_SEARCH_ENABLED", False)
    monkeypatch.setattr(config, "USE_DATABRICKS_VECTOR_SEARCH", False)
    with pytest.raises(ValueError, match="local vector search is disabled"):
        find_similar_cases({"Description": "vpn issue"}, _local_bundle(), retrieval_mode="auto")


def test_auto_mode_does_not_fall_back_locally_when_databricks_fails(monkeypatch):
    monkeypatch.setattr(config, "LOCAL_VECTOR_SEARCH_ENABLED", False)
    monkeypatch.setattr(config, "USE_DATABRICKS_VECTOR_SEARCH", True)
    monkeypatch.setattr(config, "DATABRICKS_VS_ENDPOINT_NAME", "endpoint")
    monkeypatch.setattr(config, "DATABRICKS_VS_INDEX_NAME", "catalog.schema.remedy")
    monkeypatch.setattr(vector_search, "query_similar_rows", Mock(side_effect=RuntimeError("boom")))
    with pytest.raises(ValueError, match="Databricks Vector Search retrieval failed"):
        find_similar_cases({"Description": "vpn issue"}, _local_bundle(), retrieval_mode="auto")


def test_auto_mode_returns_empty_without_local_fallback_when_index_has_no_rows(monkeypatch):
    monkeypatch.setattr(config, "LOCAL_VECTOR_SEARCH_ENABLED", False)
    monkeypatch.setattr(config, "USE_DATABRICKS_VECTOR_SEARCH", True)
    monkeypatch.setattr(config, "DATABRICKS_VS_ENDPOINT_NAME", "endpoint")
    monkeypatch.setattr(config, "DATABRICKS_VS_INDEX_NAME", "catalog.schema.remedy")
    monkeypatch.setattr(vector_search, "query_similar_rows", Mock(return_value=[]))
    assert find_similar_cases({"Description": "vpn issue"}, _local_bundle(), retrieval_mode="auto") == []


def test_explicit_databricks_mode_does_not_silently_fallback(monkeypatch):
    monkeypatch.setattr(config, "USE_DATABRICKS_VECTOR_SEARCH", True)
    monkeypatch.setattr(config, "IPCENTER_DATABRICKS_VS_INDEX_NAME", "")
    bundle = {"model": None, "text_columns": ["IPradar_Description"]}
    with pytest.raises(ValueError, match="not enabled/configured for IPCenter"):
        find_similar_cases({"IPradar_Description": "host alert"}, bundle, retrieval_mode="databricks", source="IPCenter")
