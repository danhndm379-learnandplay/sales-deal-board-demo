# User guide (one page)

Illustrative data. Every name and number is made up.

## If you only have the view-only link

You can read every tab, but you cannot edit or change a drop-down. Start on **`Start Here`**: it shows the key figures, two small bar charts, and a link to every tab.

Good tabs to open next:

- **`All Deals`**: every deal in one list, best chances first. The `Source` column links back to the deal's region tab.
- **`Pipeline Summary`** and **`Closed Won`**: open and won deals.
- **`Monthly Leaderboard`**: the ranking for the month in cell G1 (it opens on a part month, November 2026).
- **`Account Summary`**: every firm. A `Yes` under **White space** means the firm spent before and has nothing won or open now.
- **`Account View`**: one firm in detail (it opens on the firm with the most won value).
- **`Hierarchy`**: parent firms with their subsidiaries.
- **`Weekly Comparison`**: what changed since last week.
- **`Lead Routing`**: where each test lead goes, and why.
- **`Checks`**: every report compared with the master list. All rows should say PASS.

## If you have your own copy and can edit

1. **Type a deal** on a region tab. Pick the owner, product, status and other choices from the drop-down lists. The deal value appears by itself.
2. **Change a close probability.** The region tab re-sorts, and `All Deals` follows a few seconds later. The top line of `All Deals` says when it was updated and how long it took.
3. **Add a note** in the `Note` column of `All Deals`. It is saved by deal ID, so it stays with the deal.
4. **Pick a month or a firm** in the drop-down on `Monthly Leaderboard`, `New Client Ranking` or `Account View`. No script runs: the formulas simply follow your choice.
5. **Save this week as last week.** Choose **Deal Board > Save this week as last week**. It asks first. Afterwards `Weekly Comparison` shows no changes until deals change again.
6. **Try a lead.** On `Lead Routing`, edit the JSON text in a lead. The market, owner and result update within seconds.

## What the colours mean

- **Won** is green, **Lost** is grey, **Open** is blue.
- A **red Deal ID** on a region tab means the deal is listed on `Issues`.
- A **purple New** tag marks a firm we had not sold to before.
- An **orange** cell needs a look, and a **red** one is a problem.

## The Deal Board menu

| Menu item | What it does |
|---|---|
| Refresh now | Rebuilds the master list, `Issues`, `Checks`, the report formulas and the lead results. Use it after changing `Config`, adding a salesperson, a product, a firm or a target month, or if something looks out of date |
| Save this week as last week | Replaces `Last Week` with a copy of the master list (asks first) |
| Apply colours and drop-downs | Applies the colours and drop-down lists again, for example after adding a region |
| Also update after rows are deleted | Switch on once, so deleting rows updates the board |
| Set up demo | Clears and rebuilds every tab from the made-up data. **Anything you typed on those tabs is lost** |

## If something looks wrong

- **`NOT UPDATED` in the top line of `All Deals`**: the message after it says what to fix, usually a setting on `Config`.
- **A report tab says "Settings changed: choose Deal Board > Refresh now"**: you edited `Config`. Choose **Refresh now**.
- **A check says FAIL**: a report no longer agrees with the master list. Choose **Refresh now**.
- **`#REF!` in a report**: something was typed in the cells a formula fills. Delete it, or choose **Refresh now**.
