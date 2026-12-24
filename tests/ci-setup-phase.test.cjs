const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');
const test = require('node:test');

const ROOT = path.resolve(__dirname, '..');
const HELPER = path.join(ROOT, 'tools', 'ci-setup-phase.cjs');
const SAFE_APT_CONFIG = [
  'Acquire::http::Dl-Limit "0";',
  'Acquire::https::Dl-Limit "0";',
  'Acquire::http::Timeout "30";',
  'Acquire::https::Timeout "45";',
  'Acquire::Retries "2";',
  'Acquire::http::Proxy "http://apt-user:apt-password@apt-proxy.internal:8080/";',
  'Acquire::https::Proxy "DIRECT";',
  'Authorization::Token "must-never-be-logged";',
].join('\n');

function runPhase({
  timeoutSeconds = 2,
  graceSeconds = 0.1,
  childSource,
  env = {},
  limitMs = 4000,
}) {
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'alibi-ci-setup-'));
  const sourcesFile = path.join(fixture, 'ubuntu.sources');
  const aptConfigScript = path.join(fixture, 'apt-config.cjs');
  const childScript = path.join(fixture, 'install-stub.cjs');
  fs.writeFileSync(
    sourcesFile,
    [
      'Types: deb',
      'URIs: https://source-user:source-password@archive.example.test/ubuntu?private=query',
      'Suites: noble noble-updates',
      'Components: main universe',
      '',
    ].join('\n'),
  );
  fs.writeFileSync(aptConfigScript, `process.stdout.write(${JSON.stringify(SAFE_APT_CONFIG)});\n`);
  fs.writeFileSync(childScript, childSource);

  const args = [
    HELPER,
    '--phase',
    'stub-dependency-install',
    '--timeout-seconds',
    String(timeoutSeconds),
    '--grace-seconds',
    String(graceSeconds),
    '--apt-sources-file',
    sourcesFile,
    '--apt-config-command',
    process.execPath,
    '--apt-config-arg',
    aptConfigScript,
    '--',
    process.execPath,
    childScript,
  ];
  const result = spawnSync(process.execPath, args, {
    cwd: ROOT,
    encoding: 'utf8',
    env: {
      ...process.env,
      HTTP_PROXY: '',
      http_proxy: '',
      HTTPS_PROXY: '',
      https_proxy: '',
      ...env,
    },
    timeout: limitMs,
  });
  return { fixture, result, output: `${result.stdout || ''}${result.stderr || ''}` };
}

function removeFixture(fixture) {
  fs.rmSync(fixture, { recursive: true, force: true });
}

test(
  'zero or sub-millisecond bounds cannot disable the phase deadline',
  { skip: process.platform !== 'linux' },
  () => {
    for (const bounds of [
      { timeoutSeconds: 0 },
      { timeoutSeconds: 0.0001 },
      { graceSeconds: 0 },
      { graceSeconds: 0.0001 },
    ]) {
      const { fixture, result, output } = runPhase({
        ...bounds,
        childSource: "throw Error('must not run');",
      });
      try {
        assert.equal(result.error, undefined);
        assert.equal(result.status, 2, output);
        assert.match(output, /Usage:/);
        assert.doesNotMatch(output, /must not run|APT source hosts/);
      } finally {
        removeFixture(fixture);
      }
    }
  },
);

test(
  'a stalled dependency installer is stopped at its phase cap and reports elapsed time',
  { skip: process.platform !== 'linux' },
  () => {
    const { fixture, result, output } = runPhase({
      timeoutSeconds: 1,
      graceSeconds: 0.1,
      childSource: [
        "process.stdout.write('installer started\\n');",
        "process.on('SIGTERM', () => {});",
        'setInterval(() => {}, 1000);',
        'setTimeout(() => process.exit(0), 3000);',
      ].join('\n'),
    });
    try {
      assert.equal(result.error, undefined);
      assert.equal(result.status, 124, output);
      assert.match(output, /phase=stub-dependency-install/);
      assert.match(output, /timed out after 1s/);
      assert.match(output, /elapsed=\d+\.\d+s/);
      assert.match(output, /installer started/);
    } finally {
      removeFixture(fixture);
    }
  },
);

// kill(pid, 0) also succeeds for an unreaped zombie, so read the state and give an
// orphan's new parent a moment to reap it.
function alive(pid) {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    let state;
    try {
      const stat = fs.readFileSync(`/proc/${pid}/stat`, 'utf8');
      state = stat.slice(stat.lastIndexOf(')') + 2, stat.lastIndexOf(')') + 3);
    } catch {
      return false;
    }
    if (state !== 'Z') return true;
    spawnSync('sleep', ['0.05']);
  }
  return false;
}

function spawnedPid(output) {
  const match = output.match(/escaped pid=(\d+)/);
  assert.ok(match, output);
  return Number(match[1]);
}

// Like root apt-get under sudo: the installer's own child leaves its session and
// process group but keeps the phase's output pipes open.
test(
  'a descendant that leaves the process group is stopped with the phase',
  { skip: process.platform !== 'linux' },
  () => {
    const { fixture, result, output } = runPhase({
      timeoutSeconds: 1,
      graceSeconds: 0.1,
      childSource: [
        "const { spawn } = require('node:child_process');",
        "const escaped = spawn('setsid', ['sleep', '30'], { stdio: 'inherit' });",
        "process.stdout.write('escaped pid=' + escaped.pid + '\\n');",
        'setInterval(() => {}, 1000);',
      ].join('\n'),
    });
    const pid = spawnedPid(output);
    try {
      assert.equal(result.error, undefined, output);
      assert.equal(result.status, 124, output);
      const elapsed = Number(output.match(/elapsed=(\d+\.\d+)s timed out/)[1]);
      assert.ok(elapsed < 2, output);
      assert.equal(alive(pid), false, 'escaped descendant survived the phase');
    } finally {
      if (alive(pid)) process.kill(pid, 'SIGKILL');
      removeFixture(fixture);
    }
  },
);

test(
  'an orphan that holds the output pipes cannot hold the phase past its drain bound',
  { skip: process.platform !== 'linux' },
  () => {
    const { fixture, result, output } = runPhase({
      timeoutSeconds: 1,
      graceSeconds: 0.1,
      limitMs: 8000,
      // The intermediate shell exits at once, so the orphan is never seen as a descendant.
      childSource: [
        "const { execFileSync } = require('node:child_process');",
        "const pid = execFileSync('setsid', ['sh', '-c', 'sleep 30 >&2 & echo $!'], {",
        "  stdio: ['ignore', 'pipe', 'inherit'],",
        '}).toString().trim();',
        "process.stdout.write('escaped pid=' + pid + '\\n');",
        "process.on('SIGTERM', () => process.exit(143));",
        'setInterval(() => {}, 1000);',
      ].join('\n'),
    });
    const pid = spawnedPid(output);
    try {
      assert.equal(result.error, undefined, output);
      assert.equal(result.status, 124, output);
      const elapsed = Number(output.match(/elapsed=(\d+\.\d+)s timed out/)[1]);
      assert.ok(elapsed < 4.5, output);
    } finally {
      if (alive(pid)) process.kill(pid, 'SIGKILL');
      removeFixture(fixture);
    }
  },
);

test(
  'cancelling the phase stops the installer in its separate process group',
  { skip: process.platform !== 'linux' },
  async () => {
    const helper = spawn(
      process.execPath,
      [
        HELPER,
        '--phase',
        'cancelled-install',
        '--timeout-seconds',
        '30',
        '--apt-sources-file',
        '/nonexistent',
        '--',
        'sh',
        '-c',
        'echo "installer pid=$$"; exec sleep 30',
      ],
      { cwd: ROOT, stdio: ['ignore', 'pipe', 'ignore'] },
    );
    let output = '';
    const pid = await new Promise((resolve, reject) => {
      helper.stdout.on('data', (chunk) => {
        output += chunk;
        const match = output.match(/installer pid=(\d+)/);
        if (match) resolve(Number(match[1]));
      });
      helper.on('exit', () => reject(Error(output)));
    });
    const exited = new Promise((resolve) => helper.on('exit', (code) => resolve(code)));
    helper.kill('SIGTERM');
    try {
      assert.equal(await exited, 143);
      await new Promise((resolve) => setTimeout(resolve, 200));
      assert.equal(alive(pid), false, 'installer survived the cancelled phase');
    } finally {
      if (alive(pid)) process.kill(pid, 'SIGKILL');
    }
  },
);

test(
  'a failed installer keeps its exit code and diagnostics expose only safe APT values',
  { skip: process.platform !== 'linux' },
  () => {
    const proxyValue = 'http://proxy-user:proxy-password@proxy.internal:3128';
    const { fixture, result, output } = runPhase({
      childSource: [
        'const proxy = process.env.HTTPS_PROXY;',
        'const split = Math.floor(proxy.length / 2);',
        "process.stderr.write('proxy=' + proxy.slice(0, split), () => {",
        "  process.stderr.write(proxy.slice(split) + '\\n', () => {",
        "    process.stderr.write('download failed: https://url-user:url-password@mirror.private/deb\\n');",
        "    process.stderr.write('x'.repeat(65536) + ' https://long-user:long-password@secret-host/deb\\n', () => process.exit(42));",
        '  });',
        '});',
      ].join('\n'),
      env: { HTTPS_PROXY: proxyValue, https_proxy: proxyValue },
    });
    try {
      assert.equal(result.error, undefined);
      assert.equal(result.status, 42, output);
      assert.match(output, /Acquire::http::Dl-Limit=0/);
      assert.match(output, /Acquire::https::Timeout=45/);
      assert.match(output, /Acquire::Retries=2/);
      assert.match(output, /archive\.example\.test/);
      assert.match(output, /HTTPS_PROXY=present/);
      assert.match(output, /APT proxies \(presence only\): HTTP=present/);
      assert.match(output, /exit=42/);
      for (const secret of [
        proxyValue,
        'proxy-user',
        'proxy-password',
        'proxy.internal',
        'url-user',
        'url-password',
        'mirror.private',
        'source-user',
        'source-password',
        'private=query',
        'apt-user',
        'apt-password',
        'apt-proxy.internal',
        'must-never-be-logged',
        'long-user',
        'long-password',
        'secret-host',
      ]) {
        assert.equal(output.includes(secret), false, `diagnostics leaked ${secret}`);
      }
      assert.match(output, /redacted overlong installer output line/);
    } finally {
      removeFixture(fixture);
    }
  },
);

test(
  'a successful dependency installer preserves its output and success status',
  { skip: process.platform !== 'linux' },
  () => {
    const { fixture, result, output } = runPhase({
      childSource: ["process.stdout.write('package setup complete\\n');", 'process.exit(0);'].join(
        '\n',
      ),
    });
    try {
      assert.equal(result.error, undefined);
      assert.equal(result.status, 0, output);
      assert.match(output, /package setup complete/);
      assert.match(output, /elapsed=\d+\.\d+s/);
    } finally {
      removeFixture(fixture);
    }
  },
);
