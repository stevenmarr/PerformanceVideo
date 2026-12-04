# Control Center read API

Control Center can read a show: the gear, the cables, and the router or switcher crosspoints. It cannot change a drawing.

The drawing you already save is the data. This API only reads it.

## Create a key

1. Sign in.
2. Open **Account** (top right) or **Admin → API keys**.
3. Name the key, for example `Control Center`, and choose **Create key**.
4. Copy the key. The page shows it once. It starts with `pv_`.
5. Paste it into Control Center. To stop that computer, choose **Revoke** on the same page. A revoked key gets `401`.

Send the key on every request:

```bash
curl -s \
  -H "Authorization: Bearer pv_your_key_here" \
  https://performance-video.com/diagram/api/v1/designs
```

`X-Api-Key: pv_your_key_here` works the same way. A missing or revoked key gets:

```json
{ "error": "unauthorized", "message": "Send a valid API key in the Authorization header." }
```

The site serves the app under `/diagram`, so the public path is `/diagram/api/v1/...`. The same routes answer at `/api/v1/...` when the app is mounted at the root. Only `GET` is allowed.

## Endpoints

| Method | Path | What you get |
| --- | --- | --- |
| GET | `/api/v1/designs` | Your shows: id, name, event, and how many devices and cables |
| GET | `/api/v1/designs/{id}` | One show, plus links to the other calls |
| GET | `/api/v1/designs/{id}/devices` | Every box: manufacturer, model, label, type, ports, IP, VLAN, control protocol and port |
| GET | `/api/v1/designs/{id}/connections` | Every cable: source device and port, destination device and port, each signal |
| GET | `/api/v1/designs/{id}/crosspoints` | Each router or switcher: every input, what is patched into it, every output, what it feeds |
| GET | `/api/v1/designs/{id}/summary` | All of the above in one JSON document |
| GET | `/api/v1/designs/{id}/patch-lines` | The same cables as plain text lines |

A show that is not yours looks the same as a missing show: `404`.

## Device name

`label` is the Unit ID stored on the box, including the automatic `CAM-1` stamp. `name` is what the patch line uses: a Unit ID you typed (`Camera 2`), or manufacturer plus model when the stamp is still the automatic one.

## Example

List shows:

```bash
curl -s -H "Authorization: Bearer pv_your_key_here" \
  https://performance-video.com/diagram/api/v1/designs
```

```json
{
  "designs": [
    {
      "id": 12,
      "name": "JPM",
      "updatedAt": "2026-04-12T15:00:00.000Z",
      "event": "JPM",
      "location": "Ballroom",
      "date": "2026-04-12",
      "deviceCount": 4,
      "connectionCount": 2
    }
  ]
}
```

One show, for the model:

```bash
curl -s -H "Authorization: Bearer pv_your_key_here" \
  https://performance-video.com/diagram/api/v1/designs/12/summary
```

```json
{
  "schema": "pvllc.show/1.0.0",
  "design": {
    "id": 12,
    "name": "JPM",
    "updatedAt": "2026-04-12T15:00:00.000Z",
    "event": "JPM",
    "location": "Ballroom",
    "date": "2026-04-12",
    "drawnBy": "",
    "version": ""
  },
  "devices": [
    {
      "id": "box-cam",
      "equipmentId": 1,
      "label": "Camera 2",
      "name": "Camera 2",
      "manufacturer": "Panasonic",
      "model": "AW-HE130",
      "type": "Camera",
      "ip": "10.10.10.21",
      "ports": [
        { "id": "sdi-out", "name": "SDI Out", "number": 1, "direction": "output", "signal": "3G-SDI" }
      ],
      "control": [
        { "name": "LAN", "ip": "10.10.10.21", "vlan": 10, "protocol": "Panasonic AW", "port": 80 }
      ]
    }
  ],
  "connections": [
    {
      "id": "cable-cam",
      "line": "Panasonic AW-HE130 Output 1 (3G-SDI) -> Blackmagic Design ATEM 2 M/E Constellation 4K Input 4 (12G-SDI)",
      "source": {
        "deviceId": "box-cam",
        "device": "Camera 2",
        "portId": "sdi-out",
        "port": "SDI Out",
        "portNumber": 1,
        "signal": "3G-SDI"
      },
      "destination": {
        "deviceId": "box-con",
        "device": "Blackmagic Design ATEM 2 M/E Constellation 4K",
        "portId": "in-4",
        "port": "SDI In 4",
        "portNumber": 4,
        "signal": "12G-SDI"
      }
    }
  ],
  "crosspoints": [
    {
      "deviceId": "box-con",
      "name": "Blackmagic Design ATEM 2 M/E Constellation 4K",
      "type": "Switcher",
      "inputs": [
        {
          "name": "SDI In 4",
          "number": 4,
          "signal": "12G-SDI",
          "patchedFrom": { "deviceId": "box-cam", "device": "Camera 2", "port": "SDI Out", "signal": "3G-SDI" }
        }
      ],
      "outputs": [
        {
          "name": "SDI Out 3",
          "number": 3,
          "signal": "12G-SDI",
          "feeds": { "deviceId": "box-mon", "device": "Sony PVM", "port": "HDMI In", "signal": "HDMI" }
        }
      ]
    }
  ]
}
```

The live document includes every port, not only the patched ones. An open input has `"patchedFrom": null`. An open output has `"feeds": null`. A converter keeps a different signal on each end.

The `line` on each connection, and the plain-text patch, use the patch-line template from Account, or the show's own template when it has one. See `docs/patch-line.md`.

A request can try a different sentence without saving it. Put the whole line in `template`, and mark each end with `Src` or `Dst`:

```bash
curl -s -G -H "Authorization: Bearer pv_your_key_here" \
  --data-urlencode "template=<Src Unit ID> <Src Signal> => <Dst Model>" \
  https://performance-video.com/diagram/api/v1/designs/12/patch-lines
```

Plain text, one cable per line, ready to paste into a prompt:

```bash
curl -s -H "Authorization: Bearer pv_your_key_here" \
  https://performance-video.com/diagram/api/v1/designs/12/patch-lines
```

```text
Panasonic AW-HE130 Output 1 (3G-SDI) -> Blackmagic Design ATEM 2 M/E Constellation 4K Input 4 (12G-SDI)
Blackmagic Design ATEM 2 M/E Constellation 4K SDI Out 3 (12G-SDI) -> Sony PVM HDMI In (HDMI)
```

A machine-readable description of the same routes is in `docs/control-center-api.openapi.yaml`.
