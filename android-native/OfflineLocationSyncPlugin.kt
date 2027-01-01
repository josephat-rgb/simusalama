package tz.simusalama.app

import android.content.Context
import android.app.admin.DevicePolicyManager
import android.content.ComponentName
import android.location.LocationManager
import android.os.Build
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import androidx.work.Constraints
import androidx.work.ExistingWorkPolicy
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.util.concurrent.TimeUnit

private const val PROJECT_ID = "lostlink-e7f81"
private const val FIREBASE_API_KEY = "AIzaSyCKa6VmKV3X5n16Gt8ChokuHlSd1FX4RC4"
private const val PREFS = "simusalama_offline_sync"
private const val WORK_NAME = "simusalama-offline-gps-upload"

private fun securePrefs(context: Context) = EncryptedSharedPreferences.create(
    context, PREFS,
    MasterKey.Builder(context).setKeyScheme(MasterKey.KeyScheme.AES256_GCM).build(),
    EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
    EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
)

@CapacitorPlugin(name = "OfflineLocationSync")
class OfflineLocationSyncPlugin : Plugin() {
    // Reports the real Android Device Owner state. Device Admin activation is
    // deliberately not treated as Device Owner provisioning.
    @PluginMethod
    fun getDeviceManagementStatus(call: PluginCall) {
        try {
            val dpm = context.getSystemService(Context.DEVICE_POLICY_SERVICE) as DevicePolicyManager
            val isOwner = dpm.isDeviceOwnerApp(context.packageName)
            val locationManager = context.getSystemService(Context.LOCATION_SERVICE) as LocationManager
            val locationEnabled = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                locationManager.isLocationEnabled
            } else {
                @Suppress("DEPRECATION")
                android.provider.Settings.Secure.getInt(context.contentResolver, android.provider.Settings.Secure.LOCATION_MODE, 0) != 0
            }
            call.resolve(JSObject()
                .put("isDeviceOwner", isOwner)
                .put("locationEnabled", locationEnabled)
                .put("supportedRemoteLocationControl", isOwner && Build.VERSION.SDK_INT >= Build.VERSION_CODES.R)
                .put("androidSdk", Build.VERSION.SDK_INT)
                .put("packageName", context.packageName))
        } catch (e: Exception) {
            call.reject("Could not inspect Android device-owner status", e)
        }
    }

    // Android only permits a Device Owner to change the system location switch.
    @PluginMethod
    fun setLocationEnabled(call: PluginCall) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) {
            call.reject("Remote system location control requires Android 11 or later")
            return
        }
        try {
            val dpm = context.getSystemService(Context.DEVICE_POLICY_SERVICE) as DevicePolicyManager
            if (!dpm.isDeviceOwnerApp(context.packageName)) {
                call.reject("SimuSalama is not provisioned as Device Owner on this phone")
                return
            }
            val enabled = call.getBoolean("enabled")
            if (enabled == null) {
                call.reject("enabled is required")
                return
            }
            dpm.setLocationEnabled(ComponentName(context, SimuSalamaDeviceAdminReceiver::class.java), enabled)
            // Verify the actual system switch after Android processes the request.
            val locationManager = context.getSystemService(Context.LOCATION_SERVICE) as LocationManager
            val actualEnabled = locationManager.isLocationEnabled
            call.resolve(JSObject()
                .put("isDeviceOwner", dpm.isDeviceOwnerApp(context.packageName))
                .put("requestedLocationEnabled", enabled)
                .put("locationEnabled", actualEnabled)
                .put("verified", actualEnabled == enabled)
                .put("androidSdk", Build.VERSION.SDK_INT))
        } catch (e: Exception) {
            call.reject("Android rejected the remote location setting change", e)
        }
    }
    @PluginMethod
    fun setAuth(call: PluginCall) {
        val token = call.getString("refreshToken")?.trim()
        if (token.isNullOrEmpty()) {
            call.reject("Firebase refresh token is missing")
            return
        }
        securePrefs(context).edit()
            .putString("refresh_token", token).apply()
        call.resolve()
        OfflineLocationSyncWorker.enqueue(context)
    }

    @PluginMethod
    fun clearAuth(call: PluginCall) {
        // Keep queued records encrypted/on-device, but never let a signed-out
        // account continue uploading them with a stale Firebase refresh token.
        securePrefs(context).edit().remove("refresh_token").apply()
        call.resolve()
    }

    @PluginMethod
    fun enqueue(call: PluginCall) {
        val record = call.getObject("record")
        if (record == null) {
            call.reject("Offline GPS record is missing")
            return
        }
        try {
            val db = QueueDb(context).writableDatabase
            db.execSQL(
                "INSERT OR REPLACE INTO locations(id,payload) VALUES(?,?)",
                arrayOf(record.getString("id"), record.toString())
            )
            db.close()
            call.resolve(JSObject().put("queued", true))
            OfflineLocationSyncWorker.enqueue(context)
        } catch (e: Exception) {
            call.reject("Could not persist native offline GPS record", e)
        }
    }
}

private class QueueDb(context: Context) : SQLiteOpenHelper(context, "simusalama_native_location_queue.db", null, 1) {
    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL("CREATE TABLE locations(id TEXT PRIMARY KEY NOT NULL, payload TEXT NOT NULL)")
    }
    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {}
}

class OfflineLocationSyncWorker(private val appContext: Context, params: WorkerParameters) : Worker(appContext, params) {
    companion object {
        fun enqueue(context: Context) {
            val constraints = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()
            val request = OneTimeWorkRequestBuilder<OfflineLocationSyncWorker>()
                .setConstraints(constraints).setBackoffCriteria(androidx.work.BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS).build()
            WorkManager.getInstance(context).enqueueUniqueWork(WORK_NAME, ExistingWorkPolicy.KEEP, request)
            val periodic = PeriodicWorkRequestBuilder<OfflineLocationSyncWorker>(15, TimeUnit.MINUTES)
                .setConstraints(constraints).build()
            WorkManager.getInstance(context).enqueueUniquePeriodicWork(
                "simusalama-offline-gps-recovery", ExistingPeriodicWorkPolicy.KEEP, periodic
            )
        }
    }

    override fun doWork(): androidx.work.ListenableWorker.Result {
        val prefs = securePrefs(appContext)
        var refreshToken = prefs.getString("refresh_token", null) ?: return androidx.work.ListenableWorker.Result.success()
        val queue = QueueDb(appContext)
        try {
            var token = refresh(refreshToken) ?: return androidx.work.ListenableWorker.Result.retry()
            val newRefresh = token.second
            if (!newRefresh.isNullOrBlank()) {
                refreshToken = newRefresh
                prefs.edit().putString("refresh_token", refreshToken).apply()
            }
            val db = queue.readableDatabase
            val cursor = db.rawQuery("SELECT id,payload FROM locations ORDER BY rowid ASC LIMIT 100", null)
            val items = mutableListOf<Pair<String, JSONObject>>()
            while (cursor.moveToNext()) items.add(cursor.getString(0) to JSONObject(cursor.getString(1)))
            cursor.close()
            db.close()

            for ((id, item) in items) {
                val phoneId = item.optString("phoneId")
                val deviceId = item.optString("trackingDeviceId")
                val imei = item.optString("imei")
                if (phoneId.isBlank() || deviceId.isBlank() || imei.isBlank()) {
                    delete(id); continue
                }
                var phone = fetchPhone("phones", phoneId, token.first)
                if (phone == null) phone = fetchPhone("lostPhones", phoneId, token.first)
                if (phone == null) { delete(id); continue }
                val fields = phone.optJSONObject("fields")
                if (fields == null) { delete(id); continue }
                if (fieldString(fields, "trackingConsent") != "granted" ||
                    fieldString(fields, "trackingStatus") != "active" ||
                    fieldString(fields, "trackingDeviceId") != deviceId ||
                    fieldString(fields, "trackingConsentDeviceId") != deviceId ||
                    fieldString(fields, "imei") != imei) {
                    delete(id); continue
                }
                val userId = fieldString(fields, "userId")
                val ownerId = fieldString(fields, "ownerId")
                if (userId != item.optString("userId") || ownerId != item.optString("ownerId")) {
                    delete(id); continue
                }
                val body = JSONObject().put("fields", JSONObject()
                    .put("phoneId", str(phoneId)).put("imei", str(imei))
                    .put("userId", str(userId)).put("ownerId", str(ownerId))
                    .put("latitude", num(item.optDouble("latitude")))
                    .put("longitude", num(item.optDouble("longitude")))
                    .put("locationText", str(item.optString("locationText")))
                    .put("battery", if (item.isNull("battery")) JSONObject().put("nullValue", JSONObject.NULL) else num(item.optDouble("battery")) )
                    .put("accuracy", num(item.optDouble("accuracy")))
                    .put("source", str("android-background-gps"))
                    .put("status", str("received"))
                    .put("capturedAt", JSONObject().put("timestampValue", java.time.Instant.ofEpochMilli(item.optLong("capturedAt")).toString()))
                    .put("createdAt", JSONObject().put("timestampValue", java.time.Instant.now().toString()))
                    .put("trackingDeviceId", str(deviceId))
                    .put("trackingConsent", str("granted"))
                    .put("trackingConsentDeviceId", str(deviceId))
                    .put("trackingStatus", str("active")))
                val response = request(
                    "PATCH",
                    "https://firestore.googleapis.com/v1/projects/$PROJECT_ID/databases/(default)/documents/locationHistory/${enc(id)}?key=$FIREBASE_API_KEY",
                    token.first, body.toString()
                )
                when {
                    response.first in 200..299 -> delete(id)
                    // A permission/configuration failure is not an acknowledgement.
                    // Keep the durable queue intact and retry after auth/rules recover.
                    response.first in 400..599 -> return androidx.work.ListenableWorker.Result.retry()
                    response.first == 0 -> return androidx.work.ListenableWorker.Result.retry()
                    else -> return androidx.work.ListenableWorker.Result.retry()
                }
            }
            val remainingDb = queue.readableDatabase
            val remainingCursor = remainingDb.rawQuery("SELECT COUNT(*) FROM locations", null)
            val remainingCount = if (remainingCursor.moveToFirst()) remainingCursor.getInt(0) else 0
            remainingCursor.close()
            remainingDb.close()
            return if (remainingCount > 0) androidx.work.ListenableWorker.Result.retry() else androidx.work.ListenableWorker.Result.success()
        } catch (_: Exception) {
            return androidx.work.ListenableWorker.Result.retry()
        } finally {
            queue.close()
        }
    }

    private fun refresh(refreshToken: String): Pair<String, String?>? {
        val body = "grant_type=refresh_token&refresh_token=" + enc(refreshToken)
        val result = request("POST", "https://securetoken.googleapis.com/v1/token?key=$FIREBASE_API_KEY", null, body, "application/x-www-form-urlencoded")
        if (result.first !in 200..299) return null
        val json = JSONObject(result.second)
        return (json.optString("id_token").takeIf { it.isNotBlank() } ?: return null) to json.optString("refresh_token")
    }

    private fun fetchPhone(collection: String, id: String, token: String): JSONObject? {
        val result = request("GET", "https://firestore.googleapis.com/v1/projects/$PROJECT_ID/databases/(default)/documents/$collection/${enc(id)}?key=$FIREBASE_API_KEY", token, null)
        if (result.first == 404) return null
        if (result.first !in 200..299) throw IllegalStateException("Phone validation HTTP ${result.first}")
        return JSONObject(result.second)
    }

    private fun request(method: String, url: String, bearer: String?, body: String?, contentType: String = "application/json"): Pair<Int, String> {
        val connection = URL(url).openConnection() as HttpURLConnection
        connection.requestMethod = method
        connection.connectTimeout = 15000
        connection.readTimeout = 20000
        connection.setRequestProperty("Content-Type", contentType)
        if (bearer != null) connection.setRequestProperty("Authorization", "Bearer $bearer")
        if (body != null) {
            connection.doOutput = true
            connection.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
        }
        val code = connection.responseCode
        val stream = if (code in 200..299) connection.inputStream else connection.errorStream
        val response = stream?.bufferedReader()?.use { it.readText() } ?: ""
        connection.disconnect()
        return code to response
    }

    private fun fieldString(fields: JSONObject, name: String): String =
        fields.optJSONObject(name)?.optString("stringValue", "") ?: ""
    private fun str(value: String) = JSONObject().put("stringValue", value)
    private fun num(value: Double) = JSONObject().put("doubleValue", value)
    private fun enc(value: String) = URLEncoder.encode(value, "UTF-8")
    private fun delete(id: String) {
        val db = QueueDb(appContext).writableDatabase
        db.delete("locations", "id=?", arrayOf(id))
        db.close()
    }
}
