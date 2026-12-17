"""Service-worker diagnostics shared by the browser-origin acceptance runner.

This module is deliberately dependency-free so its snapshot formatting and
classification can be unit tested without Chromium or Playwright.
"""
from __future__ import annotations

import json
from typing import Any

UNSUPPORTED = "unsupported"
NO_REGISTRATION = "no-registration"
INSTALLING_ONLY = "installing-only"
WAITING_ONLY = "waiting-only"
ACTIVATING = "activating"
INACTIVE_REGISTRATION = "inactive-registration"
CLAIM_GAP = "claim-gap"
SCOPE_MISMATCH = "scope-mismatch"
MISSING_SHELL_CACHE = "missing-shell-cache"
CONTROLLED = "controlled"

SHELL_CACHE_PREFIX = "alibi-shell-"

# Superset of the older offline debug dump: the worker's registration state,
# cache keys, whether the served worker matches the page build, and diagnostics.
SW_SNAPSHOT_JS = r"""async () => {
  const supported = 'serviceWorker' in navigator;
  let registrations = [];
  let registrationError = null;
  if (supported) {
    try {
      registrations = (await navigator.serviceWorker.getRegistrations()).map((r) => ({
        scope: r.scope,
        active: r.active?.state ?? null,
        installing: r.installing?.state ?? null,
        waiting: r.waiting?.state ?? null,
      }));
    } catch (error) {
      registrationError = String(error?.message || error);
    }
  }
  let cacheKeys = [];
  try {
    cacheKeys = await caches.keys();
  } catch {}
  let swBuild = null;
  let swError = null;
  const controller = new AbortController();
  const bounded = async (promise) => {
    let timer;
    try {
      return await Promise.race([
        promise,
        new Promise((_, reject) => {
          timer = setTimeout(() => {
            controller.abort();
            reject(Error('diagnostic timeout'));
          }, 4000);
        }),
      ]);
    } finally {
      clearTimeout(timer);
    }
  };
  try {
    const swUrl = registrations.length
      ? new URL('sw.js', registrations[0].scope).href
      : new URL('sw.js', location.href).href;
    const response = await bounded(
      fetch(swUrl, {cache: 'no-store', signal: controller.signal}),
    );
    if (response.ok) {
      const text = await bounded(response.text());
      const match = /(?:const h|BUILD)="([a-f0-9]{12})"/.exec(text);
      swBuild = match ? match[1] : null;
    } else {
      swError = 'HTTP ' + response.status;
    }
  } catch (error) {
    swError = String(error?.message || error);
  } finally {
    controller.abort();
  }
  const appBuild = globalThis.ALIBI_CONFIG?.build ?? null;
  const status = globalThis.AlibiDiagnostics?.getStatus?.() ?? null;
  return {
    supported,
    controller: Boolean(supported && navigator.serviceWorker.controller),
    href: location.href,
    registrations,
    registrationError,
    caches: cacheKeys,
    appBuild,
    swBuild,
    swBuildMatches: Boolean(appBuild && swBuild && appBuild === swBuild),
    swError,
    status,
    offlineReady: status?.offlineReady ?? null,
    toast: document.querySelector('#toasts')?.innerText ?? '',
  };
}"""


def classify_sw_snapshot(snapshot: dict[str, Any]) -> str:
    """Classify a snapshot to separate install, scope, activation and claim issues."""
    if not snapshot.get("supported"):
        return UNSUPPORTED
    registrations = snapshot.get("registrations") or []
    if not registrations:
        return NO_REGISTRATION
    active = [registration for registration in registrations if registration.get("active")]
    if not active:
        if any(registration.get("installing") for registration in registrations):
            return INSTALLING_ONLY
        if any(registration.get("waiting") for registration in registrations):
            return WAITING_ONLY
        return INACTIVE_REGISTRATION
    if snapshot.get("controller"):
        return CONTROLLED
    if all(registration.get("active") == "activating" for registration in active):
        return ACTIVATING
    href = str(snapshot.get("href") or "")
    matching = [
        registration
        for registration in active
        if registration.get("scope")
        and href.startswith(str(registration.get("scope")))
    ]
    if not matching:
        return SCOPE_MISMATCH
    caches = [str(key) for key in snapshot.get("caches") or []]
    if not any(key.startswith(SHELL_CACHE_PREFIX) for key in caches):
        return MISSING_SHELL_CACHE
    return CLAIM_GAP


def format_sw_snapshot(snapshot: dict[str, Any]) -> str:
    """Render one snapshot with its classification and all diagnostic fields."""
    classification = classify_sw_snapshot(snapshot)
    registrations = [
        "scope={scope} active={active} installing={installing} waiting={waiting}".format(
            scope=registration.get("scope"),
            active=registration.get("active"),
            installing=registration.get("installing"),
            waiting=registration.get("waiting"),
        )
        for registration in snapshot.get("registrations") or []
    ]
    return (
        f"SW snapshot: classification={classification} "
        f"supported={snapshot.get('supported')} "
        f"controller={snapshot.get('controller')} "
        f"offlineReady={snapshot.get('offlineReady')} "
        f"href={snapshot.get('href')} "
        f"registrations=[{'; '.join(registrations) or 'none'}] "
        f"caches={json.dumps(snapshot.get('caches') or [], ensure_ascii=False)} "
        f"appBuild={snapshot.get('appBuild')} "
        f"swBuild={snapshot.get('swBuild')} "
        f"swBuildMatches={snapshot.get('swBuildMatches')} "
        f"registrationError={snapshot.get('registrationError')} "
        f"swError={snapshot.get('swError')} "
        f"status={json.dumps(snapshot.get('status'), ensure_ascii=False, sort_keys=True)} "
        f"toast={json.dumps(snapshot.get('toast'), ensure_ascii=False)}"
    )
