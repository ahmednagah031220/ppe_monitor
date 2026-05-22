"""Map inference /detect JSON to ingestion reporting shapes."""

PPE_NORMALIZATION_MAP = {
    "no_helmet": "helmet",
    "no_vest": "vest",
    "no_gloves": "gloves",
    "no_goggles": "goggles",
    "no_boots": "boots",
    "no_safety_boots": "boots",
}

ALLOWED_PPE = frozenset({"helmet", "vest", "gloves", "goggles", "boots"})


def normalize_ppe_label(value: str) -> str | None:
    normalized = value.strip().lower()
    normalized = PPE_NORMALIZATION_MAP.get(normalized, normalized)
    if normalized in ALLOWED_PPE:
        return normalized
    return None
