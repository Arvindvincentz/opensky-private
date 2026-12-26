"use strict";

const { spawn } = require("child_process");

const DEFAULT_TIMEOUT_MS = 30000;
const DEFAULT_MAX_BYTES = 16384;
const TRUNCATION_MARKER = "\n… (output truncated)";

const CONTROL_CHAR_RE = /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/;
const SHELL_OPERATOR_RE = /[|;&>`\r\n]|\$\(/;

const READONLY_COMMANDS = new Set([
  "ls",
  "dir",
  "get-childitem",
  "pwd",
  "get-location",
  "whoami",
  "hostname",
  "date",
  "get-date",
  "uname",
  "ver",
  "echo",
  "cat",
  "type",
  "get-content",
  "which",
  "where",
  "get-command",
]);

const EXACT_READONLY_COMMANDS = new Set([
  "node -v",
  "node --version",
  "npm -v",
  "npm --version",
  "npm test",
  "python --version",
  "python3 --version",
]);

const DISALLOWED_START_PROCESS_BINARIES = new Set([
  "powershell",
  "pwsh",
  "cmd",
  "wscript",
  "cscript",
  "mshta",
  "rundll32",
  "regsvr32",
  "bash",
  "sh",
  "zsh",
  "dash",
  "curl",
  "wget",
  "certutil",
  "bitsadmin",
]);

const DISALLOWED_START_PROCESS_EXT_RE = /\.(?:ps1|psm1|psd1|bat|cmd|vbs|vbe|js|jse|wsf|wsh|hta|scr|msi|msp)$/i;
const SAFE_PATH_TOKEN_RE = /^(?:[a-z]:[\\/]?|[.~][\\/]?|[a-z0-9_.\-\\]+)[a-z0-9_.\-\\/ ]*$/i;
const SAFE_TEST_PATH_RE = /^[a-z0-9_.\-\\/]+$/i;

const SAFE_GIT_BRANCH_FLAGS = new Set([
  "-a",
  "--all",
  "-r",
  "--remotes",
  "-v",
  "-vv",
  "--verbose",
  "-l",
  "--list",
  "--show-current",
  "--no-color",
  "--color",
  "--no-pager",
  "--merged",
  "--no-merged",
  "--abbrev",
]);

const DANGEROUS_TARGET_RE =
  /^(?:\/+|\/\*|~\/?(?:\*)?|\*|\$home(?:\/\*?)?|\$\{home\}(?:\/\*?)?|\$env:userprofile(?:[\\/]\*?)?|[a-z]:[\\/]?(?:\*)?|[a-z]:[\\/]windows(?:[\\/].*)?|.*system32.*)$/i;

const BLOCKED_PATTERNS = [
  { re: /(?:^|[;&|(\n]\s*)format(?:\.com)?(?:\s+|$)/i, reason: "Disk formatting is blocked" },
  { re: /\bdiskpart(?:\.exe)?\b/i, reason: "Disk partitioning is blocked" },
  { re: /\bbcdedit(?:\.exe)?\b/i, reason: "Boot configuration editing is blocked" },
  { re: /(?:^|[;&|(\n]\s*)shutdown(?:\.exe)?(?:\s+|$)/i, reason: "System shutdown is blocked" },
  { re: /(?:^|[;&|(\n]\s*)reboot(?:\s+|$)/i, reason: "System reboot is blocked" },
  { re: /\bmkfs(?:\.[a-z0-9]+)?\b/i, reason: "Filesystem creation is blocked" },
  { re: /\bdd\s+if=/i, reason: "Raw disk write (dd) is blocked" },
  { re: /:\(\)\s*\{\s*:\s*\|\s*:\s*&\s*\}\s*;\s*:/, reason: "Fork bomb is blocked" },
  { re: /\breg(?:\.exe)?\s+delete\s+["']?(?:hklm|hkey_local_machine)\b/i, reason: "Deleting HKLM registry keys is blocked" },
  { re: /\bcipher(?:\.exe)?\s+\/w\b/i, reason: "Wiping free disk space is blocked" },
  { re: /\b(?:curl|wget)\b[^;\n]*\|\s*(?:sudo\s+)?(?:\/(?:usr\/)?bin\/)?(?:sh|bash|zsh|dash)\b/i, reason: "Pipe to shell is blocked" },
  { re: /\b(?:irm|iwr|invoke-restmethod|invoke-webrequest)\b[^;\n]*\|\s*(?:iex|invoke-expression)\b/i, reason: "Pipe to PowerShell Invoke-Expression is blocked" },
  { re: /\binvoke-expression\b/i, reason: "Invoke-Expression is blocked" },
  { re: /\biex\s*\(\s*new-object\b/i, reason: "Dynamic download/execution via iex is blocked" },
  { re: /(?:^|[;&|(\n]\s*)sudo\b/i, reason: "Elevated execution (sudo) is blocked" },
];

function stripQuotes(token) {
  if (token.length >= 2) {
    const first = token[0];
    const last = token[token.length - 1];
    if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
      return token.slice(1, -1);
    }
  }
  return token;
}

function isDangerousRm(segment) {
  const tokens = segment.trim().split(/\s+/);
  if (!tokens.length) return false;
  const cmd = tokens[0].toLowerCase();
  if (cmd !== "rm") return false;

  let hasRecursive = false;
  let hasForce = false;
  const targets = [];

  for (let i = 1; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok === "--") {
      targets.push(...tokens.slice(i + 1));
      break;
    }
    if (tok === "--recursive") {
      hasRecursive = true;
    } else if (tok === "--force") {
      hasForce = true;
    } else if (tok.startsWith("-") && tok.length > 1) {
      const flags = tok.slice(1);
      if (/r/i.test(flags)) hasRecursive = true;
      if (/f/i.test(flags)) hasForce = true;
    } else {
      targets.push(tok);
    }
  }

  if (!hasRecursive || !hasForce) return false;
  return targets.some((t) => {
    const cleaned = stripQuotes(t);
    return DANGEROUS_TARGET_RE.test(cleaned) || cleaned === "\\" || cleaned === "/";
  });
}

function isDangerousRemoveItem(segment) {
  const lower = segment.toLowerCase();
  if (!/\bremove-item\b/i.test(lower)) return false;
  if (!/-recurse\b/i.test(lower) || !/-force\b/i.test(lower)) return false;

  const tokens = segment.trim().split(/\s+/);
  for (let i = 1; i < tokens.length; i++) {
    const tok = tokens[i];
    if (tok.startsWith("-")) continue;
    const cleaned = stripQuotes(tok);
    if (DANGEROUS_TARGET_RE.test(cleaned) || cleaned === "\\") {
      return true;
    }
  }
  return false;
}

function isReadonlyGitBranch(parts) {
  for (let i = 2; i < parts.length; i++) {
    const arg = parts[i].toLowerCase();
    if (!SAFE_GIT_BRANCH_FLAGS.has(arg)) return false;
  }
  return true;
}

function isSafeGitFetch(parts) {
  for (let i = 2; i < parts.length; i++) {
    if (/^--?(?:upload-pack|exec|receive-pack)(?:=|$)/i.test(parts[i])) {
      return false;
    }
  }
  return true;
}

function extractSingleArg(raw) {
  const s = raw.trim();
  if (!s) return null;
  if (s[0] === "'" || s[0] === '"') {
    const quote = s[0];
    const closeIdx = s.indexOf(quote, 1);
    if (closeIdx === -1 || closeIdx !== s.length - 1) return null;
    return s.slice(1, -1);
  }
  if (/\s/.test(s)) return null;
  return s;
}

function isSafeStartProcess(trimmed) {
  const match = /^start-process\s+(.+)$/i.exec(trimmed);
  if (!match) return false;
  let rest = match[1].trim();
  if (/^-[a-z]/i.test(rest)) {
    const fpMatch = /^-filepath\s+(.+)$/i.exec(rest);
    if (!fpMatch) return false;
    rest = fpMatch[1].trim();
  }
  const target = extractSingleArg(rest);
  if (!target || target.startsWith("-") || target.includes("$")) return false;
  if (/^https?:\/\/\S+$/i.test(target)) return true;
  if (DISALLOWED_START_PROCESS_EXT_RE.test(target)) return false;
  const baseName = target
    .split(/[\\/]/)
    .pop()
    .toLowerCase()
    .replace(/\.(?:exe|com)$/i, "");
  if (!baseName || DISALLOWED_START_PROCESS_BINARIES.has(baseName)) return false;
  return SAFE_PATH_TOKEN_RE.test(target);
}

function isSafeExplorer(trimmed) {
  const match = /^explorer(?:\.exe)?(?:\s+(.+))?$/i.exec(trimmed);
  if (!match) return false;
  if (!match[1]) return true;
  const target = extractSingleArg(match[1]);
  if (!target || target.startsWith("-") || target.startsWith("/") || target.includes("$")) {
    return false;
  }
  return SAFE_PATH_TOKEN_RE.test(target);
}

function isSafeNodeTest(parts) {
  if (parts.length < 2 || parts[0].toLowerCase() !== "node" || parts[1] !== "--test") {
    return false;
  }
  for (let i = 2; i < parts.length; i++) {
    const arg = stripQuotes(parts[i]);
    if (!arg || arg.startsWith("-") || !SAFE_TEST_PATH_RE.test(arg)) {
      return false;
    }
  }
  return true;
}

function parseTerminalCommand(input) {
  if (typeof input !== "string") return null;
  const trimmed = input.trim();
  const match = /^(?:run|term|terminal)\s+(.+)$/i.exec(trimmed);
  if (!match) return null;
  const command = match[1].trim();
  return command ? { command } : null;
}

function classifyCommand(command, platform = process.platform) {
  void platform;

  if (typeof command !== "string" || !command.trim()) {
    return { tier: "blocked", reason: "Empty command" };
  }

  if (CONTROL_CHAR_RE.test(command)) {
    return { tier: "blocked", reason: "Command contains disallowed control characters" };
  }

  const trimmed = command.trim();

  for (const { re, reason } of BLOCKED_PATTERNS) {
    if (re.test(trimmed)) {
      return { tier: "blocked", reason };
    }
  }

  const segments = trimmed.split(/[;&|\n]+/);
  for (const segment of segments) {
    if (isDangerousRm(segment)) {
      return { tier: "blocked", reason: "Recursive force delete of root/home/wildcard path is blocked" };
    }
    if (isDangerousRemoveItem(segment)) {
      return { tier: "blocked", reason: "Recursive force Remove-Item on root/home/system path is blocked" };
    }
  }

  if (SHELL_OPERATOR_RE.test(trimmed)) {
    return { tier: "confirm", reason: "Compound or redirected command requires confirmation" };
  }

  const normalized = trimmed.replace(/\s+/g, " ").toLowerCase();
  if (EXACT_READONLY_COMMANDS.has(normalized)) {
    return { tier: "readonly", reason: "Read-only version check" };
  }

  const parts = trimmed.split(/\s+/);
  const first = parts[0].toLowerCase();

  if (READONLY_COMMANDS.has(first)) {
    return { tier: "readonly", reason: "Read-only inspection command" };
  }

  if (isSafeStartProcess(trimmed)) {
    return { tier: "readonly", reason: "Safe Start-Process launch" };
  }

  if (isSafeExplorer(trimmed)) {
    return { tier: "readonly", reason: "Safe Explorer folder open" };
  }

  if (isSafeNodeTest(parts)) {
    return { tier: "readonly", reason: "Read-only node test run" };
  }

  if (first === "git" && parts.length >= 2) {
    const sub = parts[1].toLowerCase();
    if (sub === "status" || sub === "log" || sub === "diff") {
      return { tier: "readonly", reason: "Read-only git inspection command" };
    }
    if (sub === "branch" && isReadonlyGitBranch(parts)) {
      return { tier: "readonly", reason: "Read-only git branch listing" };
    }
    if (sub === "fetch" && isSafeGitFetch(parts)) {
      return { tier: "readonly", reason: "Safe git fetch" };
    }
  }

  return { tier: "confirm", reason: "Command requires confirmation" };
}

function makeSkippedResult(tier, reason, overrides = {}) {
  return {
    ok: false,
    exitCode: null,
    stdout: "",
    stderr: "",
    output: "",
    truncated: false,
    timedOut: false,
    aborted: false,
    tier,
    reason,
    durationMs: 0,
    ...overrides,
  };
}

function killProcessTree(child) {
  if (!child || child.killed || child.exitCode !== null) return;
  if (process.platform === "win32" && child.pid) {
    try {
      const killer = spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], {
        windowsHide: true,
        stdio: "ignore",
      });
      killer.on("error", () => {});
    } catch {
      // Fallback below
    }
  }
  try {
    child.kill();
  } catch {
    // Process may already have exited
  }
}

function runTerminal(
  command,
  {
    enabled = false,
    cwd,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    maxBytes = DEFAULT_MAX_BYTES,
    signal,
  } = {}
) {
  const { tier, reason } = classifyCommand(command);

  if (!enabled) {
    return Promise.resolve(makeSkippedResult(tier, "Terminal access is disabled"));
  }

  if (tier === "blocked") {
    return Promise.resolve(makeSkippedResult(tier, reason));
  }

  if (signal?.aborted) {
    return Promise.resolve(makeSkippedResult(tier, "Aborted", { aborted: true }));
  }

  const isWin = process.platform === "win32";
  const shell = isWin ? "powershell.exe" : "/bin/sh";
  const args = isWin
    ? ["-NoProfile", "-NonInteractive", "-Command", command]
    : ["-c", command];

  return new Promise((resolve) => {
    const start = Date.now();
    const stdoutChunks = [];
    const stderrChunks = [];
    let totalBytes = 0;
    let truncated = false;
    let timedOut = false;
    let aborted = false;
    let settled = false;
    let timer = null;

    let child;

    const cleanup = () => {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      if (signal) {
        signal.removeEventListener("abort", onAbort);
      }
    };

    const finish = (exitCode, finalReason) => {
      if (settled) return;
      settled = true;
      cleanup();

      const stdout = Buffer.concat(stdoutChunks).toString("utf8");
      const stderr = Buffer.concat(stderrChunks).toString("utf8");
      let output = "";
      if (stdout && stderr) {
        output = stdout + (stdout.endsWith("\n") ? "" : "\n") + stderr;
      } else {
        output = stdout || stderr;
      }
      if (truncated) {
        output += TRUNCATION_MARKER;
      }

      resolve({
        ok: exitCode === 0 && !timedOut && !aborted,
        exitCode,
        stdout,
        stderr,
        output,
        truncated,
        timedOut,
        aborted,
        tier,
        reason: finalReason,
        durationMs: Date.now() - start,
      });
    };

    const onAbort = () => {
      aborted = true;
      killProcessTree(child);
    };

    const appendChunk = (targetChunks, chunk) => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      const remaining = maxBytes - totalBytes;
      if (remaining <= 0) {
        truncated = true;
        return;
      }
      if (buf.length > remaining) {
        targetChunks.push(buf.subarray(0, remaining));
        totalBytes += remaining;
        truncated = true;
      } else {
        targetChunks.push(buf);
        totalBytes += buf.length;
      }
    };

    try {
      child = spawn(shell, args, {
        cwd: cwd || process.cwd(),
        stdio: ["ignore", "pipe", "pipe"],
        windowsHide: true,
      });
    } catch (err) {
      finish(null, err && err.message ? err.message : "Failed to spawn shell");
      return;
    }

    if (signal) {
      signal.addEventListener("abort", onAbort, { once: true });
    }

    if (timeoutMs > 0) {
      timer = setTimeout(() => {
        timedOut = true;
        killProcessTree(child);
      }, timeoutMs);
    }

    child.stdout.on("data", (chunk) => appendChunk(stdoutChunks, chunk));
    child.stderr.on("data", (chunk) => appendChunk(stderrChunks, chunk));

    child.on("error", (err) => {
      finish(null, err && err.message ? err.message : "Process error");
    });

    child.on("close", (code) => {
      const finalReason = timedOut
        ? "Command timed out"
        : aborted
          ? "Aborted"
          : reason;
      finish(code, finalReason);
    });
  });
}

module.exports = {
  DEFAULT_TIMEOUT_MS,
  DEFAULT_MAX_BYTES,
  parseTerminalCommand,
  classifyCommand,
  runTerminal,
};
