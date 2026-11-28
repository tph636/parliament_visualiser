import re

from db_ops.documents import document_full_text

class Välihuuto:
    def __init__(self, firstName, lastName, huuto, date, huutoNum, position=None):
        self.firstName = firstName
        self.lastName = lastName
        self.huuto = huuto
        self.date = date
        self.huutoNum = huutoNum
        # Character position of the bracket in the document's full text,
        # used to link the välihuuto to the speech it interrupted.
        self.position = position

    def __repr__(self):
        return f"{self.firstName} {self.lastName}: {self.huuto} on {self.date} (Huuto #{self.huutoNum})"


def parse_välihuudot(full_text, first_date):
    """Extract välihuudot (bracketed interjections) from document text,
    recording the character position of each bracket."""
    välihuudot = []
    huuto_count = {}

    # 1. Extract all bracketed sections
    for match in re.finditer(r'\[([^\[\]]+)\]', full_text, re.DOTALL):
        bracket = match.group(1)

        # 2. Clean up hyphenated names split across lines
        bracket = re.sub(r'([A-ZÄÖÅ][a-zäöå]*-)\n([A-ZÄÖÅ][a-zäöå]*)', r'\1\2', bracket)

        # 3. Remove hyphen+newline and replace newlines with space
        bracket = re.sub(r'-\n', '', bracket)
        bracket = re.sub(r'\n', ' ', bracket)

        # 4. Split multiple speakers
        speakers = re.split(r'\s—\s', bracket)

        for speaker in speakers:
            # 5. Match name and sentence
            # Require both first and last name, each starting with a capital letter
            m = re.match(r'^([A-ZÅÄÖ][a-zA-ZäöåÄÖÅ\-]+\s[A-ZÅÄÖ][a-zA-ZäöåÄÖÅ\-]+): (.+)$', speaker)
            if m:
                name, sentence = m.groups()
                name = re.sub(r'\s+', ' ', name).strip()  # Clean up extra spaces

                # Try to split name into first and last
                name_parts = re.split(r'\s+', name, maxsplit=1)

                if len(name_parts) == 2:
                    firstName, lastName = name_parts

                    # Track the number of occurrences of this huuto for this person (For example Ben Zyskowicz usually have multiple "Höpö höpö!")
                    full_name = f"{firstName} {lastName}".strip()
                    if full_name not in huuto_count:
                        huuto_count[full_name] = {}
                    if sentence not in huuto_count[full_name]:
                        huuto_count[full_name][sentence] = 0
                    huuto_count[full_name][sentence] += 1
                    huutoNum = huuto_count[full_name][sentence]

                    välihuudot.append(
                        Välihuuto(firstName, lastName, sentence.strip(), first_date, huutoNum, match.start())
                    )
    return välihuudot


def extract_välihuudot(file_path):
    full_text, first_date = document_full_text(file_path)
    return parse_välihuudot(full_text, first_date)
