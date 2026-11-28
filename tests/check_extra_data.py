"""Separate checks for the extra made-up data files.

What this does: reads the SAVED files in the data folder and checks the data
rules. It does not use any code from the generator, so a mistake in the
generator cannot hide itself here.

Run:  python tests/check_extra_data.py
Prints PASS or FAIL for each check. Uses only Python's built-in library.
"""

import csv
import json
import re
import sys
from datetime import date
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "data"
DEMO_TODAY = date(2026, 11, 24)

# Obvious real names that must not appear as a word in any invented name.
# This is a short list. It cannot prove that no real namesake exists anywhere.
REAL_NAME_BLOCKLIST = {
    "telstra", "optus", "woolworths", "coles", "bhp", "qantas", "westpac",
    "nab", "anz", "macquarie", "wesfarmers", "bunnings", "kmart", "amazon",
    "google", "microsoft", "apple", "meta", "oracle", "sap", "ibm", "dell",
    "cisco", "salesforce", "adobe", "toyota", "ford", "bosch", "siemens",
    "shell", "bp", "ampol", "linfox", "toll", "dhl", "fedex", "ups", "maersk",
    "visy", "amcor", "danh", "nguyen", "smith", "jones", "brown", "wilson",
    "taylor",
}


def read(name):
    """Read one CSV file as a list of dictionaries (column name to text)."""
    with open(DATA / name, newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def real_date(text):
    """Return the date, or None if the text is not a real calendar day."""
    try:
        return date.fromisoformat(text)
    except ValueError:
        return None


def plain(name):
    """A firm name in a plain form, so typing styles do not matter."""
    text = " ".join(name.lower().replace(".", " ").split())
    return text[:-8] if text.endswith(" pty ltd") else text


regions = {r["region_id"]: r["region_name"] for r in read("regions.csv")}
people = {r["salesperson_id"]: r for r in read("salespeople.csv")}
firms = {r["company_id"]: r for r in read("companies.csv")}
deals = read("deals.csv")
products = read("products.csv")
targets = read("targets.csv")
contacts = read("contacts.csv")
history = read("spend_history.csv")
details = read("won_deal_details.csv")
codes = read("calling_codes.csv")
expected = read("lead_expected.csv")
leads = json.loads((DATA / "sample_leads.json").read_text(encoding="utf-8"))

results = []


def check(title, ok, note=""):
    """Record one check result."""
    results.append(bool(ok))
    print(f"{'PASS' if ok else 'FAIL'}  {title}" + (f"  ({note})" if note else ""))


# --- products ---------------------------------------------------------------
product_names = [p["product_name"] for p in products]
used = {d["product"] for d in deals}
inactive = {p["product_name"] for p in products if p["active"] == "No"}
check("products: 6 unique rows, every deal product is listed and active",
      len(products) == 6 and len(set(product_names)) == 6
      and len({p["product_id"] for p in products}) == 6
      and used <= set(product_names) - inactive)
check("products: exactly 1 inactive product, with no deals",
      len(inactive) == 1 and not (inactive & used))

# --- targets ----------------------------------------------------------------
months = sorted({t["month"] for t in targets})
pairs = {(t["salesperson_id"], t["month"]) for t in targets}
check("targets: 216 rows, one per salesperson per month",
      len(targets) == 216 and len(pairs) == 216 and len(months) == 12
      and {p for p, _ in pairs} == set(people))
check("targets: Dec 2025 to Nov 2026, values 20,000 to 50,000",
      months[0] == "2025-12" and months[-1] == "2026-11"
      and all(20000 <= int(t["target_value"]) <= 50000 for t in targets))

# --- which won deals are usable (worked out again from deals.csv) -----------
seen, usable, with_owner_missing = set(), {}, 0
for d in sorted(deals, key=lambda x: x["deal_id"]):
    fingerprint = (d["region_id"], d["salesperson_id"], plain(d["account_name_typed"]),
                   d["product"], d["deal_value"], d["created_date"],
                   d["expected_close_date"])
    repeat = fingerprint in seen
    seen.add(fingerprint)
    start, end = real_date(d["created_date"]), real_date(d["expected_close_date"])
    if d["status"] == "Won" and not repeat and start and end and end >= start:
        usable[d["deal_id"]] = d

check("targets: every usable won deal with an owner has a target for its month",
      all((d["salesperson_id"], d["expected_close_date"][:7]) in pairs
          for d in usable.values() if d["salesperson_id"]))

# --- won deal details -------------------------------------------------------
ids = [r["deal_id"] for r in details]
check("won deal details: each usable won deal appears exactly once, no others",
      len(ids) == len(set(ids)) and set(ids) == set(usable),
      f"{len(ids)} rows, {len(usable)} usable won deals")
lengths_ok = dates_ok = True
for r in details:
    d = usable.get(r["deal_id"])
    start = date.fromisoformat(r["contract_start_date"])
    end = date.fromisoformat(r["contract_end_date"])
    due = date.fromisoformat(r["delivery_due_date"])
    months_long = (end.year - start.year) * 12 + end.month - start.month
    lengths_ok &= months_long in (6, 12, 24) and (end.day == start.day or end.day >= 28)
    dates_ok &= bool(d) and r["contract_start_date"] == d["expected_close_date"] \
        and 7 <= (due - start).days <= 30
check("won deal details: contracts last 6, 12 or 24 months", lengths_ok)
check("won deal details: start = close date, delivery due 7 to 30 days later", dates_ok)

renewals = [r for r in details
            if 0 <= (date.fromisoformat(r["contract_end_date"]) - DEMO_TODAY).days <= 90]
check("renewals: at least 1 contract ends within 90 days of the demo date",
      renewals, f"{len(renewals)} found")
statuses = [r["delivery_status"] for r in details]
overdue = [r for r in details
           if r["delivery_status"] != "Done"
           and date.fromisoformat(r["delivery_due_date"]) < DEMO_TODAY]
check("delivery: all 3 statuses appear and some jobs are overdue",
      set(statuses) == {"Done", "In progress", "Not started"} and overdue,
      ", ".join(f"{s}: {statuses.count(s)}" for s in sorted(set(statuses)))
      + f", overdue: {len(overdue)}")
admins = {r["admin_owner"] for r in details}
check("delivery: 3 admin owners", len(admins) == 3)

# --- contacts ---------------------------------------------------------------
per_firm = {c: [x for x in contacts if x["company_id"] == c] for c in firms}
check("contacts: every firm has 1 to 3, with exactly 1 main contact",
      all(1 <= len(v) <= 3 and [x["is_main_contact"] for x in v].count("Yes") == 1
          for v in per_firm.values())
      and all(x["company_id"] in firms for x in contacts))
check("contacts: unique ids and emails, example.com only, phones cannot be dialled",
      len({x["contact_id"] for x in contacts}) == len(contacts)
      and len({x["email"] for x in contacts}) == len(contacts)
      and all(x["email"].endswith("@example.com") for x in contacts)
      and all(re.fullmatch(r"DEMO-\d{4}", x["phone"]) for x in contacts))

# --- spend history ----------------------------------------------------------
by_firm = {}
for r in history:
    by_firm.setdefault(r["company_id"], {})[r["year"]] = int(r["spend"])
check("spend history: 57 firms x 3 years (2023 to 2025), no negative values",
      len(history) == 171 and set(by_firm) == set(firms)
      and all(set(v) == {"2023", "2024", "2025"} for v in by_firm.values())
      and all(x >= 0 for v in by_firm.values() for x in v.values()))
check("spend history: New firms are all zero, Existing firms have some spend",
      all((sum(by_firm[c].values()) == 0) == (f["account_type"] == "New")
          for c, f in firms.items()))

# --- calling codes and leads ------------------------------------------------
code_map = {c["calling_code"]: c for c in codes}
check("calling codes: 12 unique codes starting 999, 12 unique markets",
      len(codes) == 12 and len(code_map) == 12
      and len({c["market"] for c in codes}) == 12
      and all(re.fullmatch(r"999\d{2}", c["calling_code"]) for c in codes))
check("calling codes: 2 per region, owner works in that region",
      all(sum(c["region_id"] == r for c in codes) == 2 for r in regions)
      and all(people[c["owner_salesperson_id"]]["region_id"] == c["region_id"]
              for c in codes))

worked_out = []
for lead in leads:
    digits = re.sub(r"\D", "", lead["phone"])
    match = code_map.get(digits[:5])
    worked_out.append([lead["lead_id"],
                       match["market"] if match else "",
                       match["owner_salesperson_id"] if match else "",
                       "Routed" if match else "Needs review"])
check("leads: applying the routing rule gives the expected answers",
      len(leads) == 6 and worked_out == [list(e.values()) for e in expected])
check("leads: 4 routed, 2 need review (1 unknown code, 1 blank phone)",
      [e["expected_result"] for e in expected].count("Routed") == 4
      and [e["expected_result"] for e in expected].count("Needs review") == 2
      and sum(l["phone"] == "" for l in leads) == 1)

# --- names ------------------------------------------------------------------
person_names = ([p["salesperson_name"] for p in people.values()]
                + [x["contact_name"] for x in contacts] + sorted(admins)
                + [l["contact_name"] for l in leads])
firm_names = [f["company_name"] for f in firms.values()] + [l["company_name"] for l in leads]
check("names: no person or firm name is used twice",
      len(person_names) == len(set(person_names))
      and len({plain(n) for n in firm_names}) == len(firm_names),
      f"{len(person_names)} people, {len(firm_names)} firms")
sales_surnames = {p["salesperson_name"].split()[-1] for p in people.values()}
check("names: no contact, admin or lead uses a salesperson surname",
      not any(n.split()[-1] in sales_surnames for n in person_names[len(people):]))
all_names = person_names + firm_names + list(regions.values()) + [c["market"] for c in codes]
hits = [n for n in all_names if set(n.lower().split()) & REAL_NAME_BLOCKLIST]
check("names: none matches the short real-name block list", not hits, ", ".join(hits))

# --- file format ------------------------------------------------------------
csv_files = sorted(DATA.glob("*.csv"))
check("format: no CSV has a quote mark (the setup script splits on commas)",
      not any('"' in p.read_text(encoding="utf-8") for p in csv_files))

print(f"\n{sum(results)} of {len(results)} checks passed")
sys.exit(0 if all(results) else 1)
