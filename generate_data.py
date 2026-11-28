"""Made-up data generator for sales-deal-board-demo.

ILLUSTRATIVE DATA ONLY. Every region, company, person, product and number
below is invented. Nothing comes from a real employer, client or person.

WHAT THIS SCRIPT DOES, IN PLAIN WORDS
  1. It invents a small sales world: 6 regions, 18 salespeople, about 57
     companies (some are parent firms with subsidiaries) and 300 deals.
  2. It checks that this clean world makes sense (links, dates, names).
  3. It then PLANTS a few known mistakes into this week's deals: repeated
     deals, a missing owner, wrong dates, a wrong probability and company
     names typed in a different style. Each planted mistake is written into
     an answer key (planted_problems.csv). Why: the checks we build later
     need something to catch, and the answer key lets us prove they caught
     every one.
  4. It builds last week's snapshot of the same deals (some deals closed,
     some probabilities and values moved, some deals did not exist yet).
     Why: the weekly "this week against last week" comparison needs it.
  5. It writes everything as CSV files into the "data" folder.

THE FILES IT WRITES (in the "data" folder)
  regions.csv           the 6 invented regions
  salespeople.csv       18 invented salespeople, 3 per region
  companies.csv         invented firms, with parent firm and New or Existing tag
  deals.csv             this week's deals (clean deals plus planted mistakes)
  deals_last_week.csv   last week's snapshot of the deals
  name_map.csv          every company name as typed in the deals, and which
                        firm it really is (this is how typed variants are fixed)
  planted_problems.csv  the answer key: which deal got which planted mistake
  ABOUT.txt             a short note saying the data is made up
  ...plus the files for the newer tabs (products, targets, contacts, spend
  history, won deal details, calling codes and test leads). The list and the
  rules for those are at the top of extra_data.py.

Same seed + same fixed "today" date = the same files every run.

Run:  python generate_data.py
Uses only Python's built-in library. Nothing to install.
"""

import csv
import random
from datetime import date, timedelta
from pathlib import Path

import extra_data

# ---------------------------------------------------------------------------
# Settings (change here, not deep in the code)
# ---------------------------------------------------------------------------
SEED = 42                          # fixed random seed: same result every run
TODAY = date(2026, 11, 24)         # fixed "today", so dates do not drift
WINDOW_DAYS = 365                  # deals are created in the last 12 months
N_DEALS = 300
PEOPLE_PER_REGION = 3              # 6 regions x 3 = 18 salespeople
N_PARENTS = 12                     # parent firms that have subsidiaries
N_STANDALONE = 12                  # firms with no parent and no subsidiaries
SHARE_NEW_ACCOUNTS = 0.35          # about 35 percent of firms are "New"
OUT_DIR = Path(__file__).resolve().parent / "data"

# How many of each mistake to plant in this week's deals.
PLANT_COUNTS = {
    "repeated_deal": 6,
    "missing_owner": 5,
    "close_before_created": 5,
    "impossible_date": 3,
    "won_but_probability_not_100": 4,
    "typed_name_variant": 12,
}

# What a later check should do with each kind of planted mistake.
EXPECTED_HANDLING = {
    "repeated_deal": "Keep one copy and drop the repeat",
    "missing_owner": "Flag and send to a manager to assign an owner",
    "close_before_created": "Flag the dates for correction",
    "impossible_date": "Flag the date as not a real calendar day",
    "won_but_probability_not_100": "Flag; a won deal must be 100 percent",
    "typed_name_variant": "Map to the standard firm using name_map.csv",
}

# Last week's snapshot: how many deals changed since then.
LAST_WEEK_DAYS = 7
N_PROBABILITY_MOVES = 15           # open deals whose probability moved
N_VALUE_MOVES = 6                  # deals whose value changed

# The columns of the deal files (deals.csv and deals_last_week.csv).
DEAL_COLUMNS = ["deal_id", "region_id", "salesperson_id", "account_name_typed",
                "product", "deal_value", "close_probability", "status",
                "created_date", "expected_close_date"]

# ---------------------------------------------------------------------------
# Invented word lists
# ---------------------------------------------------------------------------
REGION_NAMES = ["Aldermoor", "Brightvale", "Coralreach",
                "Dunmere", "Eastholm", "Fernhaven"]

# Company roots are built from these pieces (for example "Kal" + "vane").
ROOT_START = ["Kal", "Ven", "Tor", "Mar", "Quil", "Bra", "Lum", "Dor",
              "Fen", "Sol", "Ryn", "Pax", "Vel", "Nor", "Cal", "Hes"]
ROOT_END = ["vane", "mont", "ora", "well", "ley", "ron", "vik", "dane",
            "mere", "thorn"]
SECTOR_WORDS = ["Freight", "Logistics", "Foods", "Systems", "Supplies",
                "Materials", "Labs", "Energy", "Textiles", "Packaging",
                "Machinery", "Publishing"]
LEGAL_SUFFIX = "Pty Ltd"           # generic company ending

# People: common first names + invented surnames (built from pieces).
FIRST_NAMES = ["Alex", "Bianca", "Callum", "Dana", "Elias", "Farah",
               "Gabriel", "Hana", "Isaac", "Jade", "Kieran", "Lena",
               "Mateo", "Nadia", "Owen", "Priya", "Quinn", "Rosa",
               "Samir", "Tessa", "Uma", "Victor", "Willa", "Zane"]
SURNAME_START = ["Hal", "Bren", "Cor", "Dav", "Ell", "Fal", "Gri", "Jor",
                 "Kes", "Mor", "Pen", "Quen", "Ros", "Sav", "Tal", "Wen"]
SURNAME_END = ["wyn", "marsh", "lund", "vey", "dell", "sen", "ric", "holt"]

PRODUCTS = ["Plan Starter", "Plan Standard", "Plan Premium",
            "Add-on Analytics", "Add-on Support"]

# Dates that do not exist on a calendar (used for the "impossible date" mistake).
IMPOSSIBLE_DATES = ["2026-02-30", "2026-04-31", "2026-06-31",
                    "2026-09-31", "2026-11-31"]


# ---------------------------------------------------------------------------
# Small helpers
# ---------------------------------------------------------------------------
def write_csv(path, header, rows):
    """Write one CSV file.

    Why: one place that writes every file with the same line ending, so the
    files are identical byte for byte each time the script runs.
    """
    with open(path, "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(header)
        w.writerows(rows)


def deal_row(deal):
    """Turn one deal (a dictionary) into a list in DEAL_COLUMNS order.

    Why: the CSV writer needs plain lists; this keeps the column order in one
    place.
    """
    return [deal[c] for c in DEAL_COLUMNS]


def parse_date(text):
    """Return a date for text like 2026-03-09, or None if it is not a real day.

    Why: planted "impossible dates" such as 2026-02-30 must be recognised
    without crashing the script.
    """
    try:
        return date.fromisoformat(text)
    except ValueError:
        return None


def normalise_name(name):
    """Shorten a company name to a plain comparison form.

    Lower case, single spaces, no dots, no "Pty Ltd" ending. Why: two names
    that differ only in style ("Kalvane Foods Pty Ltd" and "KALVANE FOODS")
    become the same text, so we can tell they are the same firm.
    """
    text = " ".join(name.lower().replace(".", " ").split())
    tail = " pty ltd"
    if text.endswith(tail):
        text = text[: -len(tail)]
    return text


# ---------------------------------------------------------------------------
# Step 1: invent the clean world
# ---------------------------------------------------------------------------
def make_regions():
    """Make the 6 regions, each with an id like R01.

    Why: every other file points at a region by its id.
    """
    return [(f"R{i + 1:02d}", name) for i, name in enumerate(REGION_NAMES)]


def make_salespeople(rng, regions):
    """Make 18 salespeople, 3 per region, each with a unique invented name.

    Why: the leaderboards later need a team to rank. Names are built from
    pieces, so none of them is a real person.
    """
    surnames = [a + b for a in SURNAME_START for b in SURNAME_END]
    firsts = FIRST_NAMES[:]
    rng.shuffle(surnames)
    rng.shuffle(firsts)
    people = []
    n = 0
    for region_id, _ in regions:
        for _ in range(PEOPLE_PER_REGION):
            n += 1
            full = f"{firsts[n - 1]} {surnames[n - 1].capitalize()}"
            people.append((f"S{n:02d}", full, region_id))
    return people


def make_companies(rng, regions):
    """Make parent firms with subsidiaries, plus firms that stand alone.

    Row: (company_id, company_name, parent_company_id, region_id, account_type)
    A parent or stand-alone firm has a blank parent_company_id. A subsidiary
    points at its parent's company_id and has the same New or Existing tag.
    Why: the demo needs a parent and subsidiary tree for the roll-up, and a
    New or Existing tag for the new-business leaderboard.
    """
    all_roots = sorted(a + b for a in ROOT_START for b in ROOT_END)
    roots = rng.sample(all_roots, N_PARENTS + N_STANDALONE)
    region_ids = [r[0] for r in regions]

    companies = []

    def new_id():
        # Next firm id (C001, C002, ...). Why: every firm needs a stable id.
        return f"C{len(companies) + 1:03d}"

    def pick_type():
        # Randomly tag a firm "New" (about 35 percent) or "Existing".
        # Why: the new-business leaderboard only counts New accounts.
        return "New" if rng.random() < SHARE_NEW_ACCOUNTS else "Existing"

    for root in roots[:N_PARENTS]:
        parent_id = new_id()
        parent_type = pick_type()
        companies.append((parent_id, f"{root.capitalize()} Group", "",
                          rng.choice(region_ids), parent_type))
        sectors = rng.sample(SECTOR_WORDS, rng.randint(2, 4))
        for sector in sectors:
            # a subsidiary has the same account type as its parent
            companies.append((new_id(),
                              f"{root.capitalize()} {sector} {LEGAL_SUFFIX}",
                              parent_id, rng.choice(region_ids), parent_type))

    for root in roots[N_PARENTS:]:
        sector = rng.choice(SECTOR_WORDS)
        companies.append((new_id(),
                          f"{root.capitalize()} {sector} {LEGAL_SUFFIX}",
                          "", rng.choice(region_ids), pick_type()))
    return companies


def make_deals(rng, salespeople, companies):
    """Make 300 clean deals. Every firm gets at least one deal.

    A deal belongs to a firm, and is owned by a salesperson from the firm's
    region. Won deals are 100 percent, lost deals 0 percent, open deals 10 to
    90 percent. Why: this gives the board realistic pipeline and closed
    revenue to add up. The "company_id" key is used only inside this script;
    the CSV shows the name as typed.
    """
    people_by_region = {}
    for sid, _, region_id in salespeople:
        people_by_region.setdefault(region_id, []).append(sid)
    # some salespeople sell more than others, so leaderboards look real
    person_weight = {s[0]: rng.uniform(0.5, 2.0) for s in salespeople}
    company_weight = [rng.uniform(0.3, 2.0) for _ in companies]

    # first: one deal per firm, then the rest picked by weight
    picks = list(range(len(companies)))
    extra = N_DEALS - len(companies)
    picks += rng.choices(range(len(companies)), weights=company_weight, k=extra)

    raw = []
    for idx in picks:
        company_id, _, _, region_id, account_type = companies[idx]
        ids = people_by_region[region_id]
        sid = rng.choices(ids, weights=[person_weight[i] for i in ids])[0]
        created = TODAY - timedelta(days=rng.randint(0, WINDOW_DAYS - 1))
        close = created + timedelta(days=rng.randint(14, 120))
        value = int(round(rng.lognormvariate(10.5, 0.8), -2))
        value = min(max(value, 2000), 250000)

        # status and close probability
        if close <= TODAY:
            status = rng.choices(["Won", "Lost", "Open"], weights=[55, 35, 10])[0]
        else:
            status = "Open"
        if status == "Won":
            prob = 100
        elif status == "Lost":
            prob = 0
        else:
            prob = rng.choice([10, 20, 30, 40, 50, 60, 70, 80, 90])

        raw.append((created, close, region_id, sid, company_id,
                    rng.choice(PRODUCTS), value, prob, status))

    raw.sort(key=lambda r: (r[0], r[4], r[3]))   # oldest first, fixed order
    name_of = {c[0]: c[1] for c in companies}
    deals = []
    for n, r in enumerate(raw, start=1):
        created, close, region_id, sid, company_id, product, value, prob, status = r
        deals.append({
            "deal_id": f"D{n:04d}",
            "region_id": region_id,
            "salesperson_id": sid,
            "company_id": company_id,                 # used only inside this script
            "account_name_typed": name_of[company_id],
            "product": product,
            "deal_value": value,
            "close_probability": prob,
            "status": status,
            "created_date": created.isoformat(),
            "expected_close_date": close.isoformat(),
        })
    return deals


# ---------------------------------------------------------------------------
# Step 2: check the clean world
# ---------------------------------------------------------------------------
def run_clean_checks(regions, salespeople, companies, deals):
    """Stop with an error if the clean data breaks any rule.

    Why: planted mistakes must be the ONLY mistakes. If the clean data was
    already wrong, we could not tell planted problems from accidents.
    """
    assert len(regions) == 6, "need 6 regions"
    assert len(salespeople) == 18, "need 18 salespeople"
    assert len(deals) == N_DEALS, "wrong deal count"

    for label, rows in [("region", regions), ("salesperson", salespeople),
                        ("company", companies)]:
        ids = [r[0] for r in rows]
        assert len(ids) == len(set(ids)), f"duplicate {label} id"
    deal_ids = [d["deal_id"] for d in deals]
    assert len(deal_ids) == len(set(deal_ids)), "duplicate deal id"

    region_ids = {r[0] for r in regions}
    people = {s[0]: s for s in salespeople}
    comp = {c[0]: c for c in companies}
    parents = {c[0] for c in companies if c[2] == ""}

    for s in salespeople:
        assert s[2] in region_ids, "salesperson has unknown region"
    for c in companies:
        assert c[3] in region_ids, "company has unknown region"
        assert c[2] == "" or c[2] in parents, "subsidiary points at a non-parent"
        if c[2]:
            assert c[4] == comp[c[2]][4], "subsidiary type differs from parent"

    window_start = TODAY - timedelta(days=WINDOW_DAYS - 1)
    for d in deals:
        assert d["region_id"] in region_ids
        sid = d["salesperson_id"]
        assert sid in people and people[sid][2] == d["region_id"], "salesperson/region mismatch"
        cid = d["company_id"]
        assert cid in comp and comp[cid][3] == d["region_id"], "company/region mismatch"
        assert d["account_name_typed"] == comp[cid][1], "typed name differs from firm name"
        assert window_start.isoformat() <= d["created_date"] <= TODAY.isoformat(), "created date outside window"
        assert d["expected_close_date"] >= d["created_date"], "close before created"
        prob, status = d["close_probability"], d["status"]
        assert (status == "Won" and prob == 100) or (status == "Lost" and prob == 0) \
            or (status == "Open" and 10 <= prob <= 90), "probability does not match status"
        assert 2000 <= d["deal_value"] <= 250000

    assert {d["company_id"] for d in deals} == set(comp), "some firm has no deal"

    # invented names must be unique, and firm names must stay unique after
    # normalising (otherwise a typed variant could point at two firms)
    names = ([r[1] for r in regions] + [s[1] for s in salespeople]
             + [c[1] for c in companies])
    assert len(names) == len(set(names)), "duplicate name"
    normalised = [normalise_name(c[1]) for c in companies]
    assert len(normalised) == len(set(normalised)), "two firms look the same after normalising"


# ---------------------------------------------------------------------------
# Step 3: plant known mistakes into this week's deals
# ---------------------------------------------------------------------------
def variant_options(name):
    """List the ways a firm name could be typed differently.

    Why: people type names in different styles (capitals, extra spaces, a
    missing "Pty Ltd"). These are the styles we plant, each with a short label.
    """
    options = [("all lower case", name.lower()),
               ("all capitals", name.upper()),
               ("extra space at the end", name + " "),
               ("double space inside", name.replace(" ", "  ", 1))]
    if name.endswith(LEGAL_SUFFIX):
        base = name[: -len(LEGAL_SUFFIX)].rstrip()
        options.append(("legal ending missing", base))
        options.append(("legal ending with dots", base + " Pty. Ltd."))
    return options


def take(pool, n, ok=lambda deal: True):
    """Take n deals out of the pool that pass the test 'ok'.

    Why: each deal may get at most one planted mistake, so a chosen deal is
    removed from the pool and cannot be chosen again.
    """
    chosen = [d for d in pool if ok(d)][:n]
    assert len(chosen) == n, "not enough deals to plant this mistake"
    for d in chosen:
        pool.remove(d)
    return chosen


def plant_problems(rng, clean_deals, companies):
    """Copy the clean deals and plant the mistakes. Return (deals, answer key).

    Why: the later checks (no duplicates, owner present, dates sensible, names
    mapped) need real mistakes to catch. The answer key records exactly what
    was planted, so we can prove each check found all of them.
    The answer key rows are: problem_id, deal_id, problem_type,
    what_was_changed, expected_handling.
    """
    deals = [dict(d) for d in clean_deals]
    pool = sorted(deals, key=lambda d: d["deal_id"])
    rng.shuffle(pool)

    found = []          # (deal_id, problem_type, what_was_changed)
    name_of = {c[0]: c[1] for c in companies}

    # 1. Repeated deals: an exact copy under a new deal id.
    next_number = N_DEALS + 1
    for original in sorted(take(pool, PLANT_COUNTS["repeated_deal"]),
                           key=lambda d: d["deal_id"]):
        copy = dict(original)
        copy["deal_id"] = f"D{next_number:04d}"
        next_number += 1
        deals.append(copy)
        found.append((copy["deal_id"], "repeated_deal",
                      f"exact copy of {original['deal_id']} with a new deal id"))

    # 2. Missing owner: the salesperson is blank.
    for d in take(pool, PLANT_COUNTS["missing_owner"]):
        found.append((d["deal_id"], "missing_owner",
                      f"salesperson {d['salesperson_id']} removed"))
        d["salesperson_id"] = ""

    # 3. Expected close date earlier than the created date.
    for d in take(pool, PLANT_COUNTS["close_before_created"]):
        created = date.fromisoformat(d["created_date"])
        wrong = created - timedelta(days=rng.randint(3, 45))
        found.append((d["deal_id"], "close_before_created",
                      f"expected_close_date moved from {d['expected_close_date']} to {wrong.isoformat()}"))
        d["expected_close_date"] = wrong.isoformat()

    # 4. Impossible date: a day that is not on any calendar.
    bad_dates = rng.sample(IMPOSSIBLE_DATES, PLANT_COUNTS["impossible_date"])
    for d, bad in zip(take(pool, PLANT_COUNTS["impossible_date"]), bad_dates):
        found.append((d["deal_id"], "impossible_date",
                      f"expected_close_date changed to {bad}"))
        d["expected_close_date"] = bad

    # 5. A won deal whose probability is not 100.
    for d in take(pool, PLANT_COUNTS["won_but_probability_not_100"],
                  ok=lambda deal: deal["status"] == "Won"):
        wrong = rng.choice([10, 30, 50, 70, 90])
        found.append((d["deal_id"], "won_but_probability_not_100",
                      f"close_probability changed from 100 to {wrong}"))
        d["close_probability"] = wrong

    # 6. Firm name typed in a different style.
    for d in take(pool, PLANT_COUNTS["typed_name_variant"]):
        standard = name_of[d["company_id"]]
        label, typed = rng.choice(variant_options(standard))
        assert typed != standard
        assert normalise_name(typed) == normalise_name(standard)
        d["account_name_typed"] = typed
        found.append((d["deal_id"], "typed_name_variant",
                      f"name typed as: {label}"))

    key = []
    for n, (deal_id, problem_type, what) in enumerate(found, start=1):
        key.append([f"P{n:02d}", deal_id, problem_type, what,
                    EXPECTED_HANDLING[problem_type]])

    deals.sort(key=lambda d: d["deal_id"])
    return deals, key


def find_problems(deals, standard_names):
    """Look for the planted kinds of mistake WITHOUT using the answer key.

    Returns a set of (deal_id, problem_type). Why: a self-test. If this
    independent finder returns exactly what we planted, the answer key is
    complete and the mistakes are detectable.
    """
    found = set()
    first_seen = {}
    for d in sorted(deals, key=lambda x: x["deal_id"]):
        # a repeat has the same content as an earlier deal (id differs)
        fingerprint = (d["region_id"], d["salesperson_id"],
                       normalise_name(d["account_name_typed"]), d["product"],
                       d["deal_value"], d["created_date"], d["expected_close_date"])
        if fingerprint in first_seen:
            found.add((d["deal_id"], "repeated_deal"))
        else:
            first_seen[fingerprint] = d["deal_id"]

        if d["salesperson_id"] == "":
            found.add((d["deal_id"], "missing_owner"))

        created = parse_date(d["created_date"])
        close = parse_date(d["expected_close_date"])
        if created is None or close is None:
            found.add((d["deal_id"], "impossible_date"))
        elif close < created:
            found.add((d["deal_id"], "close_before_created"))

        if d["status"] == "Won" and d["close_probability"] != 100:
            found.add((d["deal_id"], "won_but_probability_not_100"))

        if d["account_name_typed"] not in standard_names:
            found.add((d["deal_id"], "typed_name_variant"))
    return found


# ---------------------------------------------------------------------------
# Step 4: last week's snapshot
# ---------------------------------------------------------------------------
def make_last_week(rng, clean_deals):
    """Build last week's snapshot from the clean deals. Return (rows, counts).

    Last week: deals created in the last 7 days did not exist yet; deals that
    closed this week were still open; some open deals had another probability;
    some deals had a smaller value. Why: the weekly archive comparison needs
    a "before" picture that differs from "now" in known ways.
    """
    cutoff = TODAY - timedelta(days=LAST_WEEK_DAYS)
    existing = [dict(d) for d in clean_deals
                if date.fromisoformat(d["created_date"]) <= cutoff]
    counts = {"new_this_week": len(clean_deals) - len(existing)}

    # deals that closed during the last 7 days were still open last week
    closed_ids = set()
    for d in existing:
        close = date.fromisoformat(d["expected_close_date"])
        if d["status"] in ("Won", "Lost") and cutoff < close <= TODAY:
            d["status"] = "Open"
            d["close_probability"] = rng.choice([40, 50, 60, 70, 80, 90])
            closed_ids.add(d["deal_id"])
    counts["closed_this_week"] = len(closed_ids)

    # some deals that are open now had a different probability last week
    still_open = [d for d in existing
                  if d["status"] == "Open" and d["deal_id"] not in closed_ids]
    moved = rng.sample(still_open, N_PROBABILITY_MOVES)
    moved_ids = {d["deal_id"] for d in moved}
    for d in moved:
        now = d["close_probability"]
        step = rng.choice([-20, -10, 10, 20])
        before = min(max(now + step, 10), 90)
        if before == now:
            before = now - 10 if now > 10 else now + 10
        assert before != now
        d["close_probability"] = before
    counts["probability_moved"] = len(moved)

    # some deals were smaller last week (the value grew since)
    untouched = [d for d in still_open if d["deal_id"] not in moved_ids]
    resized = rng.sample(untouched, N_VALUE_MOVES)
    for d in resized:
        before = max(2000, int(round(d["deal_value"] * rng.uniform(0.8, 0.95), -2)))
        assert before != d["deal_value"]
        d["deal_value"] = before
    counts["value_moved"] = len(resized)

    existing.sort(key=lambda d: d["deal_id"])
    return existing, counts


# ---------------------------------------------------------------------------
# Step 5: the name map
# ---------------------------------------------------------------------------
def make_name_map(deals, last_week, companies):
    """List every company name as typed, with the firm it really is.

    kind is "standard" when the typed name equals the firm's official name,
    otherwise "variant". Why: the sheet later fixes typed variants by looking
    them up here, so every firm rolls up under one standard name.
    """
    standard = {c[1]: c[0] for c in companies}
    typed_to_company = {}
    for d in deals + last_week:
        name = d["account_name_typed"]
        if name in standard:
            typed_to_company[name] = standard[name]
        else:
            matches = [c for c in companies
                       if normalise_name(c[1]) == normalise_name(name)]
            assert len(matches) == 1, "typed name does not match exactly one firm"
            typed_to_company[name] = matches[0][0]
    rows = [[name, cid, "standard" if name in standard else "variant"]
            for name, cid in typed_to_company.items()]
    rows.sort(key=lambda r: (r[1], r[2], r[0]))
    return rows


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------
def main():
    """Run every step in order and write the files.

    Why: one command rebuilds all the demo data the same way every time.
    """
    rng = random.Random(SEED)                    # clean world
    regions = make_regions()
    salespeople = make_salespeople(rng, regions)
    companies = make_companies(rng, regions)
    clean_deals = make_deals(rng, salespeople, companies)

    run_clean_checks(regions, salespeople, companies, clean_deals)

    # separate random streams, so changing one step never changes the others
    deals, key = plant_problems(random.Random(SEED + 1), clean_deals, companies)
    last_week, week_counts = make_last_week(random.Random(SEED + 2), clean_deals)
    name_map = make_name_map(deals, last_week, companies)

    # self-test: the independent finder must find exactly what was planted
    standard_names = {c[1] for c in companies}
    assert find_problems(deals, standard_names) == {(r[1], r[2]) for r in key}, \
        "planted mistakes do not match what the finder sees"
    for problem_type, wanted in PLANT_COUNTS.items():
        assert sum(1 for r in key if r[2] == problem_type) == wanted
    assert find_problems(last_week, standard_names) == set(), "last week should be clean"

    OUT_DIR.mkdir(exist_ok=True)
    write_csv(OUT_DIR / "regions.csv", ["region_id", "region_name"], regions)
    write_csv(OUT_DIR / "salespeople.csv",
              ["salesperson_id", "salesperson_name", "region_id"], salespeople)
    write_csv(OUT_DIR / "companies.csv",
              ["company_id", "company_name", "parent_company_id",
               "region_id", "account_type"], companies)
    write_csv(OUT_DIR / "deals.csv", DEAL_COLUMNS, [deal_row(d) for d in deals])
    write_csv(OUT_DIR / "deals_last_week.csv", DEAL_COLUMNS,
              [deal_row(d) for d in last_week])
    write_csv(OUT_DIR / "name_map.csv",
              ["typed_name", "company_id", "kind"], name_map)
    write_csv(OUT_DIR / "planted_problems.csv",
              ["problem_id", "deal_id", "problem_type", "what_was_changed",
               "expected_handling"], key)

    (OUT_DIR / "ABOUT.txt").write_text(
        "Illustrative data.\n"
        "Every name, company and number in these files is made up.\n"
        "Created by generate_data.py with a fixed random seed.\n"
        f"Fixed 'today' date: {TODAY.isoformat()}.\n"
        "deals.csv holds planted mistakes on purpose; planted_problems.csv is the answer key.\n",
        encoding="utf-8", newline="\n")

    # data for the newer tabs; it only reads the data above and never changes it
    firm_roots = {c[1].split()[0] for c in companies}
    prospect_pool = [f"{root} {sector} {LEGAL_SUFFIX}"
                     for root in sorted((a + b).capitalize()
                                        for a in ROOT_START for b in ROOT_END)
                     if root not in firm_roots
                     for sector in SECTOR_WORDS]
    extra_counts = extra_data.build_and_write(
        SEED, TODAY, OUT_DIR, write_csv, regions, salespeople, companies,
        deals, key, FIRST_NAMES,
        [(a + b).capitalize() for a in SURNAME_START for b in SURNAME_END],
        prospect_pool)
    print("Extra files (rows):", extra_counts)

    print(f"Wrote {len(regions)} regions, {len(salespeople)} salespeople, "
          f"{len(companies)} companies, {len(deals)} deals "
          f"({N_DEALS} clean + {PLANT_COUNTS['repeated_deal']} repeats), "
          f"{len(last_week)} deals last week, {len(name_map)} typed names, "
          f"{len(key)} planted problems to {OUT_DIR}")
    print("Last week changes:", week_counts)


if __name__ == "__main__":
    main()
