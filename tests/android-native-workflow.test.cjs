'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');

test('native manifest explicitly denies cleartext rather than relying on SDK defaults', () => {
  assert.match(
    read('android/app/src/main/AndroidManifest.xml'),
    /android:usesCleartextTraffic="false"/,
  );
});

test('native CI is read-only, exact-head, SHA-pinned and never writes source or signing state', () => {
  const workflow = read('.github/workflows/android-native.yml');
  assert.match(workflow, /contents: read/);
  assert.match(workflow, /ref: \$\{\{ github.event.pull_request.head.sha \|\| github.sha \}\}/);
  assert.match(workflow, /persist-credentials: false/);
  for (const match of workflow.matchAll(/uses:\s*([^\s]+)/g))
    assert.match(match[1], /^[\w-]+(\/[\w-]+)+@[0-9a-f]{40}$/);
  assert.doesNotMatch(
    workflow,
    /pull_request_target|secrets\.|contents: write|continue-on-error|--write-locks|--write-verification-metadata|git push/,
  );
  assert.match(workflow, /native:sync/);
  assert.match(workflow, /lintDebug/);
  assert.match(workflow, /assembleDebug/);
  assert.match(workflow, /assembleCapacitorPreview/);
  assert.match(workflow, /check-android-package\.py/);
  assert.match(workflow, /run-android-smoke\.sh/);
});

test('native CI keeps the libraries that Gradle downloads, for builds that still verify them', () => {
  const workflow = read('.github/workflows/android-native.yml');
  assert.doesNotMatch(workflow, /uses: actions\/cache@/); // it would save in pull requests too
  const step = (action) => {
    const at = workflow.indexOf(`uses: actions/cache/${action}@`);
    assert.ok(at > 0, action);
    const start = workflow.lastIndexOf('      - name:', at),
      text = workflow.slice(start, workflow.indexOf('      - name:', at));
    return {
      start,
      has: (line) => assert.ok(text.includes(`\n        ${line}\n`), `${action}: ${line}`),
      paths: text
        .match(/ {10}path: \|\n((?: {12}\S.*\n)+)/)[1]
        .trim()
        .split(/\n\s+/),
    };
  };
  const restore = step('restore'),
    save = step('save');

  // Both builds in between can use what is kept, and what both of them asked for is kept.
  const builds = [
    workflow.indexOf('./gradlew --no-daemon --dependency-verification=strict'),
    workflow.indexOf('bash tools/run-android-smoke.sh'),
  ];
  for (const at of builds) assert.ok(restore.start < at && at < save.start);
  assert.match(read('tools/run-android-smoke.sh'), /--dependency-verification=strict/);

  // Library files only: no compiled output, and not Gradle itself, which nothing would check again.
  // The lists must be the same, or GitHub never finds what was saved.
  for (const { paths } of [restore, save])
    assert.deepEqual(paths, [
      '~/.gradle/caches/modules-2/*',
      '!~/.gradle/caches/modules-2/*.lock',
      '!~/.gradle/caches/modules-2/gc.properties',
    ]);

  restore.has("if: steps.scope.outputs.mode == 'full'");
  restore.has('id: gradle-downloads');
  restore.has(
    "  key: alibi-gradle-v1-${{ hashFiles('android/gradle/dependency-locks/*.lockfile', 'android/gradle/verification-metadata.xml') }}",
  );
  restore.has('  restore-keys: alibi-gradle-v1-'); // after a lock change, only what is new is fetched
  save.has(
    "if: steps.scope.outputs.mode == 'full' && github.ref == 'refs/heads/main' && steps.gradle-downloads.outputs.cache-hit != 'true'",
  );
  save.has('  key: ${{ steps.gradle-downloads.outputs.cache-primary-key }}');
});

test('native CI validates the committed Gradle wrapper before invoking it', () => {
  const workflow = read('.github/workflows/android-native.yml');
  const digest = crypto
    .createHash('sha256')
    .update(fs.readFileSync(path.join(root, 'android/gradle/wrapper/gradle-wrapper.jar')))
    .digest('hex');
  assert.ok(workflow.includes(digest));
  assert.ok(workflow.indexOf(digest) < workflow.indexOf('./gradlew'));
  assert.match(
    read('android/gradle/wrapper/gradle-wrapper.properties'),
    /distributionSha256Sum=[0-9a-f]{64}/,
  );
});

test('native smoke uses actual instrumentation and fails instead of falling back to browser simulation', () => {
  const smoke = read('tools/run-android-smoke.sh');
  assert.match(smoke, /:app:connectedDebugAndroidTest/);
  assert.doesNotMatch(smoke, /(?:^|\s)connectedDebugAndroidTest(?:\s|$)/);
  assert.match(smoke, /airplane_mode_on/);
  assert.match(smoke, /svc wifi disable/);
  assert.match(smoke, /dumpsys webviewupdate/);
  assert.match(smoke, /nativeHostBootsAndNavigatesOffline/);
  assert.doesNotMatch(smoke, /browser_android_payload|playwright|continue-on-error/);
});

test(
  'Gradle wrapper is executable on Unix checkouts',
  { skip: process.platform === 'win32' },
  () => {
    assert.notEqual(fs.statSync(path.join(root, 'android/gradlew')).mode & 0o111, 0);
  },
);

test('installed-package smoke keeps the audited digest through Gradle and checks on-device bytes', () => {
  const smoke = read('tools/run-android-smoke.sh');
  const java = read(
    'android/app/src/androidTest/java/example/unapproved/alibi/preview/NativeOfflineSmokeTest.java',
  );
  assert.match(
    smoke,
    /EXPECTED_APK_SHA256="\$\(python tools\/android-smoke-evidence\.py prepare\)"/,
  );
  assert.match(
    smoke,
    /-Pandroid\.testInstrumentationRunnerArguments\.alibiExpectedApkSha256=\$EXPECTED_APK_SHA256/,
  );
  assert.match(smoke, /record --expected-sha "\$EXPECTED_APK_SHA256"/);
  assert.ok(smoke.indexOf('rm -rf') < smoke.indexOf('connectedDebugAndroidTest'));
  assert.match(java, /getArguments\(\)\.getString\("alibiExpectedApkSha256"\)/);
  assert.equal((java.match(/verifyInstalledApk\(expected\);/g) || []).length, 2);
  assert.match(java, /ApkIdentity\.verify\(new File\(installed\.sourceDir\), expected\)/);
});

test('native CI preserves the exact generated inputs and dependency failure report', () => {
  const workflow = read('.github/workflows/android-native.yml');
  assert.match(workflow, /android-generated-inputs\.test\.cjs/);
  assert.match(workflow, /test_android_smoke_evidence\.py/);
  assert.match(workflow, /test_android_apk_identity\.py/);
  assert.match(workflow, /android\/build\/reports\/dependency-verification/);
  assert.match(workflow, /android\/capacitor-cordova-android-plugins\/build\.gradle/);
});
