// Keep background guest tabs submitting frames while rendering is suspended.
setInterval(() => postMessage(0), 25);
