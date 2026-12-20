# Stock miniapp device tools (Node only)

`dictpen-lib/miniapp-device` is a host-side diagnostic API. Do not import it into Falcon/QuickJS application bundles or select it as a device runtime dependency. It uses the local ADB executable (`adbPath`, then `ADB_PATH`, then PATH), with a bounded process runner, never a host shell. It does not install software, change a runtime, select the first connected pen, or use OpenFalcon agent paths.

```js
import { createMiniappDeviceTools } from 'dictpen-lib/miniapp-device';
const tools = createMiniappDeviceTools({ timeoutMs: 10000, maxBytes: 8 * 1024 * 1024 });
const inventory = tools.listDevices();
const selected = process.env.PEN_SERIAL; // select explicitly from inventory
if (!selected) throw new Error('Set PEN_SERIAL to the selected device');
const device = tools.device(selected);
const profile = device.profile();
const evidence = device.help();
```

Inventory failures are structured errors, not empty successful inventories. Every subsequent operation rechecks the explicitly selected serial and ready state. `EAUTH` requires interactive device authentication; the SDK does not run authentication or switch targets. Errors contain no process stdout/stderr. `MiniappDeviceError.code` distinguishes invalid input, missing tools/devices, authentication, timeouts, output limits, malformed replies, unsupported interfaces and command failures.

`profile()` reads `uname` system/architecture/kernel. Firmware version and display stay `null` until a specific source is verified. `help()` locates `miniapp_cli` on that device's PATH and retrieves help; its receipt records text, SHA-256 and the observed executable. No firmware metadata, screen layout, application directory or command syntax is inferred from a marketing model.

`logHelp()` requires an available `logread` whose actual help identifies a syslog circular-buffer dump. `snapshotLogs()` invokes that tool without follow/clear options, returns bytes only after the bounded process completes, and attaches source/help digest/content digest/consistency metadata. This is a stable PC copy of **completed command output**, not an atomic application-data backup or proof of app-specific logs. Without this evidence the method returns `ENOTSUP`, rather than guessing log file locations or using OpenFalcon `logs`. Output can contain private information; the receipt marks `containsPrivateData: true`. Keep bytes in local ignored evidence, not console output or public commits.

`capture({diagnosticScratch:true})` requires actual CLI help containing `miniapp_cli capture {path}` (or `capture PATH`). It verifies `/tmp` exists, creates a new SDK-owned UUID directory, requests `frame.png`, pulls the unique output into two SDK-owned private PC temporary files, checks file size before reading, compares bytes and checks bounded PNG header/end markers. It does not require `exec-out` support or pass binary image bytes through a PTY. It removes only its own temporary file and directory before returning. The explicit flag acknowledges these diagnostic temporary writes; it never modifies application storage, state, debug target, or installation. Loss of authentication stops subsequent commands including cleanup, so temporary output can remain until an operator restores authentication. A matching double read and PNG boundary check do not prove visible content or fully decode/CRC-validate the image; decode and inspect the private PC image separately.

```js
const snapshot = device.capture({ diagnosticScratch: true });
// Save snapshot.bytes to a private ignored PC path, then decode/inspect separately.
```

All processes use explicit argv, `shell:false`, bounded timeout/output, and SIGKILL on timeout. Remote words are POSIX quoted; serials and configuration have strict limits. `runner` injection is for deterministic offline fixtures or controlled transport instrumentation and must preserve the process limits. There is no public arbitrary remote-shell method.

Backup, restore, installation, application stop/start, log configuration/clear, touch/key injection and firmware-specific directory discovery are deliberately absent from this API. A future data-preserving deployment adapter needs separate evidence for consistency, latest-data PC backup, hash verification and recovery receipts. Diagnostic screenshots/syslog snapshots do not satisfy that contract.
