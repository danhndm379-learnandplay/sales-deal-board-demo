"""Made-up data generator for sales-deal-board-demo.

ILLUSTRATIVE DATA ONLY. Every region, company, person, product and number
below is invented. Nothing comes from a real employer, client or person.

WHAT THIS SCRIPT DOES, IN PLAIN WORDS
  1. It invents a small sales world: 6 regions, 18 salespeople, about 60
     companies (some are parent firms with subsidiaries) and 900 deals. The
     board year runs from December 2025 to the demo's "today". A few Existing
     firms are "quiet": they spent money in earlier years but have nothing won
     or open now. These are the gaps ("white space") a sales team should chase.
  2. It checks that this clean world makes sense (links, dates, names).
  3. It then PLANTS a few known mistakes into this week's deals: repeated
     deals, a missing owner, wrong dates, a wrong probability, open deals past
     their close date and company names typed in a different style. Each planted mistake is written into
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
BOARD_START = date(2025, 12, 1)    # first month of the board year (and of the targets)
SHORTEST_DEAL_DAYS = 14            # a deal closes 14 to 120 days after it is created
LONGEST_DEAL_DAYS = 120
# deals may start before the board year, so that December 2025 already has closes
EARLIEST_CREATED = BOARD_START - timedelta(days=LONGEST_DEAL_DAYS)
N_DEALS = 900
WON_AND_LOST_WEIGHTS = [60, 40]    # of the deals that have closed, about 60 percent are won
VALUE_LOW, VALUE_HIGH = 0.7, 1.3   # deal value = list price of the product x 0.7 to 1.3
N_QUIET_FIRMS = 10                 # Existing firms with nothing won or open (white space)
N_QUIET_WITH_LOST_DEAL = 5         # of those, how many tried this year and lost
MAX_QUIET_PER_REGION = 2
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
    "open_past_expected_close": 6,
    "typed_name_variant": 12,
}

# What a later check should do with each kind of planted mistake.
EXPECTED_HANDLING = {
    "repeated_deal": "Keep one copy and drop the repeat",
    "missing_owner": "Flag and send to a manager to assign an owner",
    "close_before_created": "Flag the dates for correction",
    "impossible_date": "Flag the date as not a real calendar day",
    "won_but_probability_not_100": "Flag; a won deal must be 100 percent",
    "open_past_expected_close": "Flag so the owner updates the date or closes the deal",
    "typed_name_variant": "Map to the standard firm using name_map.csv",
}

# Last week's snapshot: how many deals changed since then.
LAST_WEEK_DAYS = 7
N_PROBABILITY_MOVES = 25           # open deals whose probability moved
N_VALUE_MOVES = 10                 # open deals whose value changed
N_REMOVED = 3                      # deals that were on last week's board but are gone now

# The columns of the deal files (deals.csv and deals_last_week.csv).
DEAL_COLUMNS = ["deal_id", "region_id", "salesperson_id", "account_name_typed",
                "product", "package_tier", "delivery_site", "status", "close_probability",
                "created_date", "expected_close_date",
                "setup_choice", "setup_amount", "training_choice", "training_amount",
                "support_choice", "support_amount", "other_amount", "deal_value",
                "billing_status", "invoice_number"]

# The amounts that add up to the deal value.
AMOUNT_COLUMNS = ["setup_amount", "training_amount", "support_amount", "other_amount"]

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

# The products that can be sold, with their list price. They come from the product
# list in extra_data.py, so there is only one copy of names and prices.
LIST_PRICE = {name: price for name, _, price, active in extra_data.PRODUCT_CATALOGUE
              if active == "Yes"}
PRODUCTS = list(LIST_PRICE)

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
    New or Existing tag for the new-client ranking.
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
        # Why: the new-client ranking only counts New accounts.
        return "New" if rng.random() < SHARE_NEW_ACCOUNTS else "Existing"

    for root in roots[:N_PARENTS]:
        parent_id = new_id()
        parent_type = pick_type()
        companies.append((parent_id, f"{root.capitalize()} Group", "",
                          "", parent_type))
        sectors = rng.sample(SECTOR_WORDS, rng.randint(2, 4))
        for sector in sectors:
            # a subsidiary has the same account type as its parent
            companies.append((new_id(),
                              f"{root.capitalize()} {sector} {LEGAL_SUFFIX}",
                              parent_id, "", parent_type))

    for root in roots[N_PARENTS:]:
        sector = rng.choice(SECTOR_WORDS)
        companies.append((new_id(),
                          f"{root.capitalize()} {sector} {LEGAL_SUFFIX}",
                          "", "", pick_type()))

    # spread the firms evenly over the regions, in a shuffled order, so that
    # every region has a fair share of customers
    order = list(range(len(companies)))
    rng.shuffle(order)
    for position, index in enumerate(order):
        company_id, name, parent, _, account_type = companies[index]
        companies[index] = (company_id, name, parent,
                            region_ids[position % len(region_ids)], account_type)
    return companies


def pick_quiet_firms(rng, companies):
    """Choose the Existing firms that will have nothing won or open.

    At most 2 per region. Why: the account summary needs real "white space":
    firms that spent money before and have no deal in play now.
    """
    candidates = [c for c in companies if c[4] == "Existing"]
    rng.shuffle(candidates)
    chosen, per_region = [], {}
    for company in candidates:
        if per_region.get(company[3], 0) < MAX_QUIET_PER_REGION:
            chosen.append(company[0])
            per_region[company[3]] = per_region.get(company[3], 0) + 1
        if len(chosen) == N_QUIET_FIRMS:
            return chosen
    raise AssertionError("not enough Existing firms to make the quiet ones")


def make_dates(rng, must_be_closed):
    """Pick a created date and an expected close date that falls in the board year.

    Why: every closed deal then belongs to a month that has a target, so the
    monthly figures add up to the yearly total. 'must_be_closed' asks for a
    close date before today.
    """
    while True:
        created = EARLIEST_CREATED + timedelta(
            days=rng.randint(0, (TODAY - EARLIEST_CREATED).days))
        close = created + timedelta(
            days=rng.randint(SHORTEST_DEAL_DAYS, LONGEST_DEAL_DAYS))
        if close >= BOARD_START and (close < TODAY or not must_be_closed):
            return created, close


def make_deals(rng, salespeople, companies, quiet_firms):
    """Make the clean deals.

    A deal belongs to a firm, and is owned by a salesperson from the firm's
    region. A deal whose close date has passed is Won or Lost; a deal whose
    close date is still ahead is Open. Won deals are 100 percent, lost deals 0
    percent, open deals 10 to 90 percent. Every firm that is not "quiet" gets
    deals; some quiet firms get one lost deal and the rest get none. Why: this
    gives the board a realistic pipeline and closed revenue to add up. The "company_id" key is used only inside this script;
    the CSV shows the name as typed.
    """
    people_by_region = {}
    for sid, _, region_id in salespeople:
        people_by_region.setdefault(region_id, []).append(sid)
    # some salespeople sell more than others, so leaderboards look real
    person_weight = {s[0]: rng.uniform(0.7, 1.4) for s in salespeople}
    company_weight = [rng.uniform(0.3, 2.0) for _ in companies]

    # first: one deal per busy firm and one lost deal for some quiet firms,
    # then the rest picked by weight from the busy firms only
    busy = [i for i, c in enumerate(companies) if c[0] not in quiet_firms]
    lost_only = [i for i, c in enumerate(companies)
                 if c[0] in quiet_firms[:N_QUIET_WITH_LOST_DEAL]]
    picks = busy + lost_only
    picks += rng.choices(busy, weights=[company_weight[i] for i in busy],
                         k=N_DEALS - len(picks))

    raw = []
    for idx in picks:
        company_id, _, _, region_id, account_type = companies[idx]
        ids = people_by_region[region_id]
        sid = rng.choices(ids, weights=[person_weight[i] for i in ids])[0]
        quiet = company_id in quiet_firms
        created, close = make_dates(rng, must_be_closed=quiet)
        product = rng.choice(PRODUCTS)
        value = int(round(LIST_PRICE[product] * rng.uniform(VALUE_LOW, VALUE_HIGH), -2))

        # status and close probability
        if quiet:
            status = "Lost"
        elif close < TODAY:
            status = rng.choices(["Won", "Lost"], weights=WON_AND_LOST_WEIGHTS)[0]
        else:
            status = "Open"
        if status == "Won":
            prob = 100
        elif status == "Lost":
            prob = 0
        else:
            prob = rng.choice([10, 20, 30, 40, 50, 60, 70, 80, 90])

        raw.append((created, close, region_id, sid, company_id,
                    product, value, prob, status))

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
# Step 1b: how each deal is sold
# ---------------------------------------------------------------------------
def split_value(rng, total, parts):
    """Split 'total' into 'parts' amounts of whole hundreds that add up to it exactly.

    Why: the deal value is the sum of its add-on amounts, so the parts must
    add up to the value the deal already has.
    """
    weights = [rng.uniform(1.0, 3.0) for _ in range(parts)]
    amounts = [int(round(total * w / sum(weights), -2)) for w in weights[:-1]]
    amounts.append(total - sum(amounts))
    return amounts


def add_selling_details(rng, deals):
    """Give each clean deal a package tier, a delivery site, add-ons and billing.

    Add-ons: one to three of Setup, Training and Support, sometimes with an
    "other" amount. The deal value does not change; it is only split into
    parts. Billing: only a won deal can be invoiced; the older the win, the
    more likely it is paid. Why: the board needs these columns for its
    drop-down lists, and the numbers must stay consistent.
    """
    addons = extra_data.ADDON_LIST          # [(key, [choices]), ...]
    next_invoice = 1
    for deal in deals:
        deal["package_tier"] = rng.choice(extra_data.PACKAGE_TIERS)
        region_site = extra_data.DELIVERY_SITES[1 + int(deal["region_id"][1:]) - 1]
        deal["delivery_site"] = region_site if rng.random() < 0.7 else extra_data.DELIVERY_SITES[0]

        bought = rng.sample([key for key, _ in addons], rng.choice([1, 2, 2, 3]))
        has_other = rng.random() < 0.15
        amounts = split_value(rng, deal["deal_value"], len(bought) + (1 if has_other else 0))
        deal["other_amount"] = amounts.pop() if has_other else 0
        for key, choices in addons:
            amount = amounts[bought.index(key)] if key in bought else 0
            deal[f"{key}_amount"] = amount
            # the dearer choice goes with the bigger share of the deal
            if amount == 0:
                deal[f"{key}_choice"] = extra_data.ADDON_NONE
            else:
                deal[f"{key}_choice"] = choices[1] if amount >= deal["deal_value"] * 0.4 else choices[0]

        deal["billing_status"], deal["invoice_number"] = extra_data.BILLING_NONE, ""
        if deal["status"] == "Won":
            age = (TODAY - date.fromisoformat(deal["expected_close_date"])).days
            if age < 14:
                status = rng.choices(["Not invoiced", "Invoiced"], weights=[60, 40])[0]
            elif age < 45:
                status = rng.choices(["Invoiced", "Paid"], weights=[60, 40])[0]
            else:
                status = rng.choices(["Paid", "Overdue", "Invoiced"], weights=[85, 8, 7])[0]
            deal["billing_status"] = status
            if status != extra_data.BILLING_NONE:
                deal["invoice_number"] = f"INV-DEMO-{next_invoice:04d}"
                next_invoice += 1


# ---------------------------------------------------------------------------
# Step 2: check the clean world
# ---------------------------------------------------------------------------
def run_clean_checks(regions, salespeople, companies, deals, quiet_firms):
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

    for d in deals:
        assert d["region_id"] in region_ids
        sid = d["salesperson_id"]
        assert sid in people and people[sid][2] == d["region_id"], "salesperson/region mismatch"
        cid = d["company_id"]
        assert cid in comp and comp[cid][3] == d["region_id"], "company/region mismatch"
        assert d["account_name_typed"] == comp[cid][1], "typed name differs from firm name"
        assert EARLIEST_CREATED.isoformat() <= d["created_date"] <= TODAY.isoformat(), "created date outside window"
        assert d["expected_close_date"] >= d["created_date"], "close before created"
        assert d["expected_close_date"] >= BOARD_START.isoformat(), "closes before the board year"
        assert (d["status"] == "Open") == (d["expected_close_date"] >= TODAY.isoformat()), \
            "only deals still ahead of their close date may be open"
        prob, status = d["close_probability"], d["status"]
        assert (status == "Won" and prob == 100) or (status == "Lost" and prob == 0) \
            or (status == "Open" and 10 <= prob <= 90), "probability does not match status"
        price = LIST_PRICE[d["product"]]
        assert price * VALUE_LOW - 50 <= d["deal_value"] <= price * VALUE_HIGH + 50, \
            "deal value is too far from the list price"
        assert sum(d[c] for c in AMOUNT_COLUMNS) == d["deal_value"], "amounts do not add up"
        assert all(d[c] >= 0 and d[c] % 100 == 0 for c in AMOUNT_COLUMNS)
        for key, _ in extra_data.ADDON_LIST:
            assert (d[f"{key}_choice"] == extra_data.ADDON_NONE) == (d[f"{key}_amount"] == 0)
        billed = d["billing_status"] != extra_data.BILLING_NONE
        assert billed == bool(d["invoice_number"]) and (not billed or d["status"] == "Won")

    # every firm has something won or open, except the quiet ones, which have nothing
    in_play = {d["company_id"] for d in deals if d["status"] in ("Won", "Open")}
    assert in_play == set(comp) - set(quiet_firms), "quiet firms are not as planned"
    assert len(quiet_firms) == N_QUIET_FIRMS
    assert all(comp[c][4] == "Existing" for c in quiet_firms)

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

    # 6. An open deal whose expected close date has already passed.
    old_enough = (TODAY - timedelta(days=30)).isoformat()
    for d in take(pool, PLANT_COUNTS["open_past_expected_close"],
                  ok=lambda deal: deal["status"] == "Open"
                  and deal["created_date"] <= old_enough):
        created = date.fromisoformat(d["created_date"])
        passed = created + timedelta(
            days=rng.randint(SHORTEST_DEAL_DAYS, (TODAY - created).days - 1))
        found.append((d["deal_id"], "open_past_expected_close",
                      f"expected_close_date moved from {d['expected_close_date']} to {passed.isoformat()}"))
        d["expected_close_date"] = passed.isoformat()

    # 7. Firm name typed in a different style.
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


def find_problems(deals, standard_names, as_of=TODAY):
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
                       normalise_name(d["account_name_typed"]), d["product"], d["package_tier"],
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
        elif d["status"] == "Open" and close < as_of:
            found.add((d["deal_id"], "open_past_expected_close"))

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
    some deals had a smaller value; and a few deals were on the board that are
    gone now. Why: the weekly archive comparison needs a "before" picture that
    differs from "now" in known ways.
    """
    cutoff = TODAY - timedelta(days=LAST_WEEK_DAYS)
    existing = [dict(d) for d in clean_deals
                if date.fromisoformat(d["created_date"]) <= cutoff]
    counts = {"new_this_week": len(clean_deals) - len(existing)}

    # deals that closed during the last 7 days were still open last week
    closed_ids = set()
    for d in existing:
        close = date.fromisoformat(d["expected_close_date"])
        if d["status"] in ("Won", "Lost") and cutoff <= close < TODAY:
            d["status"] = "Open"
            d["close_probability"] = rng.choice([40, 50, 60, 70, 80, 90])
            d["billing_status"], d["invoice_number"] = extra_data.BILLING_NONE, ""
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
        # take the difference off the biggest amount, so the parts still add up
        biggest = max(AMOUNT_COLUMNS, key=lambda c: d[c])
        d[biggest] -= d["deal_value"] - before
        assert d[biggest] > 0
        d["deal_value"] = before
    counts["value_moved"] = len(resized)

    # a few open deals that were deleted during the week. They get ids that
    # this week's file never uses, and a different product, so they are not
    # copies of another deal
    resized_ids = {d["deal_id"] for d in resized}
    templates = rng.sample([d for d in untouched if d["deal_id"] not in resized_ids],
                           N_REMOVED)
    first_free = N_DEALS + PLANT_COUNTS["repeated_deal"] + 1
    for offset, template in enumerate(templates):
        gone = dict(template)
        gone["deal_id"] = f"D{first_free + offset:04d}"
        gone["product"] = PRODUCTS[(PRODUCTS.index(template["product"]) + 1) % len(PRODUCTS)]
        gone["deal_value"] = LIST_PRICE[gone["product"]]
        for column in AMOUNT_COLUMNS:
            gone[column] = 0
        gone["setup_amount"] = gone["deal_value"]
        gone["setup_choice"] = extra_data.ADDON_LIST[0][1][1]
        for key, _ in extra_data.ADDON_LIST[1:]:
            gone[f"{key}_choice"] = extra_data.ADDON_NONE
        existing.append(gone)
    counts["removed_since"] = len(templates)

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
    quiet_firms = pick_quiet_firms(random.Random(SEED + 3), companies)
    clean_deals = make_deals(rng, salespeople, companies, quiet_firms)

    # a separate random stream, so adding these columns changed no other number
    add_selling_details(random.Random(SEED + 4), clean_deals)

    run_clean_checks(regions, salespeople, companies, clean_deals, quiet_firms)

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
    assert find_problems(last_week, standard_names,
                         as_of=TODAY - timedelta(days=LAST_WEEK_DAYS)) == set(), \
        "last week should be clean"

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
        prospect_pool, quiet_firms)
    print("Extra files (rows):", extra_counts)

    print(f"Wrote {len(regions)} regions, {len(salespeople)} salespeople, "
          f"{len(companies)} companies, {len(deals)} deals "
          f"({N_DEALS} clean + {PLANT_COUNTS['repeated_deal']} repeats), "
          f"{len(last_week)} deals last week, {len(name_map)} typed names, "
          f"{len(key)} planted problems to {OUT_DIR}")
    print("Last week changes:", week_counts)


if __name__ == "__main__":
    main()
