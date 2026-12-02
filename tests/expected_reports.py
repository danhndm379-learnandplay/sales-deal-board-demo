"""What the report tabs should show, worked out from the CSV files only.

ILLUSTRATIVE DATA ONLY. Every name and number is made up.

What this does: reads the saved files in the data folder and works out every row of
the report tabs again. It shares no code with the Apps Script, so a wrong formula
cannot hide itself. The expected values are for the demo data as first loaded.

Run:
  python tests/expected_reports.py
      prints the expected totals and checks that they agree with each other
  python tests/expected_reports.py --compare live.json
      compares them, cell by cell, with values read from the demo Sheet

live.json holds one list of rows for each name below. Each list starts at the first
data row (row 3), except "Delivery counts", which is the banner row from column F.
  "Pipeline Summary"  columns A to D
  "Closed Won"        columns A to I
  "Renewals"          columns A to H
  "Delivery Tracker"  columns A to O
  "Delivery counts"   F1 to O1
  "Checks"            columns A to D
  "Monthly Results"   columns A to U
  "Sales by Product"  columns A to I
  "Monthly Leaderboard 2026-11"  columns A to G, with that month picked in G1
  "New Client Ranking 2026-11"   columns A to E, with that month picked in G1
The two rankings have one name for each month. Only the months in the file are
compared, but each ranking needs at least one.
  "Account Summary"        columns A to N, the firms and the total row
  "Hierarchy"              columns A to H, the groups, the firms with no group, the total
  "Weekly Summary"         A to D from row 3: each kind of change
  "Weekly Regions"         F to N from row 3: the counts by region, then the total
  "Weekly List"            A to M from row 12: the deals that changed
  "Lead Routing"           columns C to F: market, owner, result and reason
  "Start Here"             columns A to B from row 3: the key figures
  "Account View <firm> | measures"   A to B from row 3, with that firm picked in B3
  "Account View <firm> | won"        D to H     "... | open"  J to O     "... | contacts"  Q to U
Each Account View firm in the file is compared. At least one is needed.

Uses only Python's built-in library.
"""

import csv
import json
import sys
from datetime import date, timedelta
from pathlib import Path

DATA = Path(__file__).resolve().parent.parent / "data"
DEMO_TODAY = date(2026, 11, 24)
WINDOW_DAYS = 90
UNASSIGNED = "UNASSIGNED"
NOT_ON_LIST = "Not on the salesperson list"
RANKINGS = ("Monthly Leaderboard", "New Client Ranking")
NO_GROUP = "Firms with no parent and no subsidiaries"
ANY = "<any value>"          # in a wanted row: this cell is not compared
CHECK_COUNT = 27             # 9 checks worked out by the script and 18 by formulas
LEAD_TEXT = {
    "found": "Calling code {code} is on the calling codes tab",
    "unknown": "Calling code {code} is not on the calling codes tab",
    "short": "The phone number has fewer than {digits} digits",
    "no_number": "The lead has no phone number",
    "bad_json": "The lead is not valid JSON",
}


def read(name):
    """Read one CSV file as a list of dictionaries (column name to text)."""
    with open(DATA / name, newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def master_list():
    """Every deal the master list should hold: all deals except the planted repeats."""
    regions = {r["region_id"]: r["region_name"] for r in read("regions.csv")}
    people = {p["salesperson_id"]: p["salesperson_name"] for p in read("salespeople.csv")}
    firms = {f["company_id"]: f for f in read("companies.csv")}
    typed = {r["typed_name"]: r["company_id"] for r in read("name_map.csv")}
    repeats = {k["deal_id"] for k in read("planted_problems.csv")
               if k["problem_type"] == "repeated_deal"}
    rows = []
    for d in read("deals.csv"):
        if d["deal_id"] in repeats:
            continue
        firm = firms[typed[d["account_name_typed"]]]
        rows.append({
            "id": d["deal_id"], "region": regions[d["region_id"]],
            "owner": people.get(d["salesperson_id"], UNASSIGNED),
            "account": firm["company_name"], "type": firm["account_type"],
            "product": d["product"], "value": int(d["deal_value"]),
            "probability": int(d["close_probability"]), "status": d["status"],
            "close": d["expected_close_date"], "billing": d["billing_status"],
        })
    return rows


def real_date(text):
    """True for a day that exists on a calendar, written like 2026-03-09."""
    try:
        return date.fromisoformat(text).isoformat() == text
    except ValueError:
        return False


def percent(value, target):
    """Value as a share of the target, the way the Sheet shows it (halves go up)."""
    return f"{(value * 200 + target) // (2 * target)}%" if target > 0 else ""


def month_figures():
    """Every salesperson and month: wins, won value, target and the new account figures."""
    master = master_list()
    won = [d for d in master if d["status"] == "Won"]
    counted = [d for d in won if real_date(d["close"])]
    regions = {r["region_id"]: r["region_name"] for r in read("regions.csv")}
    targets = read("targets.csv")
    months = sorted({t["month"] for t in targets})
    rows = []
    for month in months:
        for person in read("salespeople.csv"):
            mine = [d for d in counted
                    if d["owner"] == person["salesperson_name"] and d["close"][:7] == month]
            new = [d for d in mine if d["type"] == "New"]
            target = sum(int(t["target_value"]) for t in targets
                         if t["month"] == month and t["salesperson_id"] == person["salesperson_id"])
            rows.append({
                "month": month, "name": person["salesperson_name"],
                "region": regions[person["region_id"]],
                "wins": len(mine), "value": sum(d["value"] for d in mine), "target": target,
                "new_wins": len(new), "new_value": sum(d["value"] for d in new),
            })
    return months, rows, won, counted


def ranked(rows, wins, value):
    """Most won value first, then most wins, then name."""
    return sorted(rows, key=lambda r: (-r[value], -r[wins], r["name"]))


def counted_block():
    """[label, won deals, won value, new account wins, new account won value] rows."""
    months, rows, won, counted = month_figures()
    names = {p["salesperson_name"] for p in read("salespeople.csv")}
    in_table = [d for d in counted if d["owner"] in names and d["close"][:7] in months]
    groups = [
        ("Counted in the monthly table", in_table),
        ("Left out: no real close date", [d for d in won if not real_date(d["close"])]),
        ("Left out: owner not on the salesperson list",
         [d for d in counted if d["owner"] not in names]),
        ("Left out: month with no target",
         [d for d in counted if d["owner"] in names and d["close"][:7] not in months]),
        ("All won deals on the master list", won),
    ]
    out = []
    for label, deals in groups:
        new = [d for d in deals if d["type"] == "New"]
        out.append([label, len(deals), sum(d["value"] for d in deals),
                    len(new), sum(d["value"] for d in new)])
    return out


def performance_reports():
    """The results by month, both rankings for every month, and sales by product."""
    months, rows, won, counted = month_figures()
    out = {}

    # --- results by month: the table, the counted block, then the month list ----
    table_rows = [[r["month"], r["name"], r["region"], r["wins"], r["value"], r["target"],
                   percent(r["value"], r["target"]), r["new_wins"], r["new_value"]]
                  for r in rows]
    # the month list keeps the master list order: probability, then value, then deal ID
    ordered = sorted(counted, key=lambda d: (-d["probability"], -d["value"], d["id"]))
    listed = [[f'{d["owner"]} | {d["close"][:7]}', d["owner"], d["close"][:7], d["type"],
               d["value"]] for d in ordered]
    block = counted_block()
    lines = []
    for i in range(max(len(table_rows), len(listed))):
        line = [""] * 21
        if i < len(table_rows):
            line[0:9] = table_rows[i]
        if i < len(block):
            line[10:15] = block[i]
        if i < len(listed):
            line[16:21] = listed[i]
        lines.append(line)
    out["Monthly Results"] = lines

    # --- the two rankings, one table for each month ----------------------------
    for month in months:
        mine = [r for r in rows if r["month"] == month]
        out[f"Monthly Leaderboard {month}"] = [
            [rank, r["name"], r["region"], r["wins"], r["value"], r["target"],
             percent(r["value"], r["target"])]
            for rank, r in enumerate(ranked(mine, "wins", "value"), 1)]
        out[f"New Client Ranking {month}"] = [
            [rank, r["name"], r["region"], r["new_wins"], r["new_value"]]
            for rank, r in enumerate(ranked(mine, "new_wins", "new_value"), 1)]

    # --- sales by product, over all won deals ----------------------------------
    products = [p["product_name"] for p in read("products.csv")]
    regions = {r["region_id"]: r["region_name"] for r in read("regions.csv")}
    people = read("salespeople.csv")
    names = {p["salesperson_name"] for p in people}

    def by_product(deals):
        cells = [sum(d["value"] for d in deals if d["product"] == p) for p in products]
        return cells + [sum(d["value"] for d in deals)]

    sales = [[p["salesperson_name"], regions[p["region_id"]]]
             + by_product([d for d in won if d["owner"] == p["salesperson_name"]])
             for p in people]
    sales.append([NOT_ON_LIST, ""] + by_product([d for d in won if d["owner"] not in names]))
    sales.append(["Total", ""] + [sum(r[i] for r in sales) for i in range(2, 3 + len(products))])
    out["Sales by Product"] = sales
    return out



def pct(value, whole, places):
    """Value as a share of the whole, rounded half up, written like 5.4% or 35%."""
    from decimal import Decimal, ROUND_HALF_UP
    if not whole:
        return ""
    share = (Decimal(value) * 100 / Decimal(whole)).quantize(Decimal(1).scaleb(-places), rounding=ROUND_HALF_UP)
    return f"{share:.{places}f}%"


def customer_figures():
    """Every firm's won, open and spend figures, from the master list and the spend history."""
    master = master_list()
    firms = read("companies.csv")
    by_name = {f["company_name"]: f["company_id"] for f in firms}
    names = {f["company_id"]: f["company_name"] for f in firms}
    won, opened = {}, {}
    for f in firms:
        won[f["company_id"]] = [0, 0]
        opened[f["company_id"]] = [0, 0]
    for d in master:
        target = won if d["status"] == "Won" else opened if d["status"] == "Open" else None
        if target is not None:
            cell = target[by_name[d["account"]]]
            cell[0] += 1
            cell[1] += d["value"]
    spend = {}
    for s in read("spend_history.csv"):
        spend.setdefault(s["company_id"], {})[int(s["year"])] = int(s["spend"])
    years = sorted({int(s["year"]) for s in read("spend_history.csv")})
    return firms, names, won, opened, spend, years


def account_summary_rows():
    firms, names, won, opened, spend, years = customer_figures()
    rows = []
    for f in firms:
        i = f["company_id"]
        per_year = [spend.get(i, {}).get(y, 0) for y in years]
        total = sum(per_year)
        rows.append([i, f["company_name"], names.get(f["parent_company_id"], ""), f["parent_company_id"],
                     f["account_type"], won[i][0], won[i][1], opened[i][0], opened[i][1]] + per_year
                    + [total, "Yes" if total > 0 and won[i][0] == 0 and opened[i][0] == 0 else ""])
    sums = [sum(r[c] for r in rows) for c in range(5, 9 + len(years) + 1)]
    return rows + [["Total", "", "", "", ""] + sums + [sum(r[-1] == "Yes" for r in rows)]]


def group_rows():
    firms, names, won, opened, spend, years = customer_figures()
    parents = sorted({f["parent_company_id"] for f in firms if f["parent_company_id"]})
    total_won = sum(v[1] for v in won.values())
    rows = []
    for p in parents:
        subs = [f["company_id"] for f in firms if f["parent_company_id"] == p]
        own, sub_won = won[p][1], sum(won[s][1] for s in subs)
        group_open = opened[p][1] + sum(opened[s][1] for s in subs)
        rows.append([p, names[p], len(subs), own, sub_won, own + sub_won, group_open, pct(own + sub_won, total_won, 1)])
    alone = [f["company_id"] for f in firms if not f["parent_company_id"] and f["company_id"] not in parents]
    a_won = sum(won[a][1] for a in alone)
    a_open = sum(opened[a][1] for a in alone)
    rows.append(["", NO_GROUP, len(alone), a_won, 0, a_won, a_open, pct(a_won, total_won, 1)])
    body = rows
    rows = rows + [["", "Total", sum(r[2] for r in body[:-1])] + [sum(r[c] for r in body) for c in range(3, 7)]
                   + [pct(sum(r[5] for r in body), total_won, 1)]]
    return rows


def account_view(name):
    """The four blocks of the account view for one firm."""
    firms, names, won, opened, spend, years = customer_figures()
    master = master_list()
    firm = next(f for f in firms if f["company_name"] == name)
    i = firm["company_id"]
    per_year = [spend.get(i, {}).get(y, 0) for y in years]
    total = sum(per_year)
    measures = [["Firm shown (pick one)", name], ["Company ID", i], ["Parent firm", names.get(firm["parent_company_id"], "")],
                ["Account type", firm["account_type"]], ["Won deals", won[i][0]], ["Won value", won[i][1]],
                ["Open deals", opened[i][0]], ["Open value", opened[i][1]]]
    measures += [[f"Spend {y}", v] for y, v in zip(years, per_year)]
    measures += [["Total spend", total], ["White space", "Yes" if total > 0 and won[i][0] == 0 and opened[i][0] == 0 else ""]]
    mine = [d for d in master if d["account"] == name]
    won_deals = sorted((d for d in mine if d["status"] == "Won"), key=lambda d: d["id"])
    won_deals.sort(key=lambda d: d["close"], reverse=True)
    open_deals = sorted((d for d in mine if d["status"] == "Open"), key=lambda d: d["id"])
    open_deals.sort(key=lambda d: d["probability"], reverse=True)
    contacts = sorted((c for c in read("contacts.csv") if c["company_id"] == i), key=lambda c: c["contact_name"])
    contacts.sort(key=lambda c: c["is_main_contact"], reverse=True)
    return {
        "measures": measures,
        "won": [[d["id"], d["owner"], d["product"], d["value"], d["close"]] for d in won_deals],
        "open": [[d["id"], d["owner"], d["product"], d["value"], d["probability"], d["close"]] for d in open_deals],
        "contacts": [[c["contact_name"], c["job_role"], c["email"], c["phone"], c["is_main_contact"]] for c in contacts],
    }


def weekly_figures():
    """What changed since last week: the five kinds of change and the list of deals."""
    master = master_list()
    this = {d["id"]: d for d in master}
    last = {}
    for r in read("deals_last_week.csv"):
        last.setdefault(r["deal_id"], r)
    regions = {r["region_id"]: r["region_name"] for r in read("regions.csv")}
    rows = []
    for i in sorted(set(this) | set(last)):
        t, l = this.get(i), last.get(i)
        added, removed = bool(t) and not l, bool(l) and not t
        closed = bool(t and l) and l["status"] == "Open" and t["status"] in ("Won", "Lost")
        value = bool(t and l) and int(l["deal_value"]) != t["value"]
        prob = bool(t and l) and l["status"] == "Open" and t["status"] == "Open" and int(l["close_probability"]) != t["probability"]
        if not (added or removed or closed or value or prob):
            continue
        rows.append({
            "id": i, "region": t["region"] if t else regions[l["region_id"]],
            "last_status": l["status"] if l else "", "this_status": t["status"] if t else "",
            "last_prob": int(l["close_probability"]) if l else "", "this_prob": t["probability"] if t else "",
            "last_value": int(l["deal_value"]) if l else "", "this_value": t["value"] if t else "",
            "flags": [added, removed, closed, value, prob]})
    return rows, this, last, regions


def weekly_reports():
    rows, this, last, regions = weekly_figures()
    names = ["Added", "Removed", "Closed", "Value changed", "Probability changed"]
    num = lambda v: v if isinstance(v, int) else 0
    summary = []
    for k, name in enumerate(names):
        hit = [r for r in rows if r["flags"][k]]
        summary.append([name, len(hit), sum(num(r["last_value"]) for r in hit), sum(num(r["this_value"]) for r in hit)])
    table = []
    for rid, region in regions.items():
        mine = [r for r in rows if r["region"] == region]
        counts = [sum(r["flags"][k] for r in mine) for k in range(5)]
        open_last = sum(int(d["deal_value"]) for d in last.values() if d["region_id"] == rid and d["status"] == "Open")
        open_this = sum(d["value"] for d in this.values() if d["region"] == region and d["status"] == "Open")
        table.append([region] + counts + [open_last, open_this, open_this - open_last])
    table.append(["Total"] + [sum(r[c] for r in table) for c in range(1, 9)])
    listing = [[r["id"], r["region"], r["last_status"], r["this_status"], r["last_prob"], r["this_prob"], r["last_value"],
                r["this_value"]] + ["Yes" if f else "" for f in r["flags"]] for r in rows]
    return summary, table, listing


def lead_rows():
    people = {p["salesperson_id"]: p["salesperson_name"] for p in read("salespeople.csv")}
    codes = {c["calling_code"]: c for c in read("calling_codes.csv")}
    out = []
    for lead in json.loads((DATA / "sample_leads.json").read_text(encoding="utf-8")):
        digits = "".join(ch for ch in str(lead.get("phone") or "") if ch.isdigit())
        if not digits:
            out.append(["", "", "Needs review", LEAD_TEXT["no_number"]])
        elif len(digits) < 5:
            out.append(["", "", "Needs review", LEAD_TEXT["short"].format(digits=5)])
        elif digits[:5] not in codes:
            out.append(["", "", "Needs review", LEAD_TEXT["unknown"].format(code=digits[:5])])
        else:
            c = codes[digits[:5]]
            out.append([c["market"], people[c["owner_salesperson_id"]], "Routed", LEAD_TEXT["found"].format(code=digits[:5])])
    return out


def start_here_figures():
    master = master_list()
    won = [d for d in master if d["status"] == "Won"]
    won_value = sum(d["value"] for d in won)
    new_value = sum(d["value"] for d in won if d["type"] == "New")
    pipeline = expected_reports_core()["Pipeline Summary"][-1]
    delivery = expected_reports_core()["Delivery counts"][0]
    summary, table, listing = weekly_reports()
    white = account_summary_rows()[-1][-1]
    return [["Deals on the board", len(master)], ["Open pipeline value", pipeline[2]],
            ["Open pipeline, weighted by close probability", pipeline[3]], ["Won value", won_value],
            ["Share of won value from new accounts", pct(new_value, won_value, 0)],
            ["Contracts ending in the next 90 days", len(expected_reports_core()["Renewals"])],
            ["Delivery jobs overdue", delivery[delivery.index("Overdue") + 1]], ["White-space firms", white],
            ["Deals that changed since last week", len(listing)],
            ["Checks passing", f"{CHECK_COUNT} of {CHECK_COUNT}"]]


def expected_reports():
    """Every report table, keyed by the names listed at the top of this file."""
    out = expected_reports_core()
    out.update(performance_reports())
    out["Account Summary"] = account_summary_rows()
    out["Hierarchy"] = group_rows()
    summary, table, listing = weekly_reports()
    out["Weekly Summary"], out["Weekly Regions"], out["Weekly List"] = summary, table, listing
    out["Lead Routing"] = lead_rows()
    out["Start Here"] = start_here_figures()
    master = master_list()
    won_value = sum(d["value"] for d in master if d["status"] == "Won")
    open_value = sum(d["value"] for d in master if d["status"] == "Open")
    changes = sum(row[1] for row in summary)
    out["Checks"] = out["Checks"] + [
        ["Account summary: the firms add up to the won value", won_value, won_value, "PASS"],
        ["Account summary: the firms add up to the open value", open_value, open_value, "PASS"],
        # the numbers depend on which firm is picked, so only the result is compared
        ["Account view: the chosen firm agrees with the account summary", ANY, ANY, "PASS"],
        ["Parent groups: the groups and the other firms add up to the won value", won_value, won_value, "PASS"],
        ["Weekly comparison: the region table adds up to the change counts", changes, changes, "PASS"],
        ["Weekly comparison: this week's open value agrees with the pipeline", open_value, open_value, "PASS"],
        ["Lead routing: every lead has a result", len(out["Lead Routing"]), len(out["Lead Routing"]), "PASS"]]
    return out


def expected_reports_core():
    """The first report tables: pipeline, won deals, renewals, delivery and their checks."""
    master = master_list()
    by_id = {d["id"]: d for d in master}
    won = [d for d in master if d["status"] == "Won"]
    open_deals = [d for d in master if d["status"] == "Open"]
    details = read("won_deal_details.csv")
    out = {}

    # --- pipeline -------------------------------------------------------------
    pipeline = []
    for region in [r["region_name"] for r in read("regions.csv")]:
        mine = [d for d in open_deals if d["region"] == region]
        pipeline.append([region, len(mine), sum(d["value"] for d in mine),
                         sum(d["value"] * d["probability"] for d in mine) / 100])
    pipeline.append(["Total"] + [sum(row[i] for row in pipeline) for i in (1, 2, 3)])
    out["Pipeline Summary"] = pipeline

    # --- won deals, newest close date first (dates are text such as 2026-03-09)
    ordered = sorted(won, key=lambda d: d["id"])
    ordered.sort(key=lambda d: d["close"], reverse=True)   # keeps the ID order on ties
    out["Closed Won"] = [[d["id"], d["region"], d["owner"], d["account"], d["type"],
                          d["product"], d["value"], d["close"], d["billing"]]
                         for d in ordered]

    # --- renewals -------------------------------------------------------------
    last_day = DEMO_TODAY + timedelta(days=WINDOW_DAYS)
    renewals = []
    for row in details:
        deal = by_id.get(row["deal_id"])
        end = date.fromisoformat(row["contract_end_date"])
        if deal and deal["status"] == "Won" and DEMO_TODAY <= end <= last_day:
            renewals.append([row["contract_end_date"], (end - DEMO_TODAY).days, deal["id"],
                             deal["region"], deal["owner"], deal["account"],
                             deal["product"], deal["value"]])
    out["Renewals"] = sorted(renewals, key=lambda r: (r[0], r[2]))

    # --- delivery: typed columns, calculated columns, then the missing deals ----
    on_tab = {row["deal_id"] for row in details}
    missing = [[d["id"], d["region"], d["account"]]
               for d in sorted(won, key=lambda d: d["id"]) if d["id"] not in on_tab]
    delivery = []
    for position in range(max(len(details), len(missing))):
        line = [""] * 15
        if position < len(details):
            row = details[position]
            deal = by_id.get(row["deal_id"])
            overdue = (row["delivery_status"] != "Done"
                       and date.fromisoformat(row["delivery_due_date"]) < DEMO_TODAY)
            line[0:6] = [row["deal_id"], row["contract_start_date"], row["contract_end_date"],
                         row["admin_owner"], row["delivery_due_date"], row["delivery_status"]]
            line[6:11] = ([deal["region"], deal["account"], deal["value"], deal["status"]]
                          if deal else ["", "", "", ""]) + ["Overdue" if overdue else ""]
        if position < len(missing):
            line[12:15] = missing[position]
        delivery.append(line)
    out["Delivery Tracker"] = delivery

    # --- the count line on the delivery tab ------------------------------------
    statuses = sorted({row["delivery_status"] for row in details})
    counts = []
    for status in statuses:
        counts += [status, sum(row["delivery_status"] == status for row in details)]
    counts += ["Overdue", sum(line[10] == "Overdue" for line in delivery),
               "Won, not on this tab", len(missing)]
    out["Delivery counts"] = [counts]

    # --- the report checks: [expected, actual] must both equal these ------------
    won_value = sum(d["value"] for d in won)
    open_value = sum(d["value"] for d in open_deals)
    out["Checks"] = [
        ["Pipeline total counts every open deal on the master list", len(open_deals), len(open_deals)],
        ["Pipeline total value equals the open value on the master list", open_value, open_value],
        ["Won deal report lists every won deal", len(won), len(won)],
        ["Won deal report value equals the won value on the master list", won_value, won_value],
        ["Renewal report lists every won contract that ends in the window", len(renewals), len(renewals)],
        ["Every won deal has a delivery row or is listed as missing", len(won), len(won)],
    ]
    every = counted_block()[-1]
    people = len(read("salespeople.csv"))
    out["Checks"] += [
        ["Month report: counted and left-out won deals add up to every won deal", len(won), every[1]],
        ["Month report: counted and left-out values add up to the won value", won_value, every[2]],
        ["Month report: counted and left-out new account wins add up to all of them",
         sum(d["type"] == "New" for d in won), every[3]],
        ["The product columns add up to the won value", won_value, won_value],
        ["Both rankings list every salesperson for the chosen month", people * 2, people * 2],
    ]
    out["Checks"] = [row + ["PASS"] for row in out["Checks"]]
    return out


# ---------------------------------------------------------------------------
# Comparing with values read from the Sheet
# ---------------------------------------------------------------------------
def plain_cell(value):
    """One cell in a form that can be compared: numbers as numbers, the rest as text."""
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        return float(value)
    text = "" if value is None else str(value)
    try:
        return float(text.replace(",", "")) if text.strip() else ""
    except ValueError:
        return text


def plain_rows(rows):
    """Rows without empty cells at the end, and without empty rows."""
    out = []
    for row in rows:
        cells = [plain_cell(v) for v in row]
        while cells and cells[-1] == "":
            cells.pop()
        if cells:
            out.append(cells)
    return out


def same(a, b):
    if a == ANY:
        return True
    # a share written like 5.4%, against a share read as a plain fraction such as 0.054
    if isinstance(a, str) and a.endswith("%") and isinstance(b, float):
        places = len(a.rstrip("%").partition(".")[2])
        return abs(float(a.rstrip("%")) / 100 - b) <= 0.5 * 10 ** -(places + 2) + 1e-9
    if isinstance(a, float) and isinstance(b, float):
        return abs(a - b) < 0.5
    return a == b


def differences(name, wanted, live):
    """A list of plain-language differences (empty list = the tab is right)."""
    wanted, live = plain_rows(wanted), plain_rows(live)
    found = []
    if len(wanted) != len(live):
        found.append(f"{name}: expected {len(wanted)} rows, found {len(live)}")
    for r, (a, b) in enumerate(zip(wanted, live)):
        width = max(len(a), len(b))
        a, b = a + [""] * (width - len(a)), b + [""] * (width - len(b))
        for c in range(width):
            if not same(a[c], b[c]):
                found.append(f"{name}: data row {r + 1}, column {c + 1}: "
                             f"expected {a[c]!r}, found {b[c]!r}")
    return found


def compare(path):
    """Compare every table in the JSON file. Returns the number of tables that differ."""
    live = json.loads(Path(path).read_text(encoding="utf-8"))
    expected = expected_reports()
    failed = 0
    for ranking in RANKINGS:
        if not any(name.startswith(ranking + " ") for name in live):
            print(f"FAIL  {ranking}: no month of it is in the file")
            failed += 1
    views = [name for name in live if name.startswith("Account View ")]
    if not views:
        print("FAIL  Account View: no firm of it is in the file")
        failed += 1
    for name in views:
        firm, part = name[len("Account View "):].rsplit(" | ", 1)
        found = differences(name, account_view(firm)[part], live[name])
        if found:
            failed += 1
            print(f"FAIL  {name}: {len(found)} differences")
            for line in found[:5]:
                print("      " + line)
        else:
            print(f"PASS  {name}: {len(plain_rows(account_view(firm)[part]))} rows match")
    for name, wanted in expected.items():
        if name not in live and name.startswith(tuple(r + " " for r in RANKINGS)):
            continue              # a month that was not read from the Sheet
        if name not in live:
            print(f"FAIL  {name}: not in the file")
            failed += 1
            continue
        rows = live[name]
        if name == "Checks":      # the tab starts with the script's own checks
            names = {row[0] for row in wanted}
            rows = [row for row in rows if row and row[0] in names]
        found = differences(name, wanted, rows)
        cells = sum(len(r) for r in plain_rows(wanted))
        if found:
            failed += 1
            print(f"FAIL  {name}: {len(found)} differences")
            for line in found[:5]:
                print("      " + line)
        else:
            print(f"PASS  {name}: {len(plain_rows(wanted))} rows, {cells} cells match")
    return failed


def summary():
    """Print the expected totals and check that they agree with each other."""
    out = expected_reports()
    master = master_list()
    won_value = sum(d["value"] for d in master if d["status"] == "Won")
    total = out["Pipeline Summary"][-1]
    print(f"pipeline: {total[1]} open deals, value {total[2]:,}, value x probability {total[3]:,.0f}")
    print(f"won deals: {len(out['Closed Won'])} rows, value {won_value:,}")
    print(f"renewals: {len(out['Renewals'])} rows")
    counts = out["Delivery counts"][0]
    print("delivery: " + ", ".join(f"{counts[i]} {counts[i + 1]}" for i in range(0, len(counts), 2)))
    block = counted_block()
    print("month reports: " + "; ".join(f"{r[0]}: {r[1]} deals, {r[2]:,}" for r in block))
    new = block[-1]
    print(f"new account wins: {new[3]}, value {new[4]:,} (counted in the months: {block[0][3]})")
    sales_total = out["Sales by Product"][-1]
    print(f"sales by product: total {sales_total[-1]:,}")
    months = sorted(name.split()[-1] for name in out if name.startswith("Monthly Leaderboard "))
    ties = 0
    for month in months:
        board_rows = out[f"Monthly Leaderboard {month}"]
        figures = [(r[4], r[3]) for r in board_rows]
        ties += sum(a[0] == b[0] for a, b in zip(figures, figures[1:]) if a[0] > 0)
    print(f"leaderboard: {len(months)} months; equal won values decided by wins or name: {ties}")
    summary_rows = out["Account Summary"]
    print(f"account summary: {len(summary_rows) - 1} firms, white space {summary_rows[-1][-1]}, "
          f"won {summary_rows[-1][6]:,}, open {summary_rows[-1][8]:,}")
    groups = out["Hierarchy"]
    print(f"hierarchy: {len(groups) - 2} groups, groups plus other firms won {groups[-1][5]:,}")
    weekly = {row[0]: row[1] for row in out["Weekly Summary"]}
    print("weekly comparison: " + ", ".join(f"{v} {k.lower()}" for k, v in weekly.items()))
    print("lead routing: " + ", ".join(f"{row[2]}" for row in out["Lead Routing"]))
    people_count = len(read("salespeople.csv"))
    checks = [
        ("the firms add up to the won and the open value",
         summary_rows[-1][6] == won_value and summary_rows[-1][8] == sum(d["value"] for d in master if d["status"] == "Open")),
        ("61 firms, 10 of them white space, in 12 groups",
         (len(summary_rows) - 1, summary_rows[-1][-1], len(groups) - 2) == (61, 10, 12)),
        ("the groups and the other firms add up to the won value", groups[-1][5] == won_value),
        ("the weekly counts are 11 added, 3 removed, 15 closed, 10 value, 25 probability",
         [weekly[k] for k in ("Added", "Removed", "Closed", "Value changed", "Probability changed")] == [11, 3, 15, 10, 25]),
        ("four leads are routed and two need review",
         [row[2] for row in out["Lead Routing"]].count("Routed") == 4
         and [row[2] for row in out["Lead Routing"]].count("Needs review") == 2),
        ("the leads match the answers in lead_expected.csv",
         all((row[0], row[2]) == (e["expected_market"], e["expected_result"])
             for row, e in zip(out["Lead Routing"], read("lead_expected.csv")))),
        ("counted and left-out lines add up to all won deals, in all four columns",
         all(sum(r[i] for r in block[:-1]) == block[-1][i] for i in range(1, 5))),
        ("every month ranks every salesperson once",
         all(len({r[1] for r in out[f"{ranking} {m}"]}) == people_count
             for ranking in RANKINGS for m in months)),
        ("the product columns add up to the won value",
         sum(sales_total[2:-1]) == sales_total[-1] == won_value),
        ("the region rows add up to the open deals on the master list",
         total[1] == sum(d["status"] == "Open" for d in master)),
        ("the won rows add up to the won value", sum(r[6] for r in out["Closed Won"]) == won_value),
        ("the report tables are not empty", all(out[name] for name in out)),
    ]
    for title, ok in checks:
        print(("PASS  " if ok else "FAIL  ") + title)
    return sum(not ok for _, ok in checks)


if __name__ == "__main__":
    if len(sys.argv) == 3 and sys.argv[1] == "--compare":
        sys.exit(1 if compare(sys.argv[2]) else 0)
    if len(sys.argv) == 1:
        sys.exit(1 if summary() else 0)
    print(__doc__)
    sys.exit(2)
