const { test } = require('node:test');
const assert = require('node:assert/strict');
const { validateAttendedDescription: check } = require('../src/assistant/attendedDevicePolicy.cjs');
const video = 'v=0\r\nm=video 9 UDP/TLS/RTP/SAVPF 96\r\n';
const offer = {type:'OFFER',scope:'VIEW_ONLY',sdp:video};
const desktop = {capabilities:['FULL_DESKTOP_CAPTURE','ATTENDED_DESKTOP_CAPTURE'],foreground:true};
test('only supported foreground targets accept attended video offers', () => {
  assert.equal(check(offer,desktop),null);
  assert.equal(check(offer,{capabilities:['BROWSER_TAB']}),null);
  assert.match(check(offer,{capabilities:['FULL_DESKTOP_CAPTURE','UNATTENDED_DESKTOP']}),/attended/);
  assert.match(check(offer,{...desktop,foreground:false}),/attended/);
  assert.match(check(offer,{capabilities:['BROWSER_TAB','SCREEN_CAPTURE_UNAVAILABLE']}),/does not support/);
});
test('rejects input or audio media negotiation while retaining END cleanup', () => {
  assert.match(check({...offer,scope:undefined},desktop),/video-only/);
  assert.match(check({...offer,sdp:video+'m=application 9 UDP/DTLS/SCTP webrtc-datachannel'},desktop),/video-only/);
  assert.match(check({...offer,type:'ANSWER',sdp:video+'m=audio 9 UDP/TLS/RTP/SAVPF 111'},desktop),/video-only/);
  assert.equal(check({type:'END'},desktop),null);
});
