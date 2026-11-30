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


def expected_reports():
    """Every report table, keyed by the names listed at the top of this file."""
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
    for name, wanted in expected.items():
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
    checks = [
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
