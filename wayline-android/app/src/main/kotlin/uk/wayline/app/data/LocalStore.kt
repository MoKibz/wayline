package uk.wayline.app.data

import android.content.Context
import android.provider.Settings
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import uk.wayline.app.domain.ActiveTripState
import uk.wayline.app.domain.PlaceItem
import uk.wayline.app.domain.RecentTripModel
import uk.wayline.app.domain.RouteFilter
import uk.wayline.app.domain.SavedPlaceModel
import uk.wayline.app.domain.SavedSlot
import uk.wayline.app.domain.ThemeMode
import uk.wayline.app.domain.TransitEngine

class LocalStore(private val context: Context) {
  private val prefs = context.getSharedPreferences("wayline_store_v1", Context.MODE_PRIVATE)
  private val json = Json { ignoreUnknownKeys = true }

  fun loadTheme(): ThemeMode =
    runCatching { ThemeMode.valueOf(prefs.getString("theme", ThemeMode.SYSTEM.name)!!) }
      .getOrDefault(ThemeMode.SYSTEM)

  fun saveTheme(mode: ThemeMode) {
    prefs.edit().putString("theme", mode.name).apply()
  }

  fun loadIs3D(): Boolean = prefs.getBoolean("is_3d", true)

  fun saveIs3D(enabled: Boolean) {
    prefs.edit().putBoolean("is_3d", enabled).apply()
  }

  fun loadDefaultFilter(): RouteFilter =
    runCatching { RouteFilter.valueOf(prefs.getString("default_filter", RouteFilter.FASTEST.name)!!) }
      .getOrDefault(RouteFilter.FASTEST)

  fun saveDefaultFilter(filter: RouteFilter) {
    prefs.edit().putString("default_filter", filter.name).apply()
  }

  fun loadReducedMotion(): Boolean {
    if (prefs.contains("reduced_motion")) {
      return prefs.getBoolean("reduced_motion", false)
    }
    val osScale = runCatching {
      Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f)
    }.getOrDefault(1f)
    return osScale == 0f
  }

  fun saveReducedMotion(enabled: Boolean) {
    prefs.edit().putBoolean("reduced_motion", enabled).apply()
  }

  fun loadSavedPlaces(): List<SavedPlaceModel> {
    val raw = prefs.getString("saved_places", null) ?: return emptyList()
    return runCatching { json.decodeFromString<List<SavedPlaceModel>>(raw) }.getOrDefault(emptyList())
  }

  fun upsertSavedPlace(slot: SavedSlot, place: PlaceItem, customLabel: String? = null): List<SavedPlaceModel> {
    val current = loadSavedPlaces().filterNot { slot != SavedSlot.CUSTOM && it.slot == slot }
    val item = SavedPlaceModel(
      id = "${slot.name}-${System.currentTimeMillis()}",
      slot = slot,
      label = customLabel?.takeIf { it.isNotBlank() } ?: if (slot == SavedSlot.CUSTOM) place.name else slot.title,
      place = place.copy(isGps = false)
    )
    val updated = listOf(item) + current
    prefs.edit().putString("saved_places", json.encodeToString(updated)).apply()
    return updated
  }

  fun removeSavedPlace(id: String): List<SavedPlaceModel> {
    val updated = loadSavedPlaces().filterNot { it.id == id }
    prefs.edit().putString("saved_places", json.encodeToString(updated)).apply()
    return updated
  }

  fun loadRecentTrips(): List<RecentTripModel> {
    val raw = prefs.getString("recent_trips", null) ?: return emptyList()
    return runCatching { json.decodeFromString<List<RecentTripModel>>(raw) }.getOrDefault(emptyList())
  }

  fun recordTrip(trip: RecentTripModel): List<RecentTripModel> {
    val sanitizedOrigin = if (trip.origin.isGps) trip.origin.copy(id = "gps", point = null) else trip.origin
    val current = loadRecentTrips().filterNot {
      it.destination.name.equals(trip.destination.name, ignoreCase = true)
    }
    val updated = (listOf(trip.copy(origin = sanitizedOrigin)) + current).take(12)
    prefs.edit().putString("recent_trips", json.encodeToString(updated)).apply()
    return updated
  }

  fun removeRecentTrip(id: String): List<RecentTripModel> {
    val updated = loadRecentTrips().filterNot { it.id == id }
    prefs.edit().putString("recent_trips", json.encodeToString(updated)).apply()
    return updated
  }

  fun saveActiveTrip(trip: ActiveTripState?) {
    if (trip == null) {
      prefs.edit().remove("active_trip").apply()
      return
    }
    // Strip raw live GPS coordinates before writing to disk (privacy minimization)
    val sanitized = trip.copy(
      liveGps = null,
      snappedPoint = null,
      travelledLegPath = emptyList()
    )
    runCatching {
      prefs.edit().putString("active_trip", json.encodeToString(sanitized)).apply()
    }
  }

  fun loadActiveTrip(nowMs: Long = System.currentTimeMillis()): ActiveTripState? {
    val raw = prefs.getString("active_trip", null) ?: return null
    val parsed = runCatching { json.decodeFromString<ActiveTripState>(raw) }.getOrNull() ?: return null
    if (!TransitEngine.isRestorableActiveTrip(parsed.startedAtMs, nowMs)) {
      prefs.edit().remove("active_trip").apply()
      return null
    }
    return parsed
  }

  fun loadRewardUnlockedZones(): Set<String> =
    prefs.getStringSet("reward_unlocked_zones", emptySet())?.toSet() ?: emptySet()

  fun saveRewardUnlockedZones(zoneIds: Set<String>) {
    prefs.edit().putStringSet("reward_unlocked_zones", zoneIds.toSet()).apply()
  }

  fun wipeAllUserData() {
    prefs.edit()
      .remove("saved_places")
      .remove("recent_trips")
      .remove("active_trip")
      .remove("reward_unlocked_zones")
      .apply()
  }
}
