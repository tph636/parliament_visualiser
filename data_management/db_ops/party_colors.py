"""Party colors shared by the seating and government roster scripts."""

PARTY_COLORS = {
    "vas": "pink",
    "sd": "red",
    "vihr": "lightgreen",
    "kesk": "green",
    "r": "yellow",
    "kd": "purple",
    "kok": "blue",
    "ps": "cyan",
    "liik": "orange",
    "tv": "grey",
    "vkk": "grey",
}

# Eduskuntaryhmä code -> party abbreviation used by the seating API.
# Groups active during the configured governments only; unknown codes fall
# back to the code with digits stripped.
GROUP_PARTY_CODES = {
    "vas01": "vas",
    "sd01": "sd",
    "vihr01": "vihr",
    "kesk01": "kesk",
    "r01": "r",
    "kd01": "kd",
    "kok01": "kok",
    "ps01": "ps",
    "liik01": "liik",
    "pg61": "tv",
    "at02": "vkk",
}


def party_color(party):
    return PARTY_COLORS.get(party, "grey")


def party_from_group_code(group_code):
    party = GROUP_PARTY_CODES.get(group_code)
    if party:
        return party
    import re

    stripped = re.sub(r"\d+$", "", group_code)
    return stripped.lower() if stripped else "muu"
