import { CapacitorUpdater } from "@capgo/capacitor-updater";

const MANIFEST_URL =
  "https://raw.githubusercontent.com/josephat-rgb/simusalama/main/public/ota/manifest.json";
const CHECK_INTERVAL_MS = 10 * 60 * 1000;
const RELEASE_BASE =
  "https://github.com/josephat-rgb/simusalama/releases/download/";

type OtaManifest = {
  version: string;
  nativeVersion: string;
  url: string;
  checksum: string;
};

let checkInProgress = false;

function isVersion(value: unknown): value is string {
  return typeof value === "string" && /^\d+\.\d+\.\d+$/.test(value);
}

function compareVersions(left: string, right: string): number {
  const a = left.split(".").map(Number);
  const b = right.split(".").map(Number);
  for (let i = 0; i < 3; i += 1) {
    if (a[i] > b[i]) return 1;
    if (a[i] < b[i]) return -1;
  }
  return 0;
}

function validateManifest(value: unknown): OtaManifest | null {
  if (!value || typeof value !== "object") return null;
  const candidate = value as Partial<OtaManifest>;
  if (
    !isVersion(candidate.version) ||
    !isVersion(candidate.nativeVersion) ||
    typeof candidate.checksum !== "string" ||
    !/^[a-f0-9]{64}$/i.test(candidate.checksum)
  ) {
    return null;
  }

  const expectedUrl =
    RELEASE_BASE +
    "ota-" +
    candidate.version +
    "/simusalama-" +
    candidate.version +
    ".zip";

  if (candidate.url !== expectedUrl) return null;

  return candidate as OtaManifest;
}

async function readLatestManifest(): Promise<OtaManifest | null> {
  const cacheBuster = Math.floor(Date.now() / 60_000);
  const response = await fetch(MANIFEST_URL + "?v=" + cacheBuster, {
    method: "GET",
    cache: "no-store",
    headers: { Accept: "application/json" }
  });
  if (!response.ok) return null;
  return validateManifest(await response.json());
}

async function checkForNativeUpdate(): Promise<void> {
  if (checkInProgress || document.visibilityState !== "visible") return;
  checkInProgress = true;

  try {
    const manifest = await readLatestManifest();
    if (!manifest) return;

    const [current, builtin, next] = await Promise.all([
      CapacitorUpdater.current(),
      CapacitorUpdater.getBuiltinVersion(),
      CapacitorUpdater.getNextBundle()
    ]);

    // Never install a web bundle that requires a newer native APK.
    if (
      !isVersion(builtin.version) ||
      compareVersions(builtin.version, manifest.nativeVersion) < 0
    ) {
      return;
    }

    const currentVersion =
      current.bundle.version === "builtin"
        ? builtin.version
        : current.bundle.version;

    if (
      !isVersion(currentVersion) ||
      compareVersions(manifest.version, currentVersion) <= 0
    ) {
      return;
    }

    if (next && isVersion(next.version) && compareVersions(next.version, manifest.version) >= 0) {
      return;
    }

    const stored = await CapacitorUpdater.list({ raw: true });
    const existing = stored.bundles.find(
      (bundle) =>
        bundle.version === manifest.version &&
        (bundle.status === "success" || bundle.status === "pending")
    );

    const downloading = stored.bundles.some(
      (bundle) =>
        bundle.version === manifest.version && bundle.status === "downloading"
    );
    if (downloading) return;

    const failed = stored.bundles.filter(
      (bundle) => bundle.version === manifest.version && bundle.status === "error"
    );
    await Promise.all(failed.map((bundle) => CapacitorUpdater.delete({ id: bundle.id })));

    const bundle =
      existing ??
      (await CapacitorUpdater.download({
        url: manifest.url,
        version: manifest.version,
        checksum: manifest.checksum
      }));

    await CapacitorUpdater.next({ id: bundle.id });
    console.info("SimuSalama OTA update downloaded and queued:", manifest.version);
  } catch (error) {
    // An offline device keeps running its last known-good bundle.
    console.warn("SimuSalama OTA check did not complete:", error);
  } finally {
    checkInProgress = false;
  }
}

export function startNativeOtaUpdateChecks(): void {
  void checkForNativeUpdate();

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      void checkForNativeUpdate();
    }
  });

  window.setInterval(() => {
    if (document.visibilityState === "visible") {
      void checkForNativeUpdate();
    }
  }, CHECK_INTERVAL_MS);
}
