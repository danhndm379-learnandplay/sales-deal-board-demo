/**
 * MENU
 *
 * What this file does: adds a "Deal Board" menu to the Sheet when it opens.
 * Why: so the demo can be driven from the Sheet, with no need to open the script editor.
 * onOpen is a "simple trigger": Google runs it by itself whenever the Sheet is opened,
 * with no set-up needed.
 */
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu("Deal Board")
    .addItem("Refresh now", "refreshBoard")
    .addItem("Save this week as last week (asks first)", "saveWeekAsLastWeek")
    .addItem("Apply colours and drop-downs", "applyLook")
    .addItem("Also update after rows are deleted (switch on once)", "turnOnRowUpdates")
    .addItem("Switch that off", "turnOffRowUpdates")
    .addSeparator()
    .addItem("Set up demo (clears and rebuilds the tabs)", "setupDemo")
    .addToUi();
}
