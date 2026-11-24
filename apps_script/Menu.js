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
    .addItem("Set up demo (one time)", "setupDemo")
    .addToUi();
}
