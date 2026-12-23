// Test harness only: hosted Linux runner forbids Unix-domain singleton sockets.
// The production entry point retains Electron's single-instance lock.
const { app } = require('electron');
app.requestSingleInstanceLock = () => true;
require('../dist-electron/main.cjs');
