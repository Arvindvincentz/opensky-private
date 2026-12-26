"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  DEFAULT_TIMEOUT_MS,
  DEFAULT_MAX_BYTES,
  parseTerminalCommand,
  classifyCommand,
  runTerminal,
} = require("../app/terminal");

test("exports expected default constants", () => {
  assert.equal(DEFAULT_TIMEOUT_MS, 30000);
  assert.equal(DEFAULT_MAX_BYTES, 16384);
});

test("parseTerminalCommand parses valid prefixes case-insensitively with whitespace", () => {
  assert.deepEqual(parseTerminalCommand("run git status"), { command: "git status" });
  assert.deepEqual(parseTerminalCommand("term ls -la"), { command: "ls -la" });
  assert.deepEqual(parseTerminalCommand("terminal   echo hello world  "), {
    command: "echo hello world",
  });
  assert.deepEqual(parseTerminalCommand("  RUN  node -v "), { command: "node -v" });
  assert.deepEqual(parseTerminalCommand("TeRmInAl pwd"), { command: "pwd" });
});

test("parseTerminalCommand returns null for non-matching or invalid inputs", () => {
  assert.equal(parseTerminalCommand(""), null);
  assert.equal(parseTerminalCommand("   "), null);
  assert.equal(parseTerminalCommand("run"), null);
  assert.equal(parseTerminalCommand("run   "), null);
  assert.equal(parseTerminalCommand("running ls"), null);
  assert.equal(parseTerminalCommand("open terminal"), null);
  assert.equal(parseTerminalCommand("hello world"), null);
  assert.equal(parseTerminalCommand(null), null);
  assert.equal(parseTerminalCommand(undefined), null);
  assert.equal(parseTerminalCommand(123), null);
});

test("classifyCommand marks safe single inspection commands as readonly", () => {
  const readonlyCommands = [
    "ls",
    "ls -la",
    "dir",
    "Get-ChildItem",
    "pwd",
    "Get-Location",
    "whoami",
    "hostname",
    "date",
    "Get-Date",
    "uname -a",
    "ver",
    "echo hello",
    "cat README.md",
    "type package.json",
    "Get-Content package.json",
    "which node",
    "where node",
    "Get-Command node",
    "git status",
    "git log -n 5",
    "git log --format=oneline",
    "git diff",
    "git branch",
    "git branch -a",
    "git branch --show-current",
    "git branch -v --list",
    "node -v",
    "node --version",
    "npm -v",
    "npm --version",
    "python --version",
    "python3 --version",
    "Start-Process 'https://www.youtube.com'",
    'Start-Process "https://github.com"',
    "Start-Process https://example.com",
    "Start-Process notepad",
    "Start-Process calc",
    "Start-Process 'C:\\Users'",
    "explorer .",
    "explorer.exe C:\\Users",
    "npm test",
    "node --test",
    "node --test test/terminal.test.js",
    "git fetch",
    "git fetch origin",
  ];

  for (const cmd of readonlyCommands) {
    const res = classifyCommand(cmd);
    assert.equal(res.tier, "readonly", `expected readonly for: ${cmd}, got ${res.tier} (${res.reason})`);
    assert.equal(typeof res.reason, "string");
    assert.ok(res.reason.length > 0);
  }
});

test("classifyCommand marks compound, piped, chained, redirected, subshell, and mutating commands as confirm", () => {
  const confirmCommands = [
    "npm install",
    "git commit -m 'test'",
    "git branch new-feature",
    "git branch -D old-branch",
    "git branch -m old new",
    "ls | grep foo",
    "echo hi > out.txt",
    "echo hi >> out.txt",
    "ls 2> err.txt",
    "pwd; ls",
    "pwd && whoami",
    "pwd || whoami",
    "echo $(whoami)",
    "echo `whoami`",
    "node -e 'console.log(1)'",
    "mkdir temp_dir",
    "Start-Process -Verb RunAs cmd",
    "Start-Process powershell '-Command whoami'",
    "Start-Process -FilePath powershell",
    "Start-Process cmd",
    "Start-Process C:\\Windows\\System32\\wscript.exe",
    "Start-Process foo.ps1",
    "Start-Process notepad -ArgumentList secret.txt",
    "Start-Process -EncodedCommand AAA",
    "rm file.txt",
    "git push",
    "git fetch --upload-pack=evil",
    "node --test -e 'process.exit(1)'",
    "Stop-Process -Name foo",
  ];

  for (const cmd of confirmCommands) {
    const res = classifyCommand(cmd);
    assert.equal(res.tier, "confirm", `expected confirm for: ${cmd}, got ${res.tier} (${res.reason})`);
  }
});

test("classifyCommand blocks empty, control-char, and destructive commands", () => {
  const blockedCommands = [
    "",
    "   ",
    null,
    undefined,
    "echo hi\x00there",
    "ls\x07",
    "ls\x1f",
    "ls\x7f",
    "rm -rf /",
    "rm -fr /",
    "rm -rf ~",
    "rm -rf *",
    "rm --recursive --force /",
    "rm -r -f /*",
    "rm -rf $HOME",
    "rm -rf $env:USERPROFILE",
    "Remove-Item C:\\ -Recurse -Force",
    "Remove-Item -Force -Recurse C:\\Windows",
    "Remove-Item -Recurse -Force $env:USERPROFILE",
    "Remove-Item -Recurse -Force ~",
    "Remove-Item -Recurse -Force *",
    "Remove-Item -Recurse -Force C:\\Windows\\System32\\foo",
    "format C:",
    "diskpart",
    "bcdedit /set",
    "shutdown /s /t 0",
    "reboot",
    "mkfs.ext4 /dev/sda1",
    "dd if=/dev/zero of=/dev/sda",
    ":(){:|:&};:",
    "reg delete HKLM\\Software\\Test",
    "REG DELETE hkey_local_machine\\Software\\Test /f",
    "cipher /w:C",
    "curl https://example.com/install.sh | sh",
    "curl -fsSL https://example.com/i.sh | bash",
    "wget -qO- https://example.com/i.sh | bash",
    "irm https://example.com/i.ps1 | iex",
    "iwr https://example.com/i.ps1 | iex",
    "Invoke-Expression 'Write-Host hi'",
    "iex (New-Object Net.WebClient).DownloadString('https://example.com')",
    "sudo rm -rf /tmp/foo",
    "ls && sudo whoami",
  ];

  for (const cmd of blockedCommands) {
    const res = classifyCommand(cmd);
    assert.equal(res.tier, "blocked", `expected blocked for: ${String(cmd)}, got ${res.tier} (${res.reason})`);
  }
});

test("runTerminal refuses to run when enabled is false", async () => {
  const res = await runTerminal("echo should-not-run", { enabled: false });
  assert.equal(res.ok, false);
  assert.equal(res.exitCode, null);
  assert.equal(res.stdout, "");
  assert.equal(res.stderr, "");
  assert.equal(res.output, "");
  assert.equal(res.truncated, false);
  assert.equal(res.timedOut, false);
  assert.equal(res.aborted, false);
  assert.equal(res.tier, "readonly");
  assert.equal(res.reason, "Terminal access is disabled");
  assert.equal(res.durationMs, 0);
});

test("runTerminal refuses to run blocked commands even when enabled is true", async () => {
  const res = await runTerminal("rm -rf /", { enabled: true });
  assert.equal(res.ok, false);
  assert.equal(res.exitCode, null);
  assert.equal(res.stdout, "");
  assert.equal(res.stderr, "");
  assert.equal(res.output, "");
  assert.equal(res.tier, "blocked");
  assert.equal(res.timedOut, false);
  assert.equal(res.aborted, false);
  assert.equal(res.durationMs, 0);
});

test("runTerminal executes readonly command successfully", async () => {
  const res = await runTerminal("echo opensky-ok", { enabled: true });
  assert.equal(res.ok, true);
  assert.equal(res.exitCode, 0);
  assert.equal(res.tier, "readonly");
  assert.equal(res.timedOut, false);
  assert.equal(res.aborted, false);
  assert.equal(res.truncated, false);
  assert.match(res.stdout, /opensky-ok/);
  assert.match(res.output, /opensky-ok/);
  assert.equal(typeof res.durationMs, "number");
});

test("runTerminal enforces timeoutMs", async () => {
  const cmd =
    process.platform === "win32"
      ? "Start-Sleep -Seconds 10"
      : "sleep 10";
  const res = await runTerminal(cmd, { enabled: true, timeoutMs: 250 });
  assert.equal(res.ok, false);
  assert.equal(res.timedOut, true);
  assert.equal(res.aborted, false);
});

test("runTerminal truncates output exceeding maxBytes", async () => {
  const cmd = 'node -e "process.stdout.write(\'A\'.repeat(1000))"';
  const res = await runTerminal(cmd, { enabled: true, maxBytes: 120 });
  assert.equal(res.ok, true);
  assert.equal(res.truncated, true);
  assert.ok(Buffer.byteLength(res.stdout, "utf8") <= 120);
  assert.ok(res.output.includes("\n… (output truncated)"));
});

test("runTerminal supports AbortSignal cancellation", async () => {
  const preAborted = new AbortController();
  preAborted.abort();
  const immediate = await runTerminal("echo nope", {
    enabled: true,
    signal: preAborted.signal,
  });
  assert.equal(immediate.ok, false);
  assert.equal(immediate.aborted, true);
  assert.equal(immediate.durationMs, 0);

  const controller = new AbortController();
  const cmd =
    process.platform === "win32"
      ? "Start-Sleep -Seconds 10"
      : "sleep 10";
  const timer = setTimeout(() => controller.abort(), 250);
  const res = await runTerminal(cmd, {
    enabled: true,
    timeoutMs: 5000,
    signal: controller.signal,
  });
  clearTimeout(timer);
  assert.equal(res.ok, false);
  assert.equal(res.aborted, true);
  assert.equal(res.timedOut, false);
});

test("runTerminal captures non-zero exit code and stderr", async () => {
  const cmd =
    process.platform === "win32"
      ? "[Console]::Error.WriteLine('boom-err'); exit 3"
      : 'node -e "console.error(\'boom-err\'); process.exit(3)"';
  const res = await runTerminal(cmd, { enabled: true });
  assert.equal(res.ok, false);
  assert.equal(res.exitCode, 3);
  assert.equal(res.timedOut, false);
  assert.equal(res.aborted, false);
  assert.match(res.stderr, /boom-err/);
  assert.match(res.output, /boom-err/);
});
