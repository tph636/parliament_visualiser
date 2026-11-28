import re

from db_ops.documents import document_full_text

class Speech:
    def __init__(self, timestamp, firstname, lastname, content, date, start=None, end=None):
        self.timestamp = timestamp
        self.firstname = firstname
        self.lastname = lastname
        self.content = content
        self.date = date
        # Character span of the speech in the document's full text, used to
        # link välihuudot (bracketed remarks) to the speech they interrupted.
        self.start = start
        self.end = end

    def __repr__(self):
        return f"[{self.date} {self.timestamp}] {self.firstname} {self.lastname}: {self.content[:60]}..."


def clean_speech_content(content):
    """Removes the PTK pattern and fixes hyphenated words in speech content.

    Bracketed interjections are kept inline: they show when a välihuuto
    happened during the speech.
    """
    content = re.sub(r'(\w+)-\s+(\w+)', r'\1\2', content)
    ptk_pattern = re.compile(r'Pöytäkirja PTK \d{1,3}/\d{4} vp')
    content = ptk_pattern.sub('', content)
    return ' '.join(content.split())


def parse_speeches(full_text, first_date):
    """Extract speeches from document text, recording each speech's span."""
    # Speech pattern
    speech_pattern = re.compile(
        r'(\d{1,2}\.\d{1,2})\s+([^\n:]+):\s*(.*?)(?=\n\d{1,2}\.\d{1,2}|\n(?:Yleiskeskustelu|Keskustelu) päättyi|\n(?:Ensimmäinen|Toinen) varapuhemies|\nPuhemies)',
        re.DOTALL
    )

    speeches = []

    for match in speech_pattern.finditer(full_text):
        timestamp = match.group(1)

        speaker = match.group(2).strip()

        # 1) Remove parentheses like "(vastauspuheenvuoro)"
        speaker = re.sub(r'\(.*?\)', '', speaker).strip()

        # 2) Remove trailing party tag like "sd" / "kok" / "ps" (1–4 lowercase letters)
        speaker = re.sub(r'\s+[a-zåäö]{1,4}$', '', speaker).strip()

        # 3) Take the LAST two capitalized words before end of string
        name_pattern = re.compile(
            r'([A-ZÅÄÖ][a-zA-ZåäöÅÄÖ\-]+)\s+([A-ZÅÄÖ][a-zA-ZåäöÅÄÖ\-]+)\s*$'
        )

        m = name_pattern.search(speaker)

        if m:
            firstname = m.group(1)
            lastname = m.group(2)
        else:
            firstname = speaker
            lastname = ""


        content = match.group(3).strip()
        content = ' '.join(content.split())
        content = clean_speech_content(content)

        speeches.append(
            Speech(
                timestamp=timestamp,
                firstname=firstname,
                lastname=lastname,
                content=content,
                date=first_date,
                start=match.start(),
                end=match.end()
            )
        )

    return speeches


def extract_speeches(file_path):
    full_text, first_date = document_full_text(file_path)
    return parse_speeches(full_text, first_date)
