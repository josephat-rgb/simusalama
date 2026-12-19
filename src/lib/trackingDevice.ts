const TRACKING_DEVICE_KEY = "SIMU_YANGU_TRACKING_DEVICE_ID";

export function getTrackingDeviceId(): string {
  let deviceId = localStorage.getItem(TRACKING_DEVICE_KEY);
  if (!deviceId) {
    deviceId = crypto.randomUUID();
    localStorage.setItem(TRACKING_DEVICE_KEY, deviceId);
  }
  return deviceId;
}
