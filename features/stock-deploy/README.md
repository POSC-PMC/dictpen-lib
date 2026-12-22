# Stock fresh deployment (Node only)

Both registry backups (`packages.json.bak` and `packages.json.pstore-bak`) must be present and nonempty. Authentication loss stops all commands, including cleanup. A staged file may remain in `/tmp`; authenticate manually and create a new helper before checking the device.

This opt-in host helper targets the stock X7 Pro layout with a secondary package root, a userdata registry, recovery and preset indexes. It requires `adb` on PATH and an explicit, already authenticated serial. Do not bundle it into a pen application.

```js
import { createStockDeploy } from 'dictpen-lib/stock-deploy';

const device = createStockDeploy({ serial: process.env.PEN_SERIAL, appId: process.env.APP_ID });
if (!device.check().available) throw Error('ID reserved');
const installed = await device.install('app.amr');
console.log(installed.version, installed.sha256);
device.start('index'); // separate request, not proof of a visible page
```

Use a trusted, independently audited AMR. The helper checks root manifest identity, not publisher authenticity. Limits: 128 MiB archive and expanded content, 4 MiB manifest, 8192 entries. Each process has a 30 s timeout and 4 MiB output limit. Device calls block the host event loop.

Use one writer per device. The helper checks for an existing registration, reserved indexes and orphan paths before transfer and after verifying the staged SHA-256. This reduces races but the stock installer has no atomic create-only primitive. No upgrade, uninstall or key injection is exposed. Staging requires exclusive creation of a private `/tmp/fresh-<uuid>` directory. Cleanup targets only its `app.amr` and uses nonrecursive `rmdir` for the empty directory. A failed reservation never triggers cleanup.

Duplicate root JSON keys (including case and escape variants) are rejected. If a receipt includes `appid`, it must agree with the requested ID.

Installation requires a numeric zero `ret` and agreement between the registry, active slot manifest and requested version. Bare JSON and an exact action label followed by a newline and JSON are accepted. After a timeout, malformed receipt or cleanup error the install may already have taken effect: call `device.installed()` and inspect state before any further action. No automatic retries. Exit through the application UI.
