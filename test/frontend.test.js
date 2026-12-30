const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { readAppSource } = require("./helpers/app-source");

const read = (relative) => fs.readFileSync(path.join(__dirname, "..", relative), "utf8");

test("uses the native mobile layout for Android and iOS only", () => {
  const bootstrap = readAppSource().split('const output =')[0];
  for (const platform of ["android", "ios", "unknown", ""]) {
    const classes = [];
    vm.runInNewContext(bootstrap, {
      URLSearchParams,
      location: { search: "?native=" + platform },
      document: { documentElement: { classList: { add: (...values) => classes.push(...values) } } },
    });
    assert.deepEqual(classes, ["android", "ios"].includes(platform)
      ? ["native-companion", "native-" + platform] : []);
  }
  assert.match(read("web/public/styles.css"), /html\.native-companion \.topbar/);
});

test("keeps iOS connection help off the main pairing surface", () => {
  const source = read("ios/DJI4GAssistant/Views/PairingView.swift");
  assert.match(source, /sheet\(isPresented: \$showingHelp\)/);
  assert.doesNotMatch(source, /discoverySection\s+stepsSection\s+manualSection/);
  assert.match(source, /if discovery.state == \.failed/);
  for (const language of ["en", "zh-Hans"]) {
    assert.match(read("ios/DJI4GAssistant/Resources/" + language + ".lproj/Localizable.strings"), /"pairing.help" =/);
  }
});

test("keeps mobile pairing compact and buttons free of legacy shadows", () => {
  const android = read("android/app/src/main/java/com/northfish0311/dji4gremote/MainActivity.java");
  const ios = read("ios/DJI4GAssistant/Views/PairingView.swift");
  assert.match(android, /setStateListAnimator\(null\)/);
  assert.match(android, /setElevation\(0\)/);
  assert.match(android, /RippleDrawable/);
  assert.doesNotMatch(android, /ic_menu_edit/);
  const header = ios.split("private var brandHeader:")[1].split("private var primaryPairingSection:")[0];
  assert.doesNotMatch(header, /Text\("app.title"\)/);
  assert.match(header, /Text\("pairing.ready_title"\)/);
  assert.match(ios, /ViewThatFits\(in: \.horizontal\)/);
  assert.doesNotMatch(ios, /\.frame\(height: (44|50)\)/);
});

test("desktop smoke test waits for a fully usable pairing code", () => {
  const source = read("desktop/main.js");
  assert.match(source, /if \(smokeTest\) app\.disableHardwareAcceleration\(\)/);
  assert.match(source, /Pairing dialog did not become ready within 15 seconds/);
  assert.match(source, /qr\.src\.startsWith\("data:image\/"\)/);
  assert.match(source, /host !== "--"/);
  assert.match(source, /!copy\.disabled/);
  assert.match(source, /await qr\.decode\(\)\.catch/);
  assert.match(source, /requestAnimationFrame\(\(\) => requestAnimationFrame/);
  assert.match(source, /pairingReady:/);
});

test("network polling never stacks slow Windows adapter reads", () => {
  const source = readAppSource();
  const refresh = source.split("async function refreshTrafficQuietly()")[1].split("async function refreshModuleStatusQuietly")[0];
  assert.match(refresh, /state\.trafficRefreshInFlight/);
  assert.match(refresh, /state\.trafficRefreshInFlight = true/);
  assert.match(refresh, /finally \{ state\.trafficRefreshInFlight = false; \}/);
  const server = read("web/server.js");
  assert.match(server, /let networkSampler = null/);
  assert.match(server, /if \(!networkSampler\) networkSampler = createNetworkSampler/);
  assert.match(server, /await networkSampler\.sample\(/);
  assert.match(server, /script\("network-counters\.ps1"\)/);
  const counters = read("scripts/windows/network-counters.ps1");
  for (const source of [server, counters]) {
    assert.match(source, /\$performanceFilter = "Name LIKE '%Quectel%'/);
    assert.match(source, /Win32_PerfRawData_Tcpip_NetworkInterface -Filter \$performanceFilter -Property Name,BytesReceivedPersec,BytesSentPersec/);
    assert.match(source, /-notmatch 'WFP Native MAC Layer'/);
    assert.match(source, /if \(\$adapters\.Count -gt 0\) \{/);
  }
  assert.match(counters, /OperationalStatus\]::NotPresent/);
  assert.match(server, /-notmatch '\^Not \?Present\$'/);
  // Presence must come from .NET: pnputil costs ~11 s and Win32_PnPSignedDriver ~2.4 s per
  // read, which is what made this page wait. Neither may creep back in.
  assert.match(server, /\[System\.Net\.NetworkInformation\.NetworkInterface\]::GetAllNetworkInterfaces\(\)/);
  assert.doesNotMatch(server, /pnputil \/enum-devices/);
  assert.doesNotMatch(server, /\$targetDevice = Get-PnpDevice/);
  // The driver lookup may stay, but only behind a presence check.
  assert.match(server, /if \(\$targetPresent\) \{\s*\$driver = Get-CimInstance Win32_PnPSignedDriver/);
  assert.match(server, /Get-NetIPAddress -InterfaceIndex \$adapter\.ifIndex/);
  assert.match(server, /Get-NetRoute -InterfaceIndex \$adapter\.ifIndex/);
});

test("the Windows network action sends text, not PowerShell format objects", () => {
  const server = read("web/server.js");
  const block = server.split("async function apiRouteWindowsNetwork")[1].split("async function apiRouteNetworkTraffic")[0];
  // The resident host stringifies its pipeline output, so Format-Table/Format-List must be
  // turned into text here or the page shows Microsoft.PowerShell.Commands.* type names.
  assert.match(block, /Format-Table -AutoSize \| Out-String/);
  assert.match(block, /Format-List \| Out-String/);
});

test("system guidance is fully translated instead of mixing English into Chinese", () => {
  const html = read("web/public/index.html");
  const app = read("web/public/i18n.js");
  for (const key of ["githubPageDetail", "localConsoleDetail", "hardwareScopeDetail"]) {
    assert.match(html, new RegExp(`data-i18n="${key}"`));
    assert.ok(app.split(`${key}:`).length >= 3, `${key} must exist in English and Chinese`);
  }
});

test("Android recovery keeps controls synchronized and detaches the console before disposal", () => {
  const source = read("android/app/src/main/java/com/northfish0311/dji4gremote/MainActivity.java");
  const vault = read("android/app/src/main/java/com/northfish0311/dji4gremote/PairingVault.java");
  const manifest = read("android/app/src/main/AndroidManifest.xml");
  const uiCheck = read("android/scripts/check_pairing_ui.py");
  const workflow = read(".github/workflows/android.yml");
  assert.match(source, /if \(message != null\).*setManualExpanded\(true\)/);
  assert.match(source, /new View\[\]\{connect, scan, paste, address, password\}/);
  assert.match(source, /setConnecting\(false\)/);
  const expansion = source.split("private void setManualExpanded(boolean open)")[1].split("private void setConnecting")[0];
  assert.match(expansion, /manual\.setVisibility/);
  assert.match(expansion, /manualToggle\.setText/);
  assert.match(expansion, /setStateDescription/);
  const disposal = source.split("private void destroyConsole()")[1];
  assert.ok(disposal.indexOf("removeView(web)") < disposal.indexOf("web.destroy()"));
  assert.doesNotMatch(source, /密码失效时请断开/);
  assert.match(source, /registerDefaultNetworkCallback/);
  assert.match(source, /网络已恢复，正在重新连接/);
  assert.match(source, /payload\.optString\("name"/);
  assert.match(vault, /PairingHistory\.prepend\(list\(\), host, token, name\)/);
  assert.match(read("android/app/src/main/java/com/northfish0311/dji4gremote/PairingHistory.java"), /put\("name", name\)/);
  assert.match(manifest, /android\.permission\.ACCESS_NETWORK_STATE/);
  assert.match(uiCheck, /\/data\/local\/tmp\/dji4g-pairing-ui\.xml/);
  assert.doesNotMatch(uiCheck, /\/sdcard\/pairing-ui\.xml/);
  assert.match(uiCheck, /find\("扫描配对码", attempts=15\)/);
  assert.doesNotMatch(uiCheck, /"start", "-W"/);
  assert.match(workflow, /api-level: 34/);
  assert.ok(workflow.indexOf("hide_error_dialogs 1") < workflow.indexOf("adb install"));
});

test("native clients remove stale browser tokens without persisting fresh credentials", () => {
  const source = readAppSource();
  const bootstrap = source.split("const output =")[0];
  const start = source.indexOf('const launchToken =');
  const end = source.indexOf('languageBtn.addEventListener', start);
  assert.ok(start > 0 && end > start);
  for (const platform of ["android", "ios", ""]) {
    for (const supplied of ["", "fixture-pairing-token"]) {
      const values = new Map([["consoleToken", "old-browser-token"], ["uiLanguage", "zh"]]);
      const handlers = {};
      const input = { value: "", addEventListener: (event, fn) => { handlers[event] = fn; } };
      vm.runInNewContext(bootstrap + source.slice(start, end), {
        URLSearchParams,
        location: { search: "?" + new URLSearchParams({ native: platform, token: supplied }) },
        document: { documentElement: { classList: { add() {} } } },
        tokenInput: input,
        localStorage: {
          getItem: key => values.get(key) ?? null,
          setItem: (key, value) => values.set(key, value),
          removeItem: key => values.delete(key),
        },
      });
      assert.equal(input.value, supplied || (platform ? "" : "old-browser-token"));
      if (platform) assert.equal(values.has("consoleToken"), false);
      input.value = " replacement-token ";
      handlers.change();
      assert.equal(values.get("consoleToken"), platform ? undefined : "replacement-token");
      assert.equal(values.get("uiLanguage"), "zh");
    }
  }
});

test("loads the eSIM inventory using the actual navigation target", () => {
  const html = read("web/public/index.html");
  const app = readAppSource();
  assert.ok(html.includes('data-target="euicc"'));
  assert.ok(html.includes('id="euicc"'));
  assert.ok(app.includes('if (target === "euicc") callApi("euicc-inventory")'));
  assert.ok(html.includes('id="euiccReadStatus"'));
});

test("allows Start Audio to auto-prepare a downloaded runtime", () => {
  const source = readAppSource();
  assert.match(source, /standardUsbAudio \|\| !state\.voiceRuntimeStatus\?\.runtime\?\.local\?\.downloaded/);
  assert.match(source, /state\.voiceRuntimeStatus\?\.runtime\?\.local\?\.downloaded === true/);
  assert.doesNotMatch(source, /standardUsbAudio \|\| !state\.voiceRuntimeStatus\?\.runtime\?\.prepared/);
});

test("keeps the SMS workspace single-column below 1000px after desktop refinements", () => {
  const css = read("web/public/styles.css");
  const desktopRule = css.lastIndexOf("grid-template-columns: minmax(0, 1.55fr) minmax(320px, 0.72fr)");
  const responsiveGuard = css.lastIndexOf("/* Final responsive guard:");
  assert.ok(desktopRule >= 0);
  assert.ok(responsiveGuard > desktopRule);
  assert.match(css.slice(responsiveGuard), /@media \(max-width: 1000px\)[\s\S]*\.sms-workspace\s*\{[\s\S]*grid-template-columns: minmax\(0, 1fr\)/);
});

test("keeps mobile eSIM profiles readable after desktop refinements", () => {
  const css = read("web/public/desktop-refresh.css");
  const desktopRule = css.lastIndexOf("grid-template-columns:minmax(0,1fr) 270px");
  const responsiveGuard = css.lastIndexOf("/* Final mobile guard.");
  assert.ok(desktopRule >= 0);
  assert.ok(responsiveGuard > desktopRule);
  const mobile = css.slice(responsiveGuard);
  assert.match(mobile, /@media \(max-width:879px\)[\s\S]*\.esim-workspace,[\s\S]*grid-template-columns:minmax\(0,1fr\)/);
  assert.match(mobile, /\.profile-panel \.profile-list \{grid-template-columns:minmax\(0,1fr\)/);
  assert.match(mobile, /\.profile-card \{width:100%/);
  assert.match(mobile, /\.rail \{[\s\S]*overflow-x:auto/);
});

test("stacks the Calls audio bridge status and device pickers when the sidebar is narrow", () => {
  const css = read("web/public/styles.css");
  assert.match(css, /\.call-side \.audio-status\s*\{[^}]*grid-template-columns: minmax\(0, 1fr\)/);
  assert.match(css, /@media \(min-width: 880px\) and \(max-width: 1040px\)\s*\{[^}]*\.audio-device-grid\s*\{[^}]*grid-template-columns: minmax\(0, 1fr\)/);
});

test("aligns unframed System headings, fields and tools on the same edge", () => {
  const css = read("web/public/desktop-refresh.css");
  const rule = selector => {
    const start = css.lastIndexOf(selector + " {");
    assert.ok(start >= 0, "Missing System layout rule: " + selector);
    return css.slice(start, css.indexOf("}", start) + 1);
  };
  const scope = "html:not(.native-companion) .system-grid";
  assert.match(rule(scope + " > .panel"), /background: transparent; border: 0/);
  assert.match(rule(scope + " > .panel > .panel-head"), /padding: 0 0 16px/);
  assert.match(rule(scope + " .info-list"), /padding: 4px 0 0/);
  assert.match(rule(scope + " .field-row"), /padding: 16px 0 0/);
  assert.match(rule(scope + " .action-grid"), /padding: 20px 0 0/);
});

test("keeps network metrics and the AT tool clear of their edges", () => {
  const css = read("web/public/desktop-refresh.css");
  const metrics = [...css.matchAll(/html:not\(\.native-companion\) \.network-metric \{([^}]+)\}/g)];
  assert.ok(metrics.length > 0);
  for (const [, declarations] of metrics) assert.match(declarations, /padding: (?:18px 22px|16px);/);
  assert.match(css, /@media \(max-width: 879px\) \{[^}]*\}[\s\S]*html:not\(\.native-companion\) \.network-metric \{ padding: 16px;/);
  assert.match(css, /html:not\(\.native-companion\) \.network-metric-grid \{[^}]*background: #fff/);
  assert.match(css, /#atlab > \.panel > \.panel-head \{ padding: 18px 22px/);
  assert.match(css, /#atlab > \.panel > \.at-row \{ padding: 16px 22px 12px/);
  assert.match(css, /#atlab > \.panel > \.preset-row \{ padding: 0 22px 12px/);
});

test("ships one source launcher with the complete guarded console", () => {
  const cmd = read("Start-Web-Console.cmd");
  const ps = read("scripts/windows/start-console.ps1");
  for (const flag of [
    "EnableProfileDelete",
    "EnableSmsDelete",
    "EnableVoiceRuntime",
    "EnableUssd",
    "EnableUsbMode",
    "EnableDriverInstall",
  ]) assert.ok(cmd.includes("-" + flag), flag + " missing from launcher");
  for (const variable of [
    "ALLOW_PROFILE_DELETE",
    "ALLOW_SMS_DELETE",
    "ALLOW_VOICE_RUNTIME",
    "ALLOW_USSD",
    "ALLOW_USB_MODE",
    "ALLOW_DRIVER_INSTALL",
  ]) assert.ok(ps.includes("$env:" + variable + ' = "1"'), variable + " is not enabled");
});

test("never falls back from the standard ADB class descriptor to an interface number", () => {
  const source = read("web/adb-usb.js");
  assert.match(source, /const iface = interfaces\.find\(isAdbInterface\);/);
  assert.doesNotMatch(source, /interfaces\.find\(\(item\) => interfaceNumber\(item\) === 6\)/);
});

test("contains the SMS capacity and three-step voice setup surfaces", () => {
  const html = read("web/public/index.html");
  assert.match(html, /id="smsStorageWarning"/);
  assert.match(html, /id="voiceRuntimeStep"/);
  assert.match(html, /id="voiceUsbStep"/);
  assert.match(html, /id="voicePrepareStep"/);
});

test("shows module temperature without polling during calls or write operations", () => {
  const html = read("web/public/index.html");
  const app = readAppSource();
  const server = read("web/server.js");
  assert.match(html, /id="temperatureValue"/);
  assert.match(server, /AT\+QTEMP/);
  assert.match(server, /\/api\/module-temperature/);
  assert.match(app, /refreshModuleStatusQuietly/);
  assert.match(app, /state\.callActionInFlight/);
  assert.match(app, /state\.callStatusData\?\.voiceCalls\?\.length/);
});

test("verifies a live ICCID and IMSI after enabling an eSIM profile", () => {
  const app = readAppSource();
  const server = read("web/server.js");
  assert.match(server, /verifyProfileActivation/);
  assert.match(server, /\["AT\+QCCID", "AT\+CIMI"\]/);
  assert.doesNotMatch(server.split("async function verifyProfileActivation")[1].split("function profileNickname")[0], /AT\+CFUN/);
  assert.match(app, /profileSwitchVerified/);
  assert.match(app, /profileSwitchNetworkPending/);
  assert.match(app, /profileSwitchPending/);
});

test("sends post-dial extension keys only after an outgoing call connects", () => {
  const app = readAppSource();
  assert.match(app, /function parseDialInput/);
  assert.match(app, /call\?\.direction !== "outgoing"/);
  assert.match(app, /!\["active", "held"\]\.includes\(call\.state\)/);
  assert.match(app, /token === ","[\s\S]*setTimeout\(resolve, 2000\)/);
  assert.match(app, /postDialFailed/);
  assert.match(app, /state\.postDialAbortController\?\.abort\(\)/);
});

test("lets Windows users choose call microphone and speaker independently", () => {
  const html = read("web/public/index.html");
  const app = readAppSource();
  assert.match(html, /id="callMicrophoneSelect"/);
  assert.match(html, /id="callSpeakerSelect"/);
  assert.match(html, /id="refreshAudioDevicesBtn"/);
  assert.match(app, /localStorage\.setItem\("callMicrophoneId"/);
  assert.match(app, /localStorage\.setItem\("callSpeakerId"/);
  assert.match(app, /downlinkAudio\.setSinkId\(systemOutput\.deviceId\)/);
  assert.match(app, /uplinkAudio\.setSinkId\(moduleOutput\.deviceId\)/);
  const bridge = app.split("async function startAudioBridge()")[1].split("function syncCallButtons")[0];
  assert.ok(bridge.indexOf("getUserMedia({ audio: true })") < bridge.indexOf("/api/voice-route-start"));
});

test("ignores Bluetooth COM ports during modem discovery", () => {
  const finder = read("scripts/windows/find-at-port.ps1");
  const diagnostics = read("scripts/windows/read-only-device-check.ps1");
  for (const source of [finder, diagnostics]) {
    assert.match(source, /BTHENUM\|Bluetooth/);
    assert.match(source, /Win32_SerialPort/);
  }
  assert.match(finder, /Skipping Bluetooth serial port/);
  assert.match(finder, /Quectel\|QDC507\|Baiwang/);
  assert.match(finder, /for \(\$pass = 1; \$pass -le 2/);
  assert.match(finder, /foreach \(\$command in @\("AT", "ATI"\)\)/);
  assert.match(finder, /Waiting briefly for newly attached USB serial interfaces/);
  const inventory = finder.split("function Get-SerialInventory")[1].split("function Test-AtPort")[0];
  assert.ok(inventory.indexOf("[System.IO.Ports.SerialPort]::GetPortNames()") < inventory.indexOf("Get-CimInstance Win32_SerialPort"));
  assert.match(inventory, /if \(\$portNames\.Count -eq 0\)\s*\{\s*return @\(\)/);
  assert.match(inventory, /\$PreviousInventory = @\(\)/);
  assert.match(inventory, /\$previousInventoryComplete = \$PreviousInventory\.Count -eq \$portNames\.Count/);
  assert.match(inventory, /\[string\]::Join\("\|", \$previousNames\).*\[string\]::Join\("\|", \$portNames\)/s);
  assert.match(finder, /Get-SerialInventory -PreviousInventory \$previousInventory/);
  assert.doesNotMatch(finder, /Get-PnpDevice -PresentOnly/);
  assert.match(finder, /Win32_PnPEntity -Filter \$filter/);
  assert.match(diagnostics, /none are USB modem interfaces/);
});


test("includes a bilingual responsive mobile pairing surface", () => {
  const html = read("web/public/index.html");
  const app = readAppSource();
  const css = read("web/public/styles.css");
  assert.match(html, /id="pairIosBtn"/);
  assert.match(html, /id="pairingDialog"/);
  assert.match(html, /id="pairingQr"/);
  assert.match(app, /fetch\("\/api\/pairing"/);
  assert.match(read("web/public/i18n.js"), /连接手机 \/ 平板/);
  assert.doesNotMatch(read("web/public/i18n.js"), /连接 iPhone \/ iPad/);
  assert.match(app, /launchToken && !nativeCompanion/);
  assert.match(app, /nativePlatform === "ios" \|\| nativePlatform === "android"/);
  assert.match(app, /if \(nativeCompanion\) localStorage.removeItem\("consoleToken"\)/);
  assert.match(css, /\.pairing-content[\s\S]*grid-template-columns/);
  assert.match(css, /@media \(max-width: 720px\)[\s\S]*\.pairing-content[\s\S]*grid-template-columns: 1fr/);
});


test("ships the native iPhone and iPad companion project", () => {
  const project = read("ios/project.yml");
  const pairing = read("ios/DJI4GAssistant/Models/PairingStore.swift");
  const discovery = read("ios/DJI4GAssistant/Services/BonjourDiscovery.swift");
  const scanner = read("ios/DJI4GAssistant/Views/QRScannerView.swift");
  const consoleView = read("ios/DJI4GAssistant/Views/ConsoleView.swift");
  assert.match(project, /NSBonjourServices:[\s\S]*_dji4g\._tcp/);
  assert.match(project, /NSCameraUsageDescription/);
  assert.match(project, /NSAllowsLocalNetworking: true/);
  assert.match(pairing, /kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly/);
  assert.match(pairing, /host\.isPrivateNetworkHost/);
  assert.match(discovery, /_dji4g\._tcp\./);
  assert.match(scanner, /AVMetadataObject\.ObjectType|metadataOutputTypes|metadataObjectTypes = \[\.qr\]/);
  assert.match(consoleView, /allowedBaseURL/);
  assert.match(consoleView, /native", value: "ios"/);
  assert.match(consoleView, /retryCount\.wrappedValue = 0/);
  assert.match(consoleView, /console\.disconnected/);
});
