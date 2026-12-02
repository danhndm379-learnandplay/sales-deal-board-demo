# Add a region (no code change)

Illustrative data. Every name and number is made up.

The engine reads its regions from the `Config` tab, so a new region is settings and a tab, not code. These steps use a made-up region called `Gullhaven`.

1. **Copy a region tab.** Right-click any region tab, choose **Duplicate**, and rename the copy `Gullhaven`. Delete the deals on it, but keep the headings in row 2.
2. **Add the region on `Config`.** In the `[Regions]` section, add a row under the last one: a new region ID (for example `R07`), the tab name `Gullhaven`, and `Yes`.
3. **Add what the region needs.** Add its salespeople on `Salespeople` (with the new region ID) and their monthly targets on `Targets`. Add any new firms on `Accounts` and any new calling codes on `Calling Codes`.
4. **Choose Deal Board > Apply colours and drop-downs.** The new tab gets the same drop-down lists and colours as the others.
5. **Choose Deal Board > Refresh now.**

## What follows by itself

- the region's deals join `All Deals`, with their source links;
- `Pipeline Summary` gets a row for the region, and `Weekly Comparison` gets a row in its region table;
- the bars on `Start Here` include the region;
- the new salespeople appear on `Monthly Results`, both rankings and `Sales by Product`.

## How this was checked

The offline test `a new region is added with settings only, no code change` does exactly these steps on a pretend Sheet, with a deal typed on a new region tab, and checks every one of the points above that the offline tests can see. The test also checks that no region name appears anywhere in the code.

To prove it in a real Sheet, make a copy of the demo, follow these steps, and compare the script files before and after: they will be identical.
