const fs = require('node:fs');
const { spawn, spawnSync } = require('node:child_process');
const { StringDecoder } = require('node:string_decoder');

const APT_SOURCE_FILE = '/etc/apt/sources.list.d/ubuntu.sources';
const MAX_OUTPUT_LINE = 64 * 1024;
const APT_NUMERIC_KEYS = [
  'Acquire::http::Dl-Limit',
  'Acquire::https::Dl-Limit',
  'Acquire::http::Timeout',
  'Acquire::https::Timeout',
  'Acquire::Retries',
];
const PROXY_ENV_NAMES = [
  'HTTP_PROXY',
  'http_proxy',
  'HTTPS_PROXY',
  'https_proxy',
  'ALL_PROXY',
  'all_proxy',
  'NO_PROXY',
  'no_proxy',
];

function parseArgs(argv) {
  const options = {
    phase: null,
    timeoutSeconds: 480,
    graceSeconds: 20,
    sourcesFile: APT_SOURCE_FILE,
    aptConfigCommand: 'apt-config',
    aptConfigArgs: [],
    command: null,
  };

  const valueOptions = new Map([
    ['--phase', 'phase'],
    ['--timeout-seconds', 'timeoutSeconds'],
    ['--grace-seconds', 'graceSeconds'],
    ['--apt-sources-file', 'sourcesFile'],
    ['--apt-config-command', 'aptConfigCommand'],
  ]);

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--') {
      options.command = argv.slice(index + 1);
      break;
    }
    if (arg === '--apt-config-arg') {
      if (!argv[index + 1]) throw new Error('missing value for --apt-config-arg');
      options.aptConfigArgs.push(argv[index + 1]);
      index += 1;
      continue;
    }
    const option = valueOptions.get(arg);
    if (!option || !argv[index + 1]) throw new Error('invalid or incomplete option');
    options[option] = argv[index + 1];
    index += 1;
  }

  const timeoutSeconds = Number(options.timeoutSeconds);
  const graceSeconds = Number(options.graceSeconds);
  if (!options.phase || !/^[A-Za-z0-9._-]{1,80}$/.test(options.phase)) {
    throw new Error('a short phase name is required');
  }
  if (!Number.isFinite(timeoutSeconds) || timeoutSeconds < 0.01 || timeoutSeconds > 3600) {
    throw new Error('timeout must be between 0.01 and 3600 seconds');
  }
  if (!Number.isFinite(graceSeconds) || graceSeconds < 0.01 || graceSeconds > 120) {
    throw new Error('grace must be between 0.01 and 120 seconds');
  }
  if (!options.command?.length || !options.command[0])
    throw new Error('a command after -- is required');
  return { ...options, timeoutSeconds, graceSeconds };
}

function formatSeconds(seconds) {
  return Number.isInteger(seconds) ? String(seconds) : String(Number(seconds.toFixed(3)));
}

function readAptDiagnostics({ sourcesFile, aptConfigCommand, aptConfigArgs }) {
  const sourceHosts = new Set();
  try {
    const sourceText = fs.readFileSync(sourcesFile, 'utf8');
    for (const line of sourceText.split(/\r?\n/)) {
      const match = line.match(/^\s*URIs?\s*:\s*(.+)$/i);
      if (!match) continue;
      for (const source of match[1].trim().split(/\s+/)) {
        try {
          const parsed = new URL(source);
          if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
            sourceHosts.add(parsed.hostname.toLowerCase());
          }
        } catch {
          // Only syntactically valid HTTP(S) source hostnames are reported.
        }
      }
    }
  } catch {
    // A missing source file is useful context, but should not mask the setup command.
  }

  let configText = '';
  let configAvailable = false;
  try {
    const config = spawnSync(aptConfigCommand, [...aptConfigArgs, 'dump'], {
      encoding: 'utf8',
      maxBuffer: 64 * 1024,
      timeout: 1000,
      windowsHide: true,
    });
    if (!config.error && config.status === 0 && typeof config.stdout === 'string') {
      configText = config.stdout;
      configAvailable = true;
    }
  } catch {
    // Never print raw apt-config output or errors; diagnostics are intentionally allowlisted.
  }

  const numericSettings = new Map();
  let httpProxy = false;
  let httpsProxy = false;
  if (configAvailable) {
    for (const line of configText.split(/\r?\n/)) {
      const setting = line.match(/^\s*([^\s]+)\s+"([^"]*)"\s*;\s*$/);
      if (!setting) continue;
      const [, key, value] = setting;
      if (APT_NUMERIC_KEYS.includes(key)) {
        numericSettings.set(key, /^\d+$/.test(value) ? value : 'invalid');
      }
      if (/^Acquire::http::Proxy(?:-Auto-Detect)?$/i.test(key)) {
        httpProxy ||= /Proxy-Auto-Detect$/i.test(key) || (value !== '' && !/^DIRECT$/i.test(value));
      }
      if (/^Acquire::https::Proxy(?:-Auto-Detect)?$/i.test(key)) {
        httpsProxy ||=
          /Proxy-Auto-Detect$/i.test(key) || (value !== '' && !/^DIRECT$/i.test(value));
      }
    }
  }

  const proxyEnv = PROXY_ENV_NAMES.map(
    (name) => `${name}=${process.env[name] ? 'present' : 'absent'}`,
  );
  const sourceSummary = sourceHosts.size ? [...sourceHosts].sort().join(', ') : 'unavailable';
  const settingsSummary = configAvailable
    ? APT_NUMERIC_KEYS.map((key) => `${key}=${numericSettings.get(key) || 'unset'}`).join('; ')
    : 'unavailable';

  return [
    `APT source hosts: ${sourceSummary}`,
    `APT numeric settings (allowlisted): ${settingsSummary}`,
    `APT proxies (presence only): HTTP=${!configAvailable ? 'unavailable' : httpProxy ? 'present' : 'absent'}; HTTPS=${!configAvailable ? 'unavailable' : httpsProxy ? 'present' : 'absent'}`,
    `Proxy environment (presence only): ${proxyEnv.join('; ')}`,
  ];
}

function makeRedactor() {
  const proxyValues = [
    ...new Set(PROXY_ENV_NAMES.map((name) => process.env[name]).filter(Boolean)),
  ];
  const proxySecrets = new Set(proxyValues);
  for (const value of proxyValues) {
    try {
      const parsed = new URL(value);
      for (const component of [parsed.username, parsed.password]) {
        const decoded = component ? decodeURIComponent(component) : '';
        if (decoded.length >= 3) proxySecrets.add(decoded);
      }
    } catch {
      // Non-URL proxy forms are still redacted as complete values above.
    }
  }
  const orderedSecrets = [...proxySecrets].sort((left, right) => right.length - left.length);

  return (text) => {
    let safe = text;
    for (const value of orderedSecrets) safe = safe.split(value).join('[redacted proxy]');
    return safe.replace(
      /([A-Za-z][A-Za-z0-9+.-]*:\/\/)[^\s/@'"<>]+@[^\s'"<>]+/g,
      '$1[redacted URL]',
    );
  };
}

function pipeRedacted(stream, destination, redact) {
  const decoder = new StringDecoder('utf8');
  let pending = '';
  let discardingLongLine = false;

  const lineEnd = (text) => {
    const newline = text.indexOf('\n');
    const carriageReturn = text.indexOf('\r');
    const index = [newline, carriageReturn]
      .filter((candidate) => candidate >= 0)
      .sort((left, right) => left - right)[0];
    if (index === undefined) return -1;
    return index + (text[index] === '\r' && text[index + 1] === '\n' ? 2 : 1);
  };

  const writeText = (text, final = false) => {
    let remaining = pending + text;
    pending = '';
    while (remaining) {
      if (discardingLongLine) {
        const end = lineEnd(remaining);
        if (end < 0) return;
        remaining = remaining.slice(end);
        discardingLongLine = false;
        continue;
      }

      const end = lineEnd(remaining);
      if (end < 0) {
        if (remaining.length > MAX_OUTPUT_LINE) {
          destination.write('[redacted overlong installer output line]\n');
          discardingLongLine = true;
        } else if (final) {
          destination.write(redact(remaining));
        } else {
          pending = remaining;
        }
        return;
      }

      if (end > MAX_OUTPUT_LINE) {
        destination.write('[redacted overlong installer output line]\n');
        remaining = remaining.slice(end);
      } else {
        destination.write(redact(remaining.slice(0, end)));
        remaining = remaining.slice(end);
      }
    }
  };

  stream.on('data', (chunk) => {
    writeText(decoder.write(chunk));
  });
  stream.on('end', () => {
    writeText(decoder.end(), true);
  });
}

const KILL_DRAIN_MS = 2000;
const TRACK_INTERVAL_MS = 500;

// Linux /proc snapshot: pid -> { ppid, pgrp, start }. Elsewhere it is empty and only the
// direct child's process group is signalled.
function readProcessTable() {
  const table = new Map();
  let entries;
  try {
    entries = fs.readdirSync('/proc');
  } catch {
    return table;
  }
  for (const entry of entries) {
    if (!/^\d+$/.test(entry)) continue;
    try {
      const stat = fs.readFileSync(`/proc/${entry}/stat`, 'utf8');
      // Fields after the parenthesised command name start at field 3 (state).
      const fields = stat.slice(stat.lastIndexOf(')') + 2).split(' ');
      if (fields[0] === 'Z') continue; // A zombie has already exited.
      table.set(Number(entry), {
        ppid: Number(fields[1]),
        pgrp: Number(fields[2]),
        start: fields[19],
      });
    } catch {
      // The process exited while the table was read.
    }
  }
  return table;
}

// Remember every descendant ever seen, keyed by pid and start time so a reused pid
// is never followed or signalled. Root children under sudo leave the process group
// and session and outlive their parents; only this record can still reach them.
function trackDescendants(known) {
  const table = readProcessTable();
  const children = new Map();
  for (const [pid, info] of table) {
    if (!children.has(info.ppid)) children.set(info.ppid, []);
    children.get(info.ppid).push(pid);
  }
  const frontier = [...known].filter(([pid, start]) => table.get(pid)?.start === start);
  const seen = new Set(frontier.map(([pid]) => pid));
  while (frontier.length) {
    const [parent] = frontier.pop();
    for (const pid of children.get(parent) || []) {
      if (seen.has(pid) || known.has(pid)) continue;
      seen.add(pid);
      known.set(pid, table.get(pid).start);
      frontier.push([pid]);
    }
  }
  return table;
}

function signalTree(rootPid, known, signal) {
  const table = trackDescendants(known);
  const denied = [];
  // Signal the group only while a tracked member still leads or belongs to it, so a
  // reused group id is never signalled. Without /proc the group is all there is.
  const groupLive =
    table.size === 0 ||
    [...known].some(([pid, start]) => {
      const live = table.get(pid);
      return live && live.start === start && live.pgrp === rootPid;
    });
  if (groupLive) {
    try {
      process.kill(-rootPid, signal);
    } catch {
      // The group is gone, or this platform has no process groups.
    }
  }
  for (const [pid, start] of known) {
    const live = table.get(pid);
    if (!live || live.start !== start) continue;
    try {
      process.kill(pid, signal);
    } catch (error) {
      if (error.code === 'EPERM') denied.push(pid);
    }
  }
  if (denied.length) sudoKill(signal, denied);
  return denied.length;
}

function sudoKill(signal, pids) {
  // Non-interactive: without passwordless sudo this fails quietly and the drain bound holds.
  spawnSync('sudo', ['-n', 'kill', '-s', signal.replace(/^SIG/, ''), ...pids.map(String)], {
    stdio: 'ignore',
    timeout: 2000,
    windowsHide: true,
  });
}

function runCommand({
  command,
  phase,
  timeoutSeconds,
  remainingSeconds,
  graceSeconds,
  startedAt,
  started,
}) {
  return new Promise((resolve) => {
    const redact = makeRedactor();
    let launchError = null;
    let timedOut = false;
    let settled = false;
    let deniedCount = 0;
    let killSent = false;
    let closed = null;
    const known = new Map();
    const timers = [];
    const elapsedSeconds = () => Number(process.hrtime.bigint() - started) / 1e9;
    // A new session and process group, so the whole group can be signalled at once.
    const child = spawn(command[0], command.slice(1), {
      env: process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: process.platform !== 'win32',
      windowsHide: true,
    });
    pipeRedacted(child.stdout, process.stdout, redact);
    pipeRedacted(child.stderr, process.stderr, redact);
    const rootStart = child.pid && readProcessTable().get(child.pid)?.start;
    if (rootStart) known.set(child.pid, rootStart);

    // The child runs in its own process group, so a cancelled step must pass it on.
    const forward = (signal) => {
      if (child.pid) signalTree(child.pid, known, 'SIGKILL');
      process.exit(signal === 'SIGINT' ? 130 : 143);
    };
    process.once('SIGINT', forward);
    process.once('SIGTERM', forward);

    const finish = (code, signal) => {
      if (settled) return;
      settled = true;
      for (const timer of timers) clearTimeout(timer);
      clearInterval(tracker);
      process.off('SIGINT', forward);
      process.off('SIGTERM', forward);
      const elapsed = elapsedSeconds();
      const survivors = deniedCount
        ? `; ${deniedCount} privileged process(es) needed sudo kill`
        : '';
      const detail = launchError
        ? `could not start command (${launchError})`
        : timedOut
          ? `timed out after ${formatSeconds(timeoutSeconds)}s (SIGTERM, then SIGKILL after ${formatSeconds(graceSeconds)}s if needed${survivors})`
          : signal
            ? `ended by signal ${signal}`
            : `exit=${code}`;
      process.stdout.write(
        `setup phase=${phase} started_at=${startedAt} elapsed=${elapsed.toFixed(1)}s ${detail}\n`,
      );
      resolve(launchError ? 127 : timedOut ? 124 : signal ? 1 : (code ?? 1));
    };

    const tracker = setInterval(() => {
      trackDescendants(known);
    }, TRACK_INTERVAL_MS);
    child.on('error', (error) => {
      launchError = error.code || 'unknown';
      finish(null, null);
    });
    child.on('close', (code, signal) => {
      // After SIGTERM, descendants that ignored it still get SIGKILL, even if the
      // installer already exited and closed its pipes.
      if (timedOut && !killSent) closed = [code, signal];
      else finish(code, signal);
    });

    // The deadline runs until both pipes close: an exited child whose descendants
    // still hold its output is not finished.
    timers.push(
      setTimeout(() => {
        if (!child.pid) return;
        timedOut = true;
        deniedCount = signalTree(child.pid, known, 'SIGTERM');
        timers.push(
          setTimeout(() => {
            killSent = true;
            deniedCount = Math.max(deniedCount, signalTree(child.pid, known, 'SIGKILL'));
            if (closed) {
              finish(...closed);
              return;
            }
            // Whatever could not be killed must not hold the phase (or Node) open.
            timers.push(
              setTimeout(() => {
                child.stdout.destroy();
                child.stderr.destroy();
                child.unref();
                finish(null, 'SIGKILL');
              }, KILL_DRAIN_MS),
            );
          }, graceSeconds * 1000),
        );
      }, remainingSeconds * 1000),
    );
  });
}

async function main() {
  let options;
  try {
    options = parseArgs(process.argv.slice(2));
  } catch {
    process.stderr.write(
      'Usage: node tools/ci-setup-phase.cjs --phase NAME [--timeout-seconds N] [--grace-seconds N] -- COMMAND [ARG...]\n',
    );
    process.exitCode = 2;
    return;
  }

  const startedAt = new Date().toISOString();
  const started = process.hrtime.bigint();
  process.stdout.write(
    `setup phase=${options.phase} budget=${formatSeconds(options.timeoutSeconds)}s grace=${formatSeconds(options.graceSeconds)}s started_at=${startedAt}\n`,
  );
  for (const diagnostic of readAptDiagnostics(options)) process.stdout.write(`${diagnostic}\n`);
  const diagnosticElapsed = Number(process.hrtime.bigint() - started) / 1e9;
  const remainingSeconds = Math.max(0, options.timeoutSeconds - diagnosticElapsed);
  if (remainingSeconds === 0) {
    process.stderr.write(`setup phase=${options.phase} timed out before the command started\n`);
    process.stdout.write(
      `setup phase=${options.phase} started_at=${startedAt} elapsed=${diagnosticElapsed.toFixed(1)}s timed out after ${formatSeconds(options.timeoutSeconds)}s\n`,
    );
    process.exitCode = 124;
    return;
  }

  process.exitCode = await runCommand({
    command: options.command,
    phase: options.phase,
    timeoutSeconds: options.timeoutSeconds,
    remainingSeconds,
    graceSeconds: options.graceSeconds,
    startedAt,
    started,
  });
}

main().catch(() => {
  process.stderr.write('setup phase failed in its diagnostic wrapper\n');
  process.exitCode = 1;
});
