/** The program openBrowser() in browser.mjs starts for the checks in the browser of a Hub. The windows come from there. */
const { app } = require('electron');

app.setPath('userData', process.env.CHECK_PROFILE);
app.on('window-all-closed', () => undefined);
