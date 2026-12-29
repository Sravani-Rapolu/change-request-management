import pytest
import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer

import src.classify_source as classify_source
from src.classify_source import classify_incident_source, classify_source_by_text


def _bundle(texts: list[str]) -> dict:
    vectorizer = TfidfVectorizer().fit(texts)

    class _Model:
        named_steps = {"tfidf": vectorizer}

    return {"model": _Model(), "reference_texts": texts}


def test_classify_incident_source_requires_a_value():
    with pytest.raises(ValueError):
        classify_incident_source("   ")


def test_classify_incident_source_matches_ipcenter_reference_record():
    ipcenter_records = [{"IPim_ID": "2235050", "IPradar_Description": "Failover event"}]

    result = classify_incident_source("2235050", ipcenter_reference_records=ipcenter_records)

    assert result.source == "IPCenter"
    assert result.verified is True
    assert result.method == "reference_lookup"
    assert result.confidence == 1.0


def test_classify_incident_source_matches_remedy_reference_record():
    remedy_records = [{"Incident_Number": "INC000005423710", "Short_Description": "VPN issue"}]

    result = classify_incident_source("INC000005423710", remedy_reference_records=remedy_records)

    assert result.source == "Remedy"
    assert result.verified is True
    assert result.method == "reference_lookup"


def test_classify_incident_source_falls_back_to_remedy_pattern():
    result = classify_incident_source("INC000009999999")

    assert result.source == "Remedy"
    assert result.verified is False
    assert result.method == "pattern"


def test_classify_incident_source_falls_back_to_ipcenter_pattern():
    result = classify_incident_source("8168941")

    assert result.source == "IPCenter"
    assert result.verified is False
    assert result.method == "pattern"


def test_classify_incident_source_unknown_format():
    result = classify_incident_source("TICKET-ABC")

    assert result.source == "Unknown"
    assert result.confidence == 0.0
    assert result.verified is False


def test_classify_source_by_text_requires_a_value():
    with pytest.raises(ValueError):
        classify_source_by_text("   ")


def test_classify_source_by_text_picks_the_stronger_corpus_match():
    remedy_bundle = _bundle(["vpn tunnel drops after mfa", "disk alert on windows node"])
    ipcenter_bundle = _bundle(["vmware hostsystem failover event detected", "meraki security appliance alert"])

    result = classify_source_by_text(
        "VPN tunnel drops immediately after MFA succeeds",
        remedy_bundle=remedy_bundle,
        ipcenter_bundle=ipcenter_bundle,
    )

    assert result.source == "Remedy"
    assert result.method == "text_similarity"
    assert result.verified is False
    assert 0.5 <= result.confidence <= 1.0
    assert result.similarity_scores["Remedy"] > result.similarity_scores["IPCenter"]


def test_classify_source_by_text_unknown_when_no_corpus_available():
    result = classify_source_by_text("some incident text")

    assert result.source == "Unknown"
    assert result.confidence == 0.0
    assert result.method == "text_similarity"


def test_classify_source_by_text_reuses_query_embedding_for_both_faiss_bundles(monkeypatch):
    calls = []

    def _embed(texts):
        calls.append(texts)
        return np.array([[1.0, 0.0]], dtype=np.float32)

    monkeypatch.setattr(classify_source, "compute_embeddings", _embed)
    monkeypatch.setattr(
        classify_source,
        "search_faiss_index",
        lambda _index, _query, _k: ([0], [0.2]),
    )
    remedy_bundle = {"faiss_index": object(), "reference_texts": ["remedy text"]}
    ipcenter_bundle = {"faiss_index": object(), "reference_texts": ["ipcenter text"]}

    classify_source_by_text(
        "incident details",
        remedy_bundle=remedy_bundle,
        ipcenter_bundle=ipcenter_bundle,
    )

    assert calls == [["incident details"]]


def test_best_corpus_similarity_caches_tfidf_reference_vectors(monkeypatch):
    texts = ["vpn tunnel drops", "database backup failed"]
    bundle = _bundle(texts)
    vectorizer = bundle["model"].named_steps["tfidf"]
    original_transform = vectorizer.transform
    reference_transform_count = 0

    def _track_transform(values):
        nonlocal reference_transform_count
        if values is texts:
            reference_transform_count += 1
        return original_transform(values)

    monkeypatch.setattr(vectorizer, "transform", _track_transform)

    classify_source._best_corpus_similarity("vpn tunnel issue", bundle)
    classify_source._best_corpus_similarity("backup failure", bundle)

    assert reference_transform_count == 1


def test_classify_ipcenter_from_live_index():
    result = classify_incident_source("123", ipcenter_exists_fn=lambda value: value == "123")
    assert result.source == "IPCenter"
    assert result.verified is True


def test_ipcenter_lookup_failure_retains_local_fallback():
    def unavailable(_value):
        raise RuntimeError("index unavailable")
    result = classify_incident_source("123", ipcenter_reference_records=[{"IPim_ID": "123"}], ipcenter_exists_fn=unavailable)
    assert result.source == "IPCenter"
    assert result.verified is True


def test_classify_text_uses_both_remote_scores_without_local_embeddings(monkeypatch):
    def unexpected(_texts):
        raise AssertionError("Local embeddings should not be needed")
    monkeypatch.setattr(classify_source, "compute_embeddings", unexpected)
    result = classify_source_by_text("host alert", remedy_score_fn=lambda _text: 0.2, ipcenter_score_fn=lambda _text: 0.8)
    assert result.source == "IPCenter"
    assert result.confidence == 0.8


def test_classify_text_does_not_infer_source_from_empty_backfilling_index():
    result = classify_source_by_text("host alert", remedy_score_fn=lambda _text: 0.8, ipcenter_score_fn=lambda _text: 0.0)
    assert result.source == "Unknown"


def test_remote_score_failure_falls_back_to_both_local_sources(monkeypatch):
    def unavailable(_text):
        raise RuntimeError("index unavailable")
    monkeypatch.setattr(classify_source, "_best_corpus_similarity", lambda *_args: 0.2)
    monkeypatch.setattr(classify_source, "_ipcenter_text_similarity", lambda *_args: 0.8)
    result = classify_source_by_text("host alert", remedy_score_fn=unavailable, ipcenter_score_fn=lambda _text: 0.1)
    assert result.source == "IPCenter"
    assert result.similarity_scores == {"Remedy": 0.2, "IPCenter": 0.8}


def test_remote_score_failure_is_raised_when_local_search_disabled(monkeypatch):
    monkeypatch.setattr(classify_source.config, "LOCAL_VECTOR_SEARCH_ENABLED", False)

    def unavailable(_text):
        raise RuntimeError("index unavailable")

    with pytest.raises(RuntimeError, match="index unavailable"):
        classify_source_by_text("host alert", remedy_score_fn=unavailable, ipcenter_score_fn=lambda _text: 0.1)


def test_local_similarity_is_skipped_when_local_search_disabled(monkeypatch):
    monkeypatch.setattr(classify_source.config, "LOCAL_VECTOR_SEARCH_ENABLED", False)

    def unexpected(_texts):
        raise AssertionError("Local embeddings must not run when local search is disabled")

    monkeypatch.setattr(classify_source, "compute_embeddings", unexpected)
    bundle = _bundle(["vpn issue resolved"])
    assert classify_source._best_corpus_similarity("vpn issue", bundle) == 0.0
    assert classify_source._best_raw_field_similarity("vpn issue", bundle, "IPradar_Description") == 0.0
