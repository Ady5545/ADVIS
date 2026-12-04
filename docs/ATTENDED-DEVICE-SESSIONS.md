# Devices and attended screen sharing

ADVIS Devices and the local owner workspace are separate. **Devices** lists browsers and companions enrolled in a trusted device network. It does not turn the browser name into a laptop enrollment. The one-time local owner link in the private launcher protects memory, history and the scheduler; it does not provision a trusted device-network invitation.

## Set up the roster

1. In Devices, decide whether you already have a trusted network. If so, open Devices on its owner device and generate a fresh invitation for the new controller or companion. Use a new network only for a first setup.
2. Enroll the browser or desktop companion into that network. On a fresh or unpaired browser, there is no trusted roster to display. Separate browser tabs on the same ADVIS address are a different feature and are not desktop devices.
3. Choose an enrolled device from the roster. Offline devices remain listed with their last-seen time. They cannot accept a session until they are online. Devices from a different trusted network do not appear. The network owner can also open **Previously revoked devices**: it shows up to 100 recent archived revocations from this version, not connectable devices or a reconstruction of past deletions.

## Session scope

- **Request screen view** starts a view-only request from the selected row. In the browser host, approve and choose a screen, window, or tab. In a ready desktop companion, choose a display in its own window and approve that request. Older companions that offer only unattended access are not eligible.
- **Attended screen sharing** means the person at the host chooses what to share and approves the current request. They can deny it or stop it at any time. ADVIS distinguishes viewing from input; sharing a screen does not grant keyboard or pointer control.
- **Full desktop input** is not available through the attended view-only path. It needs a separate, visible host grant, supported native input, and testing on a real host and controller. Do not enable an old unattended setting to make an attended connection work.
- The repository contains desktop companion development and packaging commands, not a verified signed download. Before relying on a release, verify the right build, operating-system screen permission, the complete accept/deny/stop flow, and a real two-device connection on the intended networks.

Previous connections are limited to this trusted network and the metadata it still retains. Deleted records from earlier versions cannot be recovered from a device name in the browser.
