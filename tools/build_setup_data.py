"""Build apps_script/SetupData.js from the CSV files in the data folder.

What it does: copies the made-up CSV files into one JavaScript file, so the
one-time setup script can carry the data inside it. The CSV files stay the
single source of truth; SetupData.js is a copy and is never edited by hand.

Why: this lets you set up the Google Sheet with no importing and no logins.
The file also records each table's row count and a fingerprint (sha256), so
we can prove later that the Sheet was built from exactly these files.

Run:  python tools/build_setup_data.py            (writes the file)
      python tools/build_setup_data.py --check    (only checks it is up to date)

Uses only Python's built-in library. Nothing to install.
"""

import hashlib
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
OUT_FILE = ROOT / "apps_script" / "SetupData.js"

# (name used in the JavaScript, CSV file in the data folder)
TABLES = [
    ("regions", "regions.csv"),
    ("salespeople", "salespeople.csv"),
    ("companies", "companies.csv"),
    ("deals", "deals.csv"),
    ("name_map", "name_map.csv"),
    ("planted_problems", "planted_problems.csv"),
    ("admin_lists", "admin_lists.csv"),
    ("deals_last_week", "deals_last_week.csv"),
    ("products", "products.csv"),
    ("targets", "targets.csv"),
    ("contacts", "contacts.csv"),
    ("spend_history", "spend_history.csv"),
    ("won_deal_details", "won_deal_details.csv"),
    ("calling_codes", "calling_codes.csv"),
]
# The test leads are JSON, not CSV, so they are copied in separately.
# lead_expected.csv is left out on purpose: it is only for testing.
LEADS_FILE = "sample_leads.json"


def read_lines(path):
    """Read a CSV file as a list of lines, with the same line ending everywhere.

    Why: Windows and Mac may save line endings differently. Using one form keeps
    the fingerprint the same on every computer.
    """
    text = path.read_bytes().decode("utf-8").replace("\r\n", "\n")
    return text.rstrip("\n").split("\n"), text


def check_simple_csv(name, lines):
    """Stop if a CSV line has a quote mark or a different number of fields.

    Why: the setup script splits lines on commas. That is safe only while no
    field holds a comma or a quote. The made-up data never does, and this check
    makes sure it stays that way.
    """
    width = lines[0].count(",")
    for n, line in enumerate(lines, start=1):
        if '"' in line:
            sys.exit(f"{name} line {n}: contains a quote mark, which the setup script does not support")
        if line.count(",") != width:
            sys.exit(f"{name} line {n}: wrong number of fields")


def build_text():
    """Return the full text of SetupData.js.

    Why: one function makes the file, so --check and the normal run give the same result.
    """
    parts = []
    meta = []
    for js_name, file_name in TABLES:
        lines, text = read_lines(DATA_DIR / file_name)
        check_simple_csv(file_name, lines)
        body = ",\n".join("    " + _js_string(line) for line in lines)
        parts.append(f"  {js_name}: [\n{body}\n  ]")
        digest = hashlib.sha256(text.encode("utf-8")).hexdigest()
        meta.append(f'  {js_name}: {{ rows: {len(lines) - 1}, sha256: "{digest}" }}')

    # the test leads: JSON text is also valid JavaScript, so it is copied as is
    _, leads_text = read_lines(DATA_DIR / LEADS_FILE)
    if not leads_text.isascii():
        sys.exit(f"{LEADS_FILE}: holds a character that is not plain ASCII")
    leads = json.loads(leads_text)
    leads_digest = hashlib.sha256(leads_text.encode("utf-8")).hexdigest()
    meta.append(f'  sample_leads: {{ rows: {len(leads)}, sha256: "{leads_digest}" }}')

    return (
        "/**\n"
        " * GENERATED FILE. Do not edit by hand.\n"
        " * Made by tools/build_setup_data.py from the files in the data folder.\n"
        " * ILLUSTRATIVE DATA ONLY: every name and number below is made up.\n"
        " * Each entry is one CSV file, one line per row (the first line is the header).\n"
        " */\n"
        "const SETUP_DATA = {\n" + ",\n".join(parts) + "\n};\n\n"
        "// The test leads, copied from sample_leads.json.\n"
        "const SAMPLE_LEADS = " + leads_text.rstrip("\n") + ";\n\n"
        "// Row counts (without the header) and fingerprints of the files this file was made from.\n"
        "const SETUP_DATA_META = {\n" + ",\n".join(meta) + "\n};\n"
    )


def _js_string(text):
    """Write one line of text as a JavaScript string in double quotes.

    Why: the data holds only plain printable ASCII text. Double quotes and backslashes
    would need escaping, so if one ever appears we stop instead of guessing.
    """
    bad = sorted({ch for ch in text if not (32 <= ord(ch) < 127) or ch in '"\\`'})
    if bad:
        sys.exit(f"unexpected character(s) {bad} in: {text[:60]}")
    return '"' + text + '"'


def main():
    """Write SetupData.js, or with --check only compare it with what would be written.

    Why: --check lets us prove the file is not out of date before every commit.
    """
    expected = build_text()
    if "--check" in sys.argv:
        current = OUT_FILE.read_text(encoding="utf-8").replace("\r\n", "\n") if OUT_FILE.exists() else ""
        if current != expected:
            sys.exit("SetupData.js is out of date. Run: python tools/build_setup_data.py")
        print("SetupData.js is up to date with the CSV files.")
        return
    OUT_FILE.parent.mkdir(exist_ok=True)
    OUT_FILE.write_text(expected, encoding="utf-8", newline="\n")
    print(f"Wrote {OUT_FILE.relative_to(ROOT)} ({len(expected)} characters)")


if __name__ == "__main__":
    main()
