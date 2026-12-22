const APP_ID = "tz.simusalama.app";
const RELEASE_ASSET_PREFIX =
  "https://github.com/josephat-rgb/simusalama/releases/download/";

function isSemver(value) {
  return typeof value === "string" && /^\d+\.\d+\.\d+$/.test(value);
}

function compareSemver(left, right) {
  const a = left.split(".").map(Number);
  const b = right.split(".").map(Number);
  for (let i = 0; i < 3; i += 1) {
    if (a[i] > b[i]) return 1;
    if (a[i] < b[i]) return -1;
  }
  return 0;
}

export default function handler(req, res) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate");
  res.setHeader("X-Content-Type-Options", "nosniff");

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed" });
  }

  const body = req.body && typeof req.body === "object" ? req.body : {};
  if (body.app_id !== APP_ID || body.platform !== "android" || body.is_prod === false) {
    return res.status(200).json({});
  }

  const release = process.env.SIMUSALAMA_OTA_MANIFEST;
  if (!release) {
    return res.status(200).json({});
  }

  let manifest;
  try {
    manifest = JSON.parse(release);
  } catch {
    return res.status(503).json({ error: "Update metadata is temporarily unavailable" });
  }

  if (
    !isSemver(manifest.version) ||
    typeof manifest.url !== "string" ||
    !manifest.url.startsWith(RELEASE_ASSET_PREFIX) ||
    !manifest.url.endsWith(".zip") ||
    typeof manifest.checksum !== "string" ||
    !/^[a-f0-9]{64}$/i.test(manifest.checksum)
  ) {
    return res.status(503).json({ error: "Update metadata failed validation" });
  }

  const installedVersion = body.version_name;
  if (isSemver(installedVersion) && compareSemver(installedVersion, manifest.version) >= 0) {
    return res.status(200).json({});
  }

  return res.status(200).json({
    version: manifest.version,
    url: manifest.url,
    checksum: manifest.checksum
  });
}
