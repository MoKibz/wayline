package uk.wayline.app.data

import java.net.URLEncoder
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import uk.wayline.app.BuildConfig
import uk.wayline.app.domain.ArrivalItem
import uk.wayline.app.domain.DepartureMode
import uk.wayline.app.domain.DisruptionAlert
import uk.wayline.app.domain.GeoPoint
import uk.wayline.app.domain.JourneyFare
import uk.wayline.app.domain.JourneyLegModel
import uk.wayline.app.domain.JourneyModel
import uk.wayline.app.domain.LineStatusItem
import uk.wayline.app.domain.NearbyStopModel
import uk.wayline.app.domain.PlaceItem
import uk.wayline.app.domain.ReplacementStop
import uk.wayline.app.domain.RewardLiveConfig
import uk.wayline.app.domain.RouteFilter
import uk.wayline.app.domain.StopBoardModel
import uk.wayline.app.domain.StopHealth
import uk.wayline.app.domain.StopNode
import uk.wayline.app.domain.TransitEngine
import uk.wayline.app.domain.TransportMode
import uk.wayline.app.domain.WalkTurnDirection
import uk.wayline.app.domain.WalkTurnStep

sealed interface PlanOutcome {
  data class Success(
    val recommended: JourneyModel,
    val alternatives: List<JourneyModel>
  ) : PlanOutcome

  data class Disambiguation(
    val originChoices: List<PlaceItem>,
    val destinationChoices: List<PlaceItem>
  ) : PlanOutcome

  data class Empty(val reason: String) : PlanOutcome
  data class Error(val message: String) : PlanOutcome
}

/**
 * Wayline Gateway Client — routes all Android transport queries through the
 * Wayline Backend Gateway (`/api/` endpoints) so `TFL_API_KEY` stays strictly server-side
 * and Android shares the exact scoring, closure-detection, fare, and search engine with Web.
 */
class TflRepository(
  private val baseUrl: String = BuildConfig.WAYLINE_API_BASE_URL
) {
  private val client = OkHttpClient.Builder()
    .connectTimeout(8, TimeUnit.SECONDS)
    .readTimeout(12, TimeUnit.SECONDS)
    .callTimeout(16, TimeUnit.SECONDS)
    .build()

  private val json = Json { ignoreUnknownKeys = true }
  private val jsonMediaType = "application/json; charset=utf-8".toMediaType()

  private data class CacheEntry(val body: String, val expiresAtMs: Long)
  private val cache = ConcurrentHashMap<String, CacheEntry>()
  private val inflight = ConcurrentHashMap<String, CompletableDeferred<Result<String>>>()

  private val hubRegex = Regex("^HUB[A-Z0-9]{2,12}$", RegexOption.IGNORE_CASE)

  private fun encode(s: String): String =
    URLEncoder.encode(s, Charsets.UTF_8.name()).replace("+", "%20")

  private fun apiUrl(pathWithQuery: String): String =
    "${baseUrl.trimEnd('/')}/${pathWithQuery.trimStart('/')}"

  private suspend fun getCachedJson(
    url: String,
    ttlSeconds: Int
  ): Result<String> = withContext(Dispatchers.IO) {
    val now = System.currentTimeMillis()
    cache[url]?.let { entry ->
      if (entry.expiresAtMs > now) return@withContext Result.success(entry.body)
    }

    val existing = inflight[url]
    if (existing != null) return@withContext existing.await()

    val deferred = CompletableDeferred<Result<String>>()
    val prev = inflight.putIfAbsent(url, deferred)
    if (prev != null) return@withContext prev.await()

    try {
      val result = runCatching {
        val req = Request.Builder()
          .url(url)
          .header("Accept", "application/json")
          .header("User-Agent", "WaylineAndroid/2.0")
          .build()

        executeJsonCall(req, cacheKey = url, ttlSeconds = ttlSeconds)
      }
      deferred.complete(result)
      result
    } finally {
      inflight.remove(url)
    }
  }

  private suspend fun postJson(
    url: String,
    payload: String,
    cacheKey: String? = null,
    ttlSeconds: Int = 0
  ): Result<String> = withContext(Dispatchers.IO) {
    val now = System.currentTimeMillis()
    if (cacheKey != null && ttlSeconds > 0) {
      cache[cacheKey]?.let { entry ->
        if (entry.expiresAtMs > now) return@withContext Result.success(entry.body)
      }
    }

    runCatching {
      val req = Request.Builder()
        .url(url)
        .post(payload.toRequestBody(jsonMediaType))
        .header("Accept", "application/json")
        .header("Content-Type", "application/json")
        .header("User-Agent", "WaylineAndroid/2.0")
        .build()

      executeJsonCall(req, cacheKey = cacheKey, ttlSeconds = ttlSeconds)
    }
  }

  private fun executeJsonCall(req: Request, cacheKey: String?, ttlSeconds: Int): String {
    client.newCall(req).execute().use { resp ->
      val code = resp.code
      val text = resp.body?.string().orEmpty()
      val trimmed = text.trim()

      if (code == 429) error("Wayline busy · retry shortly")
      if (!resp.isSuccessful) {
        val serverMsg = runCatching {
          json.parseToJsonElement(trimmed).jsonObject["error"]?.jsonPrimitive?.content
        }.getOrNull()
        error(serverMsg ?: "Transport service unavailable ($code)")
      }
      if (trimmed.isEmpty() || (!trimmed.startsWith("{") && !trimmed.startsWith("["))) {
        error("Invalid transport response")
      }
      if (cacheKey != null && ttlSeconds > 0) {
        if (cache.size > 250) cache.clear()
        cache[cacheKey] = CacheEntry(trimmed, System.currentTimeMillis() + ttlSeconds * 1000L)
      }
      return trimmed
    }
  }

  /**
   * Searches London stations, hubs, bus stops, postcodes, landmarks & street addresses via Wayline Gateway.
   */
  suspend fun searchPlaces(query: String): List<PlaceItem> {
    val q = query.trim().replace("’", "'")
    if (q.length < 2) return emptyList()

    val raw = getCachedJson(
      apiUrl("api/places/search?q=${encode(q)}"),
      ttlSeconds = 120
    ).getOrNull() ?: return emptyList()

    return runCatching {
      val matches = json.parseToJsonElement(raw).jsonObject["matches"] as? JsonArray ?: return emptyList()
      matches.mapNotNull { parseGatewayLocation(it.jsonObject) }.take(8)
    }.getOrDefault(emptyList())
  }

  /**
   * Plans, checks stop & line disruptions, verifies closed bus stop replacements, parses fares
   * & street-level walk turns via Wayline Gateway (`POST /api/journeys/plan`).
   */
  suspend fun planJourney(
    origin: PlaceItem,
    destination: PlaceItem,
    filter: RouteFilter,
    departureMode: DepartureMode = DepartureMode.NOW,
    scheduleDate: String? = null,
    scheduleTime: String? = null
  ): PlanOutcome {
    val bodyObj = buildJsonObject {
      put("origin", placeToGatewayJson(origin))
      put("destination", placeToGatewayJson(destination))
      put("preferences", filterToGatewayJson(filter, departureMode, scheduleDate, scheduleTime))
    }
    val payload = bodyObj.toString()
    val cacheKey = "plan:${origin.id}|${destination.id}|${filter.name}|${departureMode.name}|${scheduleDate.orEmpty()}|${scheduleTime.orEmpty()}"

    val rawRes = postJson(
      url = apiUrl("api/journeys/plan"),
      payload = payload,
      cacheKey = cacheKey,
      ttlSeconds = 20
    )
    if (rawRes.isFailure) {
      return PlanOutcome.Error(rawRes.exceptionOrNull()?.message ?: "Unable to reach Wayline")
    }

    val root = runCatching { json.parseToJsonElement(rawRes.getOrThrow()).jsonObject }
      .getOrElse { return PlanOutcome.Error("Malformed gateway response") }

    val status = root["status"]?.jsonPrimitive?.content.orEmpty()
    if (status == "disambiguation") {
      val dis = root["disambiguation"]?.jsonObject
      val origChoices = (dis?.get("originOptions") as? JsonArray)
        ?.mapNotNull { parseGatewayLocation(it.jsonObject) }
        .orEmpty()
      val destChoices = (dis?.get("destinationOptions") as? JsonArray)
        ?.mapNotNull { parseGatewayLocation(it.jsonObject) }
        .orEmpty()
      return PlanOutcome.Disambiguation(origChoices, destChoices)
    }

    if (status != "ok") {
      val msg = root["message"]?.jsonPrimitive?.content ?: "No routes available"
      return PlanOutcome.Empty(msg)
    }

    val recObj = root["recommended"]?.takeIf { it is JsonObject }?.jsonObject
      ?: return PlanOutcome.Empty(root["message"]?.jsonPrimitive?.content ?: "No matching routes")

    val recommended = parseGatewayJourney(recObj, isRecommended = true)
      ?: return PlanOutcome.Empty("Could not read recommended route")

    val alternatives = (root["alternatives"] as? JsonArray)
      ?.mapNotNull { (it as? JsonObject)?.let { obj -> parseGatewayJourney(obj, isRecommended = false) } }
      .orEmpty()

    return PlanOutcome.Success(recommended, alternatives)
  }

  /**
   * Fetches real-time arrivals for a boarding stop filtered to line & direction via Wayline Gateway.
   */
  suspend fun fetchArrivalsResult(
    stopId: String,
    lineId: String?,
    direction: String?,
    towards: String? = null
  ): Result<List<ArrivalItem>> {
    val q = buildList {
      if (!lineId.isNullOrBlank()) add("lineId=${encode(lineId)}")
      val cleanDir = direction?.lowercase()?.takeIf { it == "inbound" || it == "outbound" }
      if (cleanDir != null) add("direction=$cleanDir")
    }.joinToString("&")
    val path = "api/stops/${encode(stopId)}/arrivals" + if (q.isNotEmpty()) "?$q" else ""

    val res = getCachedJson(apiUrl(path), ttlSeconds = 15)
    if (res.isFailure) return Result.failure(res.exceptionOrNull() ?: Exception("Arrivals unavailable"))

    val parsed = runCatching {
      val arr = json.parseToJsonElement(res.getOrThrow()).jsonObject["arrivals"] as? JsonArray
        ?: return@runCatching emptyList()
      val items = arr.mapNotNull { elem ->
        val obj = elem.jsonObject
        val lId = obj["lineId"]?.jsonPrimitive?.content.orEmpty()
        val mode = TransitEngine.fromTflMode(obj["mode"]?.jsonPrimitive?.content, lId)
        val secs = obj["timeToStationSeconds"]?.jsonPrimitive?.intOrNull ?: return@mapNotNull null
        val lName = obj["lineName"]?.jsonPrimitive?.content ?: lId.ifBlank { mode.label }
        val dest = cleanStopTitle(
          obj["destinationName"]?.jsonPrimitive?.content
            ?: obj["towards"]?.jsonPrimitive?.content
            ?: lName
        )
        ArrivalItem(
          id = obj["id"]?.jsonPrimitive?.content ?: "$lId-$secs-$dest",
          lineName = lName,
          destination = dest,
          secondsToStation = secs.coerceAtLeast(0),
          platform = obj["platformName"]?.jsonPrimitive?.content,
          mode = mode,
          colorHex = TransitEngine.tflLineColorHex(lId, mode)
        )
      }
      val filteredByTowards = if (!towards.isNullOrBlank() && items.size > 3) {
        val token = towards.lowercase().split(" ", "/", ",").firstOrNull { it.length >= 4 }.orEmpty()
        items.filter { token.isNotBlank() && it.destination.lowercase().contains(token) }
          .ifEmpty { items }
      } else items
      filteredByTowards.sortedBy { it.secondsToStation }.take(5)
    }.getOrDefault(emptyList())

    return Result.success(parsed)
  }

  suspend fun fetchArrivals(
    stopId: String,
    lineId: String?,
    direction: String?
  ): List<ArrivalItem> = fetchArrivalsResult(stopId, lineId, direction).getOrDefault(emptyList())

  internal fun buildNearbyStopsPath(lat: Double, lon: Double, radius: Int): String =
    "api/stops/nearby?lat=${TransitEngine.formatCoord5(lat)}&lon=${TransitEngine.formatCoord5(lon)}&radius=$radius"

  /**
   * Fetches nearby London stations & bus stops around coordinates via Wayline Gateway (`GET /api/stops/nearby`).
   */
  suspend fun fetchNearbyStopsResult(lat: Double, lon: Double, radius: Int = 450): Result<List<NearbyStopModel>> {
    val path = buildNearbyStopsPath(lat, lon, radius)
    val res = getCachedJson(apiUrl(path), ttlSeconds = 60)
    if (res.isFailure) return Result.failure(res.exceptionOrNull() ?: Exception("Nearby stops unavailable"))

    val parsed = runCatching {
      val arr = json.parseToJsonElement(res.getOrThrow()).jsonObject["stops"] as? JsonArray
        ?: return@runCatching emptyList()
      arr.mapNotNull { elem ->
        val obj = elem.jsonObject
        val id = obj["id"]?.jsonPrimitive?.content ?: return@mapNotNull null
        val name = cleanStopTitle(obj["name"]?.jsonPrimitive?.content ?: return@mapNotNull null)
        val pt = parseCoords(obj["coordinates"] as? JsonObject) ?: return@mapNotNull null
        val modes = (obj["modes"] as? JsonArray)
          ?.map { TransitEngine.fromTflMode(it.jsonPrimitive.content) }
          ?.distinct()
          ?.filter { it.isTransit }
          .orEmpty()
        val lines = (obj["lines"] as? JsonArray)
          ?.mapNotNull { it.jsonPrimitive.content.takeIf(String::isNotBlank) }
          .orEmpty()
        NearbyStopModel(
          id = id,
          name = name,
          stopLetter = obj["stopLetter"]?.jsonPrimitive?.content,
          towards = obj["towards"]?.jsonPrimitive?.content,
          distanceMetres = obj["distanceMetres"]?.jsonPrimitive?.intOrNull ?: 0,
          point = pt,
          modes = modes,
          lines = lines
        )
      }
    }.getOrDefault(emptyList())
    return Result.success(parsed)
  }

  /**
   * Single-roundtrip live stop departure board (5-state closure health + verified replacement + live departures).
   */
  suspend fun fetchStopBoardResult(stopId: String): Result<StopBoardModel> {
    val res = getCachedJson(apiUrl("api/stops/${encode(stopId)}/board"), ttlSeconds = 15)
    if (res.isFailure) return Result.failure(res.exceptionOrNull() ?: Exception("Departure board unavailable"))

    return runCatching {
      val root = json.parseToJsonElement(res.getOrThrow()).jsonObject
      val stopObj = root["stop"]?.jsonObject ?: error("Missing stop")
      val statusObj = stopObj["status"] as? JsonObject
      val repObj = statusObj?.get("replacementStop") as? JsonObject
      val modes = (stopObj["modes"] as? JsonArray)
        ?.map { TransitEngine.fromTflMode(it.jsonPrimitive.content) }
        ?.distinct()
        ?.filter { it.isTransit }
        .orEmpty()

      val arrivals = (root["arrivals"] as? JsonArray)?.mapNotNull { elem ->
        val a = elem.jsonObject
        val lId = a["lineId"]?.jsonPrimitive?.content.orEmpty()
        val mode = TransitEngine.fromTflMode(a["mode"]?.jsonPrimitive?.content, lId)
        val secs = a["timeToStationSeconds"]?.jsonPrimitive?.intOrNull ?: return@mapNotNull null
        val lName = a["lineName"]?.jsonPrimitive?.content ?: lId.ifBlank { mode.label }
        val dest = cleanStopTitle(a["destinationName"]?.jsonPrimitive?.content ?: a["towards"]?.jsonPrimitive?.content ?: lName)
        ArrivalItem(
          id = a["id"]?.jsonPrimitive?.content ?: "$lId-$secs-$dest",
          lineName = lName,
          destination = dest,
          secondsToStation = secs.coerceAtLeast(0),
          platform = a["platformName"]?.jsonPrimitive?.content,
          mode = mode,
          colorHex = TransitEngine.tflLineColorHex(lId, mode)
        )
      }.orEmpty().sortedBy { it.secondsToStation }

      val firstDis = (root["disruptions"] as? JsonArray)?.firstOrNull()?.jsonObject

      StopBoardModel(
        stopId = stopObj["id"]?.jsonPrimitive?.content ?: stopId,
        name = cleanStopTitle(stopObj["name"]?.jsonPrimitive?.content ?: stopId),
        stopLetter = stopObj["stopLetter"]?.jsonPrimitive?.content,
        towards = stopObj["towards"]?.jsonPrimitive?.content,
        point = parseCoords(stopObj["coordinates"] as? JsonObject),
        modes = modes,
        health = parseStopHealth(statusObj?.get("category")?.jsonPrimitive?.content),
        statusLabel = statusObj?.get("label")?.jsonPrimitive?.content ?: "Status unverified",
        replacementStop = repObj?.let { rep ->
          ReplacementStop(
            stopId = rep["stopId"]?.jsonPrimitive?.content.orEmpty(),
            name = cleanStopTitle(rep["name"]?.jsonPrimitive?.content ?: "Nearby stop"),
            stopLetter = rep["stopLetter"]?.jsonPrimitive?.content,
            distanceMetres = rep["walkingDistanceMetres"]?.jsonPrimitive?.intOrNull,
            walkMinutes = rep["walkingMinutes"]?.jsonPrimitive?.intOrNull,
            lineName = rep["lineName"]?.jsonPrimitive?.content ?: "Bus",
            point = parseCoords(rep["coordinates"] as? JsonObject)
          )
        },
        disruptionTitle = firstDis?.get("title")?.jsonPrimitive?.content,
        disruptionSummary = firstDis?.get("plainExplanation")?.jsonPrimitive?.content,
        arrivals = arrivals,
        checkedAtMs = System.currentTimeMillis()
      )
    }
  }

  /**
   * Fetches Tube, Elizabeth, Overground, DLR, Tram, National Rail statuses AND Bus stop closures via Wayline Gateway.
   */
  suspend fun fetchLineBoardResult(activeLineIds: Set<String> = emptySet()): Result<List<LineStatusItem>> {
    val res = getCachedJson(apiUrl("api/disruptions"), ttlSeconds = 45)
    if (res.isFailure) {
      return Result.failure(res.exceptionOrNull() ?: Exception("Status unavailable"))
    }

    val items = mutableListOf<LineStatusItem>()
    runCatching {
      val root = json.parseToJsonElement(res.getOrThrow()).jsonObject

      (root["lines"] as? JsonArray)?.forEach { elem ->
        val obj = elem.jsonObject
        val id = obj["id"]?.jsonPrimitive?.content ?: return@forEach
        val name = cleanLineTitle(obj["name"]?.jsonPrimitive?.content ?: id)
        val mode = TransitEngine.fromTflMode(obj["mode"]?.jsonPrimitive?.content, id)
        val sev = obj["statusSeverity"]?.jsonPrimitive?.intOrNull ?: 10
        val desc = obj["statusDescription"]?.jsonPrimitive?.content ?: "Good Service"
        val reason = obj["reason"]?.jsonPrimitive?.content?.let(TransitEngine::cleanDisruptionText)
        val hex = parseHexColor(obj["colour"]?.jsonPrimitive?.content) ?: TransitEngine.tflLineColorHex(id, mode)

        items += LineStatusItem(
          id = id,
          name = name,
          mode = mode,
          colorHex = hex,
          severity = sev,
          statusTag = desc,
          detail = reason,
          affectsCurrentRoute = activeLineIds.contains(id.lowercase())
        )
      }

      val seenBusStops = HashSet<String>()
      (root["disruptions"] as? JsonArray)?.forEach { elem ->
        if (seenBusStops.size >= 18) return@forEach
        val obj = elem.jsonObject
        val mode = TransitEngine.fromTflMode(obj["mode"]?.jsonPrimitive?.content)
        if (mode != TransportMode.BUS) return@forEach
        val stopName = cleanStopTitle(
          obj["stopName"]?.jsonPrimitive?.content
            ?: obj["title"]?.jsonPrimitive?.content
            ?: return@forEach
        )
        if (stopName.isBlank() || !seenBusStops.add(stopName.lowercase())) return@forEach
        val blocks = obj["blocksLeg"]?.jsonPrimitive?.booleanOrNull == true
        val scope = obj["scope"]?.jsonPrimitive?.content.orEmpty()
        val tag = when {
          blocks || scope == "bus_stop_closure" -> "Stop closed"
          scope == "bus_diversion" -> "Diverted"
          else -> "Disrupted"
        }
        items += LineStatusItem(
          id = obj["id"]?.jsonPrimitive?.content ?: "bus-$stopName",
          name = stopName,
          mode = TransportMode.BUS,
          colorHex = TransportMode.BUS.defaultHex,
          severity = if (blocks) 2 else 6,
          statusTag = tag,
          detail = obj["plainExplanation"]?.jsonPrimitive?.content,
          affectsCurrentRoute = false
        )
      }
    }

    val sorted = items.sortedWith(
      compareByDescending<LineStatusItem> { it.affectsCurrentRoute && !it.isGoodService }
        .thenBy { it.mode == TransportMode.BUS }
        .thenBy { it.isGoodService }
        .thenBy { it.severity }
        .thenBy { it.name }
    )
    return Result.success(sorted)
  }

  suspend fun fetchLineBoard(activeLineIds: Set<String> = emptySet()): List<LineStatusItem> =
    fetchLineBoardResult(activeLineIds).getOrDefault(emptyList())

  internal fun placeToGatewayJson(place: PlaceItem): JsonObject = buildJsonObject {
    val effectiveId = if (place.isGps && place.point != null) {
      TransitEngine.formatCoordPair(place.point)
    } else {
      place.id.ifBlank { place.name }
    }
    put("id", effectiveId)
    put("name", place.name.ifBlank { effectiveId })
    if (place.subtitle.isNotBlank()) put("area", place.subtitle)
    val locType = when {
      place.isGps -> "gps"
      place.isHub || hubRegex.matches(effectiveId) -> "hub"
      !place.stopLetter.isNullOrBlank() -> "bus_stop"
      else -> "station"
    }
    put("type", locType)
    place.point?.let { pt ->
      put("coordinates", buildJsonObject {
        put("lat", pt.lat)
        put("lon", pt.lon)
      })
    }
    place.zone?.let { put("zone", it) }
    place.stopLetter?.let { put("stopLetter", it) }
    place.icsId?.let { put("icsId", it) }
  }

  private fun filterToGatewayJson(
    filter: RouteFilter,
    departureMode: DepartureMode = DepartureMode.NOW,
    scheduleDate: String? = null,
    scheduleTime: String? = null
  ): JsonObject = buildJsonObject {
    val profile = when (filter) {
      RouteFilter.FASTEST -> "fastest"
      RouteFilter.BUS_ONLY -> "bus-only"
      RouteFilter.RAIL_ONLY -> "rail-only"
      RouteFilter.DIRECT -> "fewest-changes"
      RouteFilter.LEAST_WALK -> "least-walking"
      RouteFilter.STEP_FREE -> "step-free"
    }
    put("profile", profile)
    put("allowedModes", buildJsonArray {
      if (filter == RouteFilter.BUS_ONLY) add(JsonPrimitive("public-bus"))
    })
    put("stepFree", filter == RouteFilter.STEP_FREE)
    put("departureMode", departureMode.apiValue)
    if (departureMode != DepartureMode.NOW && !scheduleDate.isNullOrBlank() && !scheduleTime.isNullOrBlank()) {
      put("date", scheduleDate)
      put("time", scheduleTime)
    }
  }

  private fun parseGatewayLocation(obj: JsonObject): PlaceItem? {
    val id = obj["id"]?.jsonPrimitive?.content ?: return null
    val rawName = obj["name"]?.jsonPrimitive?.content ?: return null
    val coords = parseCoords(obj["coordinates"] as? JsonObject)
    val zone = obj["zone"]?.jsonPrimitive?.content
    val letter = obj["stopLetter"]?.jsonPrimitive?.content
    val area = obj["area"]?.jsonPrimitive?.content.orEmpty()
    val modes = (obj["modes"] as? JsonArray)
      ?.map { TransitEngine.fromTflMode(it.jsonPrimitive.content) }
      ?.distinct()
      ?.filter { it.isTransit }
      .orEmpty()
    val type = obj["type"]?.jsonPrimitive?.content.orEmpty()
    val subtitle = when {
      !zone.isNullOrBlank() -> "Z$zone"
      !letter.isNullOrBlank() -> "Stop $letter"
      area.isNotBlank() -> area.split("·").firstOrNull()?.trim().orEmpty()
      else -> ""
    }
    return PlaceItem(
      id = id,
      name = cleanStopTitle(rawName),
      subtitle = subtitle,
      zone = zone,
      stopLetter = letter,
      icsId = obj["icsId"]?.jsonPrimitive?.content,
      modes = modes,
      point = coords,
      isHub = type == "hub" || hubRegex.matches(id),
      isGps = type == "gps"
    )
  }

  private fun parseGatewayJourney(obj: JsonObject, isRecommended: Boolean): JourneyModel? {
    val legsArr = obj["legs"] as? JsonArray ?: return null
    if (legsArr.isEmpty()) return null

    val origin = (obj["origin"] as? JsonObject)?.let(::parseGatewayLocation)
      ?: PlaceItem(id = "origin", name = "Origin")
    val destination = (obj["destination"] as? JsonObject)?.let(::parseGatewayLocation)
      ?: PlaceItem(id = "dest", name = "Destination")

    val legs = legsArr.mapNotNull { (it as? JsonObject)?.let(::parseGatewayLeg) }
    if (legs.isEmpty()) return null

    val primaryReason = obj["primaryReason"]?.jsonPrimitive?.content.orEmpty()
    val changes = obj["changesCount"]?.jsonPrimitive?.intOrNull ?: 0
    val compactTag = when {
      primaryReason.contains("closure", ignoreCase = true) -> "Avoids closure"
      primaryReason.contains("suspend", ignoreCase = true) -> "Avoids suspension"
      primaryReason.contains("step-free", ignoreCase = true) -> "Step-free"
      primaryReason.contains("bus", ignoreCase = true) -> "Bus"
      primaryReason.length in 1..18 -> primaryReason
      changes == 0 -> "Direct"
      else -> if (isRecommended) "Fastest" else "Alternative"
    }

    val deltaMin = obj["comparisonWithRecommended"]?.takeIf { it is JsonObject }?.jsonObject
      ?.get("durationDeltaMinutes")?.jsonPrimitive?.intOrNull
    val deltaLabel = when {
      deltaMin == null || deltaMin == 0 -> ""
      deltaMin > 0 -> "+${deltaMin}m"
      else -> "${deltaMin}m"
    }

    val fare = (obj["fare"] as? JsonObject)?.let(::parseGatewayFare)

    return JourneyModel(
      id = obj["id"]?.jsonPrimitive?.content ?: legs.joinToString("|") { it.id },
      origin = origin,
      destination = destination,
      departTime = obj["departureTime"]?.jsonPrimitive?.content ?: legs.first().departTime,
      arriveTime = obj["estimatedArrivalTime"]?.jsonPrimitive?.content ?: legs.last().arriveTime,
      durationMinutes = (obj["estimatedDurationMinutes"]?.jsonPrimitive?.intOrNull ?: legs.sumOf { it.durationMinutes }).coerceAtLeast(1),
      walkMinutes = obj["walkingDurationMinutes"]?.jsonPrimitive?.intOrNull ?: 0,
      walkMetres = obj["walkingDistanceMetres"]?.jsonPrimitive?.intOrNull ?: 0,
      changes = changes,
      legs = legs,
      tag = compactTag,
      deltaLabel = deltaLabel,
      score = obj["score"]?.jsonPrimitive?.doubleOrNull ?: 0.0,
      isBlocked = obj["isBlocked"]?.jsonPrimitive?.booleanOrNull == true,
      hasUnverifiedStops = obj["hasUncertainStops"]?.jsonPrimitive?.booleanOrNull == true,
      stepFreeOk = obj["stepFreeCompliant"]?.jsonPrimitive?.booleanOrNull != false,
      fare = fare,
      fetchedAtMs = System.currentTimeMillis()
    )
  }

  private fun parseGatewayLeg(obj: JsonObject): JourneyLegModel {
    val lineId = obj["serviceId"]?.jsonPrimitive?.content.orEmpty()
    val mode = TransitEngine.fromTflMode(obj["mode"]?.jsonPrimitive?.content, lineId)
    val rawService = obj["serviceName"]?.jsonPrimitive?.content ?: mode.label
    val lineLabel = if (mode == TransportMode.WALK) "Walk" else cleanLineTitle(rawService)
    val colorHex = parseHexColor(obj["lineColour"]?.jsonPrimitive?.content)
      ?: TransitEngine.tflLineColorHex(lineId, mode)

    val startLoc = obj["startLocation"] as? JsonObject
    val endLoc = obj["endLocation"] as? JsonObject
    val boardStop = obj["boardingStop"] as? JsonObject
    val alightStop = obj["alightingStop"] as? JsonObject

    val coordsArr = (obj["geometry"] as? JsonObject)?.get("coordinates") as? JsonArray
    val path = coordsArr?.mapNotNull { pairElem ->
      val pair = pairElem as? JsonArray ?: return@mapNotNull null
      if (pair.size < 2) return@mapNotNull null
      val lon = pair[0].jsonPrimitive.doubleOrNull ?: return@mapNotNull null
      val lat = pair[1].jsonPrimitive.doubleOrNull ?: return@mapNotNull null
      GeoPoint(lat = lat, lon = lon)
    }.orEmpty()

    val midStops = (obj["intermediateStops"] as? JsonArray)?.mapNotNull { elem ->
      val s = elem as? JsonObject ?: return@mapNotNull null
      val sid = s["naptanId"]?.jsonPrimitive?.content ?: s["id"]?.jsonPrimitive?.content ?: ""
      val sname = s["name"]?.jsonPrimitive?.content ?: return@mapNotNull null
      StopNode(
        id = sid,
        name = cleanStopTitle(sname),
        stopLetter = s["stopLetter"]?.jsonPrimitive?.content,
        towards = s["towards"]?.jsonPrimitive?.content,
        point = parseCoords(s["coordinates"] as? JsonObject),
        health = parseStopHealth((s["status"] as? JsonObject)?.get("category")?.jsonPrimitive?.content)
      )
    }.orEmpty()

    val walkSteps = (obj["walkSteps"] as? JsonArray)?.mapNotNull { elem ->
      val ws = elem as? JsonObject ?: return@mapNotNull null
      val desc = ws["description"]?.jsonPrimitive?.content?.takeIf { it.isNotBlank() }
        ?: return@mapNotNull null
      WalkTurnStep(
        heading = ws["heading"]?.jsonPrimitive?.content ?: "Continue",
        streetName = ws["streetName"]?.jsonPrimitive?.content.orEmpty(),
        description = desc,
        turnDirection = parseTurnDirection(ws["turnDirection"]?.jsonPrimitive?.content),
        distanceMetres = ws["distanceMetres"]?.jsonPrimitive?.intOrNull ?: 0,
        cumulativeDistanceMetres = ws["cumulativeDistanceMetres"]?.jsonPrimitive?.intOrNull,
        skyDirection = ws["skyDirection"]?.jsonPrimitive?.intOrNull,
        point = parseCoords(ws["coordinates"] as? JsonObject)
      )
    }.orEmpty()

    val boardStatusObj = obj["boardingStopStatus"] as? JsonObject
    val alightStatusObj = obj["alightingStopStatus"] as? JsonObject
    val boardHealth = parseStopHealth(boardStatusObj?.get("category")?.jsonPrimitive?.content)
    val alightHealth = parseStopHealth(alightStatusObj?.get("category")?.jsonPrimitive?.content)

    val replacement = (boardStatusObj?.get("replacementStop") as? JsonObject)?.let { rep ->
      ReplacementStop(
        stopId = rep["stopId"]?.jsonPrimitive?.content.orEmpty(),
        name = cleanStopTitle(rep["name"]?.jsonPrimitive?.content ?: "Nearby stop"),
        stopLetter = rep["stopLetter"]?.jsonPrimitive?.content,
        distanceMetres = rep["walkingDistanceMetres"]?.jsonPrimitive?.intOrNull,
        walkMinutes = rep["walkingMinutes"]?.jsonPrimitive?.intOrNull,
        lineName = rep["lineName"]?.jsonPrimitive?.content ?: lineLabel,
        point = parseCoords(rep["coordinates"] as? JsonObject)
      )
    }

    val alerts = (obj["disruptions"] as? JsonArray)?.mapNotNull { elem ->
      val d = elem as? JsonObject ?: return@mapNotNull null
      val title = d["title"]?.jsonPrimitive?.content.orEmpty()
      val summary = d["plainExplanation"]?.jsonPrimitive?.content ?: title
      if (summary.isBlank()) return@mapNotNull null
      val sev = d["severity"]?.jsonPrimitive?.content.orEmpty()
      DisruptionAlert(
        id = d["id"]?.jsonPrimitive?.content ?: "alert-$lineId",
        targetName = d["lineName"]?.jsonPrimitive?.content ?: d["stopName"]?.jsonPrimitive?.content ?: lineLabel,
        shortTag = title.substringAfter(":", title).trim().take(24).ifBlank { "Disrupted" },
        summary = summary,
        blocksLeg = d["blocksLeg"]?.jsonPrimitive?.booleanOrNull == true,
        isMajor = sev == "blocking" || sev == "major",
        isStrike = d["isStrike"]?.jsonPrimitive?.booleanOrNull == true,
        mode = mode,
        colorHex = colorHex
      )
    }.orEmpty()

    val hasStairs = (obj["obstacles"] as? JsonArray)?.any { obs ->
      val t = (obs as? JsonObject)?.get("type")?.jsonPrimitive?.content.orEmpty()
      t.contains("STAIRS", true) || t.contains("ESCALATOR", true)
    } == true

    return JourneyLegModel(
      id = obj["id"]?.jsonPrimitive?.content ?: "${mode.name}:$lineId",
      mode = mode,
      lineId = lineId,
      lineLabel = lineLabel,
      colorHex = colorHex,
      fromName = cleanStopTitle(startLoc?.get("name")?.jsonPrimitive?.content ?: boardStop?.get("name")?.jsonPrimitive?.content ?: "Start"),
      toName = cleanStopTitle(endLoc?.get("name")?.jsonPrimitive?.content ?: alightStop?.get("name")?.jsonPrimitive?.content ?: "End"),
      fromStopId = obj["boardingStopId"]?.jsonPrimitive?.content,
      toStopId = obj["alightingStopId"]?.jsonPrimitive?.content,
      fromStopLetter = boardStop?.get("stopLetter")?.jsonPrimitive?.content,
      toStopLetter = alightStop?.get("stopLetter")?.jsonPrimitive?.content,
      direction = obj["direction"]?.jsonPrimitive?.content.orEmpty(),
      towards = obj["towards"]?.jsonPrimitive?.content,
      departTime = obj["departureTime"]?.jsonPrimitive?.content.orEmpty(),
      arriveTime = obj["arrivalTime"]?.jsonPrimitive?.content.orEmpty(),
      scheduledArriveTime = obj["scheduledArrivalTime"]?.jsonPrimitive?.content,
      durationMinutes = (obj["estimatedDurationMinutes"]?.jsonPrimitive?.intOrNull ?: 1).coerceAtLeast(1),
      distanceMetres = obj["distanceMetres"]?.jsonPrimitive?.intOrNull,
      path = path,
      intermediateStops = midStops,
      walkSteps = walkSteps,
      boardHealth = boardHealth,
      alightHealth = alightHealth,
      replacementStop = replacement,
      alerts = alerts,
      hasStairs = hasStairs,
      isBlocked = obj["isBlocked"]?.jsonPrimitive?.booleanOrNull == true
    )
  }

  private fun parseGatewayFare(obj: JsonObject): JourneyFare? {
    val pence = obj["totalCostPence"]?.jsonPrimitive?.intOrNull ?: return null
    if (pence <= 0) return null
    return JourneyFare(
      totalCostPence = pence,
      formattedCost = obj["formattedCost"]?.jsonPrimitive?.content ?: TransitEngine.formatPoundsFromPence(pence),
      chargeLevel = obj["chargeLevel"]?.jsonPrimitive?.content,
      peakPence = obj["peakPence"]?.jsonPrimitive?.intOrNull,
      offPeakPence = obj["offPeakPence"]?.jsonPrimitive?.intOrNull,
      lowZone = obj["lowZone"]?.jsonPrimitive?.intOrNull,
      highZone = obj["highZone"]?.jsonPrimitive?.intOrNull,
      isHopperFare = obj["isHopperFare"]?.jsonPrimitive?.booleanOrNull == true
    )
  }

  private fun parseCoords(obj: JsonObject?): GeoPoint? {
    if (obj == null) return null
    val lat = obj["lat"]?.jsonPrimitive?.doubleOrNull ?: return null
    val lon = obj["lon"]?.jsonPrimitive?.doubleOrNull ?: return null
    if (lat == 0.0 && lon == 0.0) return null
    return GeoPoint(lat = lat, lon = lon)
  }

  private fun parseStopHealth(category: String?): StopHealth = when (category) {
    "reported_closure" -> StopHealth.CLOSED
    "reported_diversion" -> StopHealth.DIVERTED
    "restricted_service" -> StopHealth.RESTRICTED
    "status_unavailable" -> StopHealth.UNKNOWN
    else -> StopHealth.CLEAR
  }

  private fun parseTurnDirection(raw: String?): WalkTurnDirection = when (raw?.uppercase()) {
    "STRAIGHT" -> WalkTurnDirection.STRAIGHT
    "LEFT" -> WalkTurnDirection.LEFT
    "RIGHT" -> WalkTurnDirection.RIGHT
    "SLIGHT_LEFT" -> WalkTurnDirection.SLIGHT_LEFT
    "SLIGHT_RIGHT" -> WalkTurnDirection.SLIGHT_RIGHT
    "SHARP_LEFT" -> WalkTurnDirection.SHARP_LEFT
    "SHARP_RIGHT" -> WalkTurnDirection.SHARP_RIGHT
    "UTURN" -> WalkTurnDirection.UTURN
    else -> WalkTurnDirection.UNKNOWN
  }

  private fun parseHexColor(hex: String?): Long? {
    val clean = hex?.trim()?.removePrefix("#") ?: return null
    if (clean.length != 6) return null
    return clean.toLongOrNull(16)?.or(0xFF000000L)
  }

  private fun cleanStopTitle(raw: String): String {
    return raw
      .replace(Regex("\\s+(Underground Station|Rail Station|DLR Station|Overground Station|Underground)$", RegexOption.IGNORE_CASE), "")
      .replace(Regex("\\s{2,}"), " ")
      .trim()
  }

  private fun cleanLineTitle(raw: String): String {
    return raw.replace(Regex("\\s+line$", RegexOption.IGNORE_CASE), "").trim()
  }

  suspend fun fetchRewardConfig(): Result<RewardLiveConfig> = withContext(Dispatchers.IO) {
    runCatching {
      val req = Request.Builder()
        .url("$baseUrl/api/reward/config")
        .header("Accept", "application/json")
        .header("Cache-Control", "no-cache")
        .get()
        .build()
      client.newCall(req).execute().use { res ->
        val body = res.body?.string().orEmpty()
        if (!res.isSuccessful) error("HTTP ${res.code}")
        val root = json.parseToJsonElement(body).jsonObject
        parseRewardLiveConfig(root["config"]?.jsonObject)
      }
    }
  }

  suspend fun saveRewardConfig(
    pin: String,
    waitUntil: String? = null,
    customText: String = "",
    verifyOnly: Boolean = false
  ): Result<RewardLiveConfig> = withContext(Dispatchers.IO) {
    runCatching {
      val payload = buildJsonObject {
        put("pin", pin)
        put("verifyOnly", verifyOnly)
        if (!verifyOnly) {
          if (waitUntil.isNullOrBlank()) {
            put("waitUntil", kotlinx.serialization.json.JsonNull)
          } else {
            put("waitUntil", waitUntil.trim())
          }
          put("customText", customText.trim().take(280))
        }
      }
      val req = Request.Builder()
        .url("$baseUrl/api/reward/config")
        .header("Accept", "application/json")
        .post(payload.toString().toRequestBody(jsonMediaType))
        .build()
      client.newCall(req).execute().use { res ->
        val body = res.body?.string().orEmpty()
        val root = runCatching { json.parseToJsonElement(body).jsonObject }.getOrNull()
        if (!res.isSuccessful) {
          val msg = root?.get("error")?.jsonPrimitive?.content ?: "Unable to save (HTTP ${res.code})"
          error(msg)
        }
        parseRewardLiveConfig(root?.get("config")?.jsonObject)
      }
    }
  }

  private fun parseRewardLiveConfig(obj: JsonObject?): RewardLiveConfig {
    if (obj == null) return RewardLiveConfig()
    val rawWait = obj["waitUntil"]?.let {
      if (it is JsonPrimitive && it.isString) it.content.takeIf(String::isNotBlank) else null
    }
    val rawText = obj["customText"]?.let {
      if (it is JsonPrimitive && it.isString) it.content else ""
    }.orEmpty()
    val rawUpdated = obj["updatedAt"]?.let {
      if (it is JsonPrimitive && it.isString) it.content else null
    }
    return RewardLiveConfig(
      waitUntil = rawWait,
      customText = rawText,
      updatedAt = rawUpdated
    )
  }
}
