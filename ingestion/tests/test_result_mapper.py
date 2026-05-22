"""Unit tests for PPE label normalization."""

from workers.result_mapper import normalize_ppe_label


def test_normalize_canonical_labels():
    assert normalize_ppe_label("helmet") == "helmet"
    assert normalize_ppe_label("VEST") == "vest"


def test_normalize_missing_ppe_aliases():
    assert normalize_ppe_label("no_helmet") == "helmet"
    assert normalize_ppe_label("no_safety_boots") == "boots"


def test_normalize_unknown_returns_none():
    assert normalize_ppe_label("hard_hat") is None
    assert normalize_ppe_label("") is None
