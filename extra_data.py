"""Extra made-up data for the new demo tabs.

ILLUSTRATIVE DATA ONLY. Every name, price and number below is invented.

You do not run this file by itself. generate_data.py calls it, so one command
still creates all the data:  python generate_data.py

THE FILES IT WRITES (in the "data" folder)
  products.csv          product list with category, list price and active flag
  admin_lists.csv       the choices behind the deal drop-down lists
  targets.csv           one monthly target for each salesperson
  contacts.csv          invented customer contacts for each firm
  spend_history.csv     made-up yearly spend per firm, before the board started
  won_deal_details.csv  contract dates and delivery follow-up for won deals
  calling_codes.csv     made-up calling code, market and owner
  sample_leads.json     6 test leads
  lead_expected.csv     where each test lead should go

Each file uses its own random seed, so changing one file's rules does not
change the others.
"""

import calendar
import json
import random
from datetime import date, timedelta

# ---------------------------------------------------------------------------
# Settings
# ---------------------------------------------------------------------------
# (product name, category, list price, active). List prices are for display
# only; they do not set deal values. "Plan Legacy" is retired and has no deals.
PRODUCT_CATALOGUE = [
    ("Plan Starter", "Plan", 16000, "Yes"),
    ("Plan Standard", "Plan", 24000, "Yes"),
    ("Plan Premium", "Plan", 38000, "Yes"),
    ("Add-on Analytics", "Add-on", 14000, "Yes"),
    ("Add-on Support", "Add-on", 12000, "Yes"),
    ("Plan Legacy", "Plan", 20000, "No"),
]

# The admin lists: the choices a deal can have. All invented.
PACKAGE_TIERS = ["Essential", "Plus", "Signature"]
DELIVERY_SITES = ["Online", "Alder Hall", "Bright Hall", "Coral Hall", "Dune Hall",
                  "East Hall", "Fern Hall"]          # "Online", then one per region
ADDON_NONE = "None"
ADDON_LIST = [("setup", ["Basic setup", "Advanced setup"]),
              ("training", ["One session", "Three sessions"]),
              ("support", ["Standard cover", "Priority cover"])]
BILLING_NONE = "Not invoiced"
BILLING_STATUSES = [BILLING_NONE, "Invoiced", "Paid", "Overdue"]

TARGET_MONTHS = ["2025-12", "2026-01", "2026-02", "2026-03", "2026-04",
                 "2026-05", "2026-06", "2026-07", "2026-08", "2026-09",
                 "2026-10", "2026-11"]

JOB_ROLES = ["Procurement Manager", "Finance Manager", "Operations Lead",
             "Marketing Manager", "IT Coordinator", "General Manager"]

HISTORY_YEARS = [2023, 2024, 2025]

CONTRACT_MONTHS = [6, 12, 24]          # possible contract lengths
CONTRACT_WEIGHTS = [20, 65, 15]        # 12 months is the most common
DELIVERY_STATUSES = ["Done", "In progress", "Not started"]
N_ADMINS = 3                           # invented admin staff who follow up

MARKETS_PER_REGION = ["North", "South"]
CODE_START = "999"                     # made-up codes: 99901, 99902, ...
N_LEADS = 6


# ---------------------------------------------------------------------------
# Small helper
# ---------------------------------------------------------------------------
def add_months(day, months):
    """Return the same day of the month, 'months' later.

    If that day does not exist (for example 31 February), use the last day of
    that month. Why: contract end dates must always be real calendar days.
    """
    month_index = day.month - 1 + months
    year = day.year + month_index // 12
    month = month_index % 12 + 1
    last_day = calendar.monthrange(year, month)[1]
    return date(year, month, min(day.day, last_day))


# ---------------------------------------------------------------------------
# One function per file
# ---------------------------------------------------------------------------
def make_products():
    """Number the products P01, P02 and so on. No random values."""
    return [[f"P{n:02d}", name, category, price, active]
            for n, (name, category, price, active)
            in enumerate(PRODUCT_CATALOGUE, start=1)]


def make_admin_lists():
    """One column per drop-down list. Shorter lists end in blank cells.

    Why: the Sheet's admin tab is filled from this, so a list is written once.
    """
    columns = [PACKAGE_TIERS, DELIVERY_SITES]
    columns += [[ADDON_NONE] + choices for _, choices in ADDON_LIST]
    columns.append(BILLING_STATUSES)
    longest = max(len(c) for c in columns)
    header = ["package_tier", "delivery_site"] + [f"{key}_choice" for key, _ in ADDON_LIST] \
        + ["billing_status"]
    rows = [[c[i] if i < len(c) else "" for c in columns] for i in range(longest)]
    return header, rows


def make_targets(rng, salespeople):
    """One target per salesperson per month, between 30,000 and 60,000.

    Each person has a usual level, and each month moves a little around it.
    Why: Monthly Results compares won value with these targets.
    """
    rows = []
    for sid, _, _ in salespeople:
        usual = rng.randrange(35000, 55001, 1000)
        for month in TARGET_MONTHS:
            rows.append([sid, month, usual + rng.choice([-5000, 0, 5000])])
    return rows


def make_people_names(rng, first_names, surnames, salespeople, how_many):
    """Return 'how_many' different invented full names.

    Surnames used by salespeople are left out. Why: a customer contact or an
    admin must not look like one of the sales team.
    """
    sales_surnames = {name.split()[-1] for _, name, _ in salespeople}
    pool = [f"{first} {last}"
            for first in first_names
            for last in surnames
            if last not in sales_surnames]
    return rng.sample(pool, how_many)


def make_contacts(rng, companies, names):
    """Give each firm 1 to 3 contacts. The first one is the main contact.

    Emails end in example.com (a web address kept for examples, so no real
    person gets mail). Phones are text that cannot be dialled.
    'names' is a list; each contact takes the next unused name from it.
    """
    rows = []
    for company in companies:
        company_id = company[0]
        for position in range(rng.randint(1, 3)):
            full_name = names.pop()
            number = len(rows) + 1
            rows.append([
                f"CT{number:03d}", company_id, full_name,
                rng.choice(JOB_ROLES),
                full_name.lower().replace(" ", ".") + "@example.com",
                f"DEMO-{number:04d}",
                "Yes" if position == 0 else "No",
            ])
    return rows


def make_spend_history(rng, companies, quiet_firms):
    """Spend per firm for 2023, 2024 and 2025.

    A "New" firm shows zero every year. An "Existing" firm has at least one
    year above zero. A "quiet" firm always has spend in 2025: it bought
    recently and has nothing in play now, which is the most useful kind of
    white space. This history is kept apart from the deals on the board.
    """
    rows = []
    for company in companies:
        company_id, account_type = company[0], company[4]
        spend = [0, 0, 0]
        if account_type == "Existing":
            usual = rng.randrange(10000, 150001, 500)
            for i in range(len(HISTORY_YEARS)):
                if rng.random() >= 0.15:          # some years have no spend
                    spend[i] = int(round(usual * rng.uniform(0.7, 1.3), -2))
            if sum(spend) == 0 or (company_id in quiet_firms and spend[-1] == 0):
                spend[-1] = usual
        for year, amount in zip(HISTORY_YEARS, spend):
            rows.append([company_id, year, amount])
    return rows


def make_won_deal_details(rng, today, deals, answer_key, admins):
    """Contract dates and delivery follow-up for each usable won deal.

    Left out: repeated copies and deals whose dates were planted as wrong.
    The contract starts on the deal's close date. Delivery is due 7 to 30 days
    after the close date. A job is overdue when its due date has passed and it
    is not Done.
    """
    skip_types = {"repeated_deal", "close_before_created", "impossible_date"}
    # answer key row: problem_id, deal_id, problem_type, ...
    skip_ids = {row[1] for row in answer_key if row[2] in skip_types}

    rows = []
    for deal in deals:
        if deal["status"] != "Won" or deal["deal_id"] in skip_ids:
            continue
        start = date.fromisoformat(deal["expected_close_date"])
        months = rng.choices(CONTRACT_MONTHS, weights=CONTRACT_WEIGHTS)[0]
        due = start + timedelta(days=rng.randint(7, 30))
        # older jobs are mostly finished; jobs not yet due are mostly not
        weights = [95, 3, 2] if due < today else [20, 40, 40]
        status = rng.choices(DELIVERY_STATUSES, weights=weights)[0]
        rows.append([deal["deal_id"], start.isoformat(),
                     add_months(start, months).isoformat(),
                     rng.choice(admins), due.isoformat(), status])
    return rows


def make_calling_codes(rng, regions, salespeople):
    """Two made-up markets per region, each owned by someone in that region."""
    rows = []
    for region_id, region_name in regions:
        team = [s[0] for s in salespeople if s[2] == region_id]
        owners = rng.sample(team, len(MARKETS_PER_REGION))
        for side, owner in zip(MARKETS_PER_REGION, owners):
            code = f"{CODE_START}{len(rows) + 1:02d}"
            rows.append([code, f"{region_name} {side}", region_id, owner])
    return rows


def make_leads(rng, calling_codes, prospect_names, contact_names):
    """Make 6 test leads and the answer for each one.

    The routing rule the later script must follow:
      1. Keep only the digits of the phone number.
      2. Take the first 5 digits and look them up in calling_codes.
      3. If found, the lead goes to that market and owner ("Routed").
         If not found, or the phone is blank, a person checks it
         ("Needs review").
    """
    picked = rng.sample(calling_codes, 4)
    a, b, c, d = [row[0] for row in picked]
    phones = [
        (f"+{a} 000001", picked[0]),           # normal
        (f"  +{b}   000 002  ", picked[1]),    # extra spaces
        (f"+{c}-000-003", picked[2]),          # dashes
        (f"{d} 000004", picked[3]),            # no plus sign
        ("+99999 000005", None),               # code that is not in the table
        ("", None),                            # missing phone
    ]
    leads, expected = [], []
    for n, (phone, match) in enumerate(phones, start=1):
        lead_id = f"L{n:02d}"
        leads.append({"lead_id": lead_id,
                      "company_name": prospect_names[n - 1],
                      "contact_name": contact_names[n - 1],
                      "phone": phone})
        if match:
            expected.append([lead_id, match[1], match[3], "Routed"])
        else:
            expected.append([lead_id, "", "", "Needs review"])
    return leads, expected


# ---------------------------------------------------------------------------
# Called by generate_data.py
# ---------------------------------------------------------------------------
def build_and_write(seed, today, out_dir, write_csv, regions, salespeople,
                    companies, deals, answer_key, first_names, surnames,
                    prospect_pool, quiet_firms):
    """Make every extra file and save it. Returns the row count of each file.

    'prospect_pool' is a list of invented firm names that no current firm uses.
    """
    # one random stream per file (seed + 10, + 11, ...)
    def stream(offset):
        return random.Random(seed + offset)

    # make all people names in one go, so no two people share a full name
    max_contacts = len(companies) * 3
    names = make_people_names(stream(10), first_names, surnames, salespeople,
                              max_contacts + N_ADMINS + N_LEADS)
    admins = [names.pop() for _ in range(N_ADMINS)]
    lead_contacts = [names.pop() for _ in range(N_LEADS)]

    products = make_products()
    targets = make_targets(stream(11), salespeople)
    contacts = make_contacts(stream(12), companies, names)
    history = make_spend_history(stream(13), companies, quiet_firms)
    details = make_won_deal_details(stream(14), today, deals, answer_key, admins)
    codes = make_calling_codes(stream(15), regions, salespeople)
    prospects = stream(16).sample(prospect_pool, N_LEADS)
    leads, expected = make_leads(stream(17), codes, prospects, lead_contacts)

    tables = [
        ("products.csv",
         ["product_id", "product_name", "category", "list_price", "active"],
         products),
        ("admin_lists.csv", *make_admin_lists()),
        ("targets.csv",
         ["salesperson_id", "month", "target_value"], targets),
        ("contacts.csv",
         ["contact_id", "company_id", "contact_name", "job_role", "email",
          "phone", "is_main_contact"], contacts),
        ("spend_history.csv", ["company_id", "year", "spend"], history),
        ("won_deal_details.csv",
         ["deal_id", "contract_start_date", "contract_end_date",
          "admin_owner", "delivery_due_date", "delivery_status"], details),
        ("calling_codes.csv",
         ["calling_code", "market", "region_id", "owner_salesperson_id"], codes),
        ("lead_expected.csv",
         ["lead_id", "expected_market", "expected_owner", "expected_result"],
         expected),
    ]
    counts = {}
    for file_name, header, rows in tables:
        write_csv(out_dir / file_name, header, rows)
        counts[file_name] = len(rows)

    (out_dir / "sample_leads.json").write_text(
        json.dumps(leads, indent=2) + "\n", encoding="utf-8", newline="\n")
    counts["sample_leads.json"] = len(leads)
    return counts
