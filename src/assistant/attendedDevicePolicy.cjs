function validateAttendedDescription(payload, target) {
  if (payload.type !== 'OFFER' && payload.type !== 'ANSWER') return null;
  if (payload.scope !== 'VIEW_ONLY' || typeof payload.sdp !== 'string' ||
      !/^m=video\s/im.test(payload.sdp) || /^m=(?:audio|application)\s/im.test(payload.sdp)) {
    return 'Only attended, video-only screen sessions are supported.';
  }
  if (payload.type === 'ANSWER') return null;
  const caps = Array.isArray(target.capabilities) ? target.capabilities : [];
  if (caps.includes('UNATTENDED_DESKTOP') || target.unattendedReady === true || target.foreground === false) {
    return 'The target does not advertise an available attended screen session.';
  }
  if (!(caps.includes('FULL_DESKTOP_CAPTURE') && caps.includes('ATTENDED_DESKTOP_CAPTURE')) &&
      !(caps.includes('BROWSER_TAB') && !caps.includes('SCREEN_CAPTURE_UNAVAILABLE'))) {
    return 'The target browser or Desktop Agent does not support attended screen sharing.';
  }
  return null;
}
module.exports = { validateAttendedDescription };
