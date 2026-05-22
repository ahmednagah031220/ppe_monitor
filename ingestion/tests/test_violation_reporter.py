"""Unit tests for violation reporter deduplication."""

from workers.violation_reporter import ViolationReporter


def test_reserve_post_dedupes_same_key():
    reporter = ViolationReporter()
    assert reporter._reserve_post("a:1:helmet") is True
    assert reporter._reserve_post("a:1:helmet") is False


def test_canonical_event_id_uses_shadow_map():
    reporter = ViolationReporter()
    reporter._remember_shadow_event("shadow", "canonical")
    assert reporter.canonical_event_id("shadow") == "canonical"
    assert reporter.canonical_event_id("other") == "other"
