// Only the app's own main frame, on its own console page, may call privileged IPC.
function trustedSender(event, win, origin) {
  if (!win || win.isDestroyed() || !event.senderFrame || event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame) return false;
  try {
    const url = new URL(event.senderFrame.url);
    return url.origin === origin && ["/", "/index.html"].includes(url.pathname);
  } catch { return false; }
}

module.exports = { trustedSender };
