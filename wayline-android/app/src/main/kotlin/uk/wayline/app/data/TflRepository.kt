package uk.wayline.app.data

import java.net.URLEncoder
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import okhttp3.OkHttpClient
import okhttp3.Request
import uk.wayline.app.BuildConfig
import uk.wayline.app.domain.ArrivalItem
import uk.wayline.app.domain.DisruptionAlert
import uk.wayline.app.domain.GeoPoint
import uk.wayline.app.domain.JourneyLegModel
import uk.wayline.app.domain.JourneyModel
import uk.wayline.app.domain.LineStatusItem
import uk.wayline.app.domain.PlaceItem
import uk.wayline.app.domain.RouteFilter
import uk.wayline.app.domain.StopHealth
import uk.wayline.app.domain.StopNode
import uk.wayline.app.domain.TransitEngine
import uk.wayline.app.domain.TransportMode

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

class TflRepository(
  private val baseUrl: String = BuildConfig.TFL_BASE_URL,
  private val apiKey: String = BuildConfig.TFL_API_KEY
) {
  private val client = OkHttpClient.Builder()
    .connectTimeout(8, TimeUnit.SECONDS)
    .readTimeout(10, TimeUnit.SECONDS)
    .callTimeout(14, TimeUnit.SECONDS)
    .build()

  private val json = Json { ignoreUnknownKeys = true }

  private data class CacheEntry(val body: String, val expiresAtMs: Long)
  private val cache = ConcurrentHashMap<String, CacheEntry>()
  private val inflight = ConcurrentHashMap<String, CompletableDeferred<Result<String>>>()

  private val hubRegex = Regex("^HUB[A-Z0-9]{2,12}$", RegexOption.IGNORE_CASE)
  private val postcodeRegex = Regex("^[A-Z]{1,2}\\d[A-Z\\d]?\\s*\\d?[A-Z]{0,2}$", RegexOption.IGNORE_CASE)

  private fun encode(s: String): String =
    URLEncoder.encode(s, Charsets.UTF_8.name()).replace("+", "%20")

  private suspend fun getCachedJson(
    url: String,
    ttlSeconds: Int,
    allow300: Boolean = false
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
          .header("User-Agent", "WaylineAndroid/1.0")
          .build()

        client.newCall(req).execute().use { resp ->
          val code = resp.code
          val text = resp.body?.string().orEmpty()
          if (code == 429) error("TfL busy · retry shortly")
          if (code == 401 || code == 403) error("Invalid TfL API key")
          if (!resp.isSuccessful && !(allow300 && code == 300)) {
            error("TfL unavailable ($code)")
          }
          val trimmed = text.trim()
          if (trimmed.isEmpty() || (!trimmed.startsWith("{") && !trimmed.startsWith("["))) {
            error("Invalid TfL response")
          }
          if (cache.size > 250) cache.clear()
          cache[url] = CacheEntry(trimmed, System.currentTimeMillis() + ttlSeconds * 1000L)
          trimmed
        }
      }
      deferred.complete(result)
      result
    } finally {
      inflight.remove(url)
    }
  }

  private fun tflUrl(pathWithQuery: String): String {
    val sep = if (pathWithQuery.contains("?")) "&" else "?"
    val keyPart = if (apiKey.isNotBlank()) "${sep}app_key=${encode(apiKey)}" else ""
    return "${baseUrl.trimEnd('/')}/${pathWithQuery.trimStart('/')}$keyPart"
  }

  /**
   * Searches London stations, hubs, bus stops, postcodes, and landmarks.
   */
  suspend fun searchPlaces(query: String): List<PlaceItem> = coroutineScope {
    val q = query.trim().replace("’", "'")
    if (q.length < 2) return@coroutineScope emptyList()

    val isPostcode = postcodeRegex.matches(q) && q.any { it.isDigit() }

    val stopsJob = async {
      getCachedJson(
        tflUrl("StopPoint/Search/${encode(q)}?maxResults=12&includeHubs=true"),
        ttlSeconds = 180
      ).getOrNull()
    }

    val postcodeJob = async {
      if (!isPostcode) null
      else getCachedJson(
        "https://api.postcodes.io/postcodes?q=${encode(q.uppercase())}&limit=5",
        ttlSeconds = 300
      ).getOrNull()
    }

    val out = mutableListOf<PlaceItem>()
    val seen = HashSet<String>()

    postcodeJob.await()?.let { pcRaw ->
      runCatching {
        val arr = json.parseToJsonElement(pcRaw).jsonObject["result"] as? JsonArray
        arr?.forEach { item ->
          val obj = item.jsonObject
          val pc = obj["postcode"]?.jsonPrimitive?.content ?: return@forEach
          val lat = obj["latitude"]?.jsonPrimitive?.doubleOrNull ?: return@forEach
          val lon = obj["longitude"]?.jsonPrimitive?.doubleOrNull ?: return@forEach
          if (!TransitEngine.isInsideLondonNetwork(lat, lon) || !seen.add(pc)) return@forEach
          val borough = obj["admin_district"]?.jsonPrimitive?.content.orEmpty()
          out += PlaceItem(
            id = "${"%.6f".format(lat)},${"%.6f".format(lon)}",
            name = pc,
            subtitle = borough,
            point = GeoPoint(lat, lon)
          )
        }
      }
    }

    stopsJob.await()?.let { raw ->
      runCatching {
        val matches = json.parseToJsonElement(raw).jsonObject["matches"] as? JsonArray
        matches?.forEach { m ->
          val obj = m.jsonObject
          val id = obj["id"]?.jsonPrimitive?.content ?: return@forEach
          val name = obj["name"]?.jsonPrimitive?.content ?: return@forEach
          val lat = obj["lat"]?.jsonPrimitive?.doubleOrNull
          val lon = obj["lon"]?.jsonPrimitive?.doubleOrNull
          if (lat != null && lon != null && !TransitEngine.isInsideLondonNetwork(lat, lon)) {
            return@forEach
          }
          if (!seen.add(id)) return@forEach
          val modes = (obj["modes"] as? JsonArray)
            ?.map { TransitEngine.fromTflMode(it.jsonPrimitive.content) }
            ?.distinct()
            ?.filter { it.isTransit }
            .orEmpty()
          val zone = obj["zone"]?.jsonPrimitive?.content
          val letter = obj["stopLetter"]?.jsonPrimitive?.content
          val icsId = obj["icsId"]?.jsonPrimitive?.content
          val cleanName = cleanStopTitle(name)
          out += PlaceItem(
            id = id,
            name = cleanName,
            subtitle = zone?.let { "Z$it" } ?: letter?.let { "Stop $it" }.orEmpty(),
            zone = zone,
            stopLetter = letter,
            icsId = icsId,
            modes = modes,
            point = if (lat != null && lon != null) GeoPoint(lat, lon) else null,
            isHub = hubRegex.matches(id)
          )
        }
      }
    }

    // Landmark / POI fallback via TfL Disambiguation probe if < 3 stops matched
    if (out.size < 3 && !isPostcode && q.length >= 3) {
      getCachedJson(
        tflUrl("Journey/JourneyResults/${encode(q)}/to/1000266?journeyPreference=LeastTime"),
        ttlSeconds = 180,
        allow300 = true
      ).getOrNull()?.let { raw ->
        runCatching {
          val opts = json.parseToJsonElement(raw).jsonObject["fromLocationDisambiguation"]
            ?.jsonObject?.get("disambiguationOptions") as? JsonArray
          opts?.take(5)?.forEach { optElem ->
            val opt = optElem.jsonObject
            val place = opt["place"]?.jsonObject ?: return@forEach
            val param = opt["parameterValue"]?.jsonPrimitive?.content ?: return@forEach
            val rawName = place["commonName"]?.jsonPrimitive?.content ?: return@forEach
            val lat = place["lat"]?.jsonPrimitive?.doubleOrNull
            val lon = place["lon"]?.jsonPrimitive?.doubleOrNull
            if (lat != null && lon != null && !TransitEngine.isInsideLondonNetwork(lat, lon)) {
              return@forEach
            }
            if (!seen.add(param)) return@forEach
            val parts = rawName.split(",", limit = 2)
            val title = if (parts.size == 2) parts[1].trim() else rawName
            val area = if (parts.size == 2) parts[0].trim() else ""
            out += PlaceItem(
              id = param,
              name = cleanStopTitle(title),
              subtitle = area,
              point = if (lat != null && lon != null) GeoPoint(lat, lon) else null
            )
          }
        }
      }
    }

    out.take(8)
  }

  private suspend fun resolveEndpointParam(place: PlaceItem): Pair<String, PlaceItem>? {
    if (place.point != null && (hubRegex.matches(place.id) || place.isGps || place.id.contains(","))) {
      return "${"%.6f".format(place.point.lat)},${"%.6f".format(place.point.lon)}" to place
    }
    if (hubRegex.matches(place.id)) {
      val raw = getCachedJson(tflUrl("StopPoint/${encode(place.id.uppercase())}"), 900).getOrNull()
        ?: return null
      val obj = runCatching {
        val el = json.parseToJsonElement(raw)
        if (el is JsonArray) el.firstOrNull()?.jsonObject else el.jsonObject
      }.getOrNull() ?: return null
      val lat = obj["lat"]?.jsonPrimitive?.doubleOrNull ?: return null
      val lon = obj["lon"]?.jsonPrimitive?.doubleOrNull ?: return null
      val pt = GeoPoint(lat, lon)
      return "${"%.6f".format(lat)},${"%.6f".format(lon)}" to place.copy(point = pt)
    }
    if (!place.icsId.isNullOrBlank() && place.icsId.all { it.isDigit() }) {
      return place.icsId to place
    }
    return place.id.trim() to place
  }

  /**
   * Plans, checks stop & line disruptions, verifies closed bus stop replacements, and ranks journeys.
   */
  suspend fun planJourney(
    origin: PlaceItem,
    destination: PlaceItem,
    filter: RouteFilter
  ): PlanOutcome = coroutineScope {
    val origResolved = resolveEndpointParam(origin)
      ?: return@coroutineScope PlanOutcome.Empty("Origin not found")
    val destResolved = resolveEndpointParam(destination)
      ?: return@coroutineScope PlanOutcome.Empty("Destination not found")

    val params = buildList {
      add("nationalSearch=false")
      add("useRealTimeLiveArrivals=true")
      add("fromName=${encode(origin.name)}")
      add("toName=${encode(destination.name)}")
      val pref = when (filter) {
        RouteFilter.DIRECT -> "LeastInterchange"
        RouteFilter.LEAST_WALK -> "LeastWalking"
        else -> "LeastTime"
      }
      add("journeyPreference=$pref")
      if (filter == RouteFilter.STEP_FREE) {
        add("accessibilityPreference=NoSolidStairs,NoEscalators,StepFreeToVehicle,StepFreeToPlatform")
      }
      when (filter) {
        RouteFilter.BUS_ONLY -> add("mode=bus,walking")
        RouteFilter.RAIL_ONLY -> add("mode=tube,elizabeth-line,overground,dlr,tram,national-rail,walking")
        else -> Unit
      }
    }.joinToString("&")

    val url = tflUrl(
      "Journey/JourneyResults/${encode(origResolved.first)}/to/${encode(destResolved.first)}?$params"
    )

    val rawRes = getCachedJson(url, ttlSeconds = 25, allow300 = true)
    if (rawRes.isFailure) {
      return@coroutineScope PlanOutcome.Error(
        rawRes.exceptionOrNull()?.message ?: "TfL connection failed"
      )
    }

    val root = runCatching { json.parseToJsonElement(rawRes.getOrThrow()).jsonObject }
      .getOrElse { return@coroutineScope PlanOutcome.Error("Malformed TfL response") }

    val journeysArr = root["journeys"] as? JsonArray
    if (journeysArr.isNullOrEmpty()) {
      val origChoices = parseDisambiguation(root["fromLocationDisambiguation"])
      val destChoices = parseDisambiguation(root["toLocationDisambiguation"])
      if (origChoices.isNotEmpty() || destChoices.isNotEmpty()) {
        return@coroutineScope PlanOutcome.Disambiguation(origChoices, destChoices)
      }
      return@coroutineScope PlanOutcome.Empty("No routes available")
    }

    val stepFree = filter == RouteFilter.STEP_FREE
    val parsed = journeysArr.mapIndexedNotNull { idx, jElem ->
      parseJourney(jElem.jsonObject, idx, origResolved.second, destResolved.second, stepFree)
    }

    if (parsed.isEmpty()) return@coroutineScope PlanOutcome.Empty("No matching routes")

    val enriched = enrichWithLiveDisruptions(parsed, stepFree)
    val (winner, alts) = TransitEngine.scoreAndRankJourneys(enriched, filter)
    if (winner == null) {
      return@coroutineScope PlanOutcome.Empty("Routes closed by active disruption")
    }

    PlanOutcome.Success(winner, alts)
  }

  private fun parseDisambiguation(elem: JsonElement?): List<PlaceItem> {
    val opts = elem?.jsonObject?.get("disambiguationOptions") as? JsonArray ?: return emptyList()
    val seen = HashSet<String>()
    return opts.mapNotNull { o ->
      val obj = o.jsonObject
      val place = obj["place"]?.jsonObject
      val id = obj["parameterValue"]?.jsonPrimitive?.content
        ?: place?.get("id")?.jsonPrimitive?.content
        ?: return@mapNotNull null
      val rawName = place?.get("commonName")?.jsonPrimitive?.content
        ?: place?.get("name")?.jsonPrimitive?.content
        ?: return@mapNotNull null
      val lat = place?.get("lat")?.jsonPrimitive?.doubleOrNull
      val lon = place?.get("lon")?.jsonPrimitive?.doubleOrNull
      if (lat != null && lon != null && !TransitEngine.isInsideLondonNetwork(lat, lon)) {
        return@mapNotNull null
      }
      if (!seen.add(id)) return@mapNotNull null
      val parts = rawName.split(",", limit = 2)
      PlaceItem(
        id = id,
        name = cleanStopTitle(if (parts.size == 2) parts[1].trim() else rawName),
        subtitle = if (parts.size == 2) parts[0].trim() else "",
        point = if (lat != null && lon != null) GeoPoint(lat, lon) else null
      )
    }.take(5)
  }

  private fun parseJourney(
    obj: JsonObject,
    jIdx: Int,
    origin: PlaceItem,
    destination: PlaceItem,
    stepFree: Boolean
  ): JourneyModel? {
    val rawLegs = obj["legs"] as? JsonArray ?: return null
    if (rawLegs.isEmpty()) return null

    val legs = rawLegs.mapIndexed { lIdx, legElem ->
      val l = legElem.jsonObject
      val routeOpt = (l["routeOptions"] as? JsonArray)?.firstOrNull()?.jsonObject
      val lineIdent = routeOpt?.get("lineIdentifier")?.jsonObject
      val lineId = lineIdent?.get("id")?.jsonPrimitive?.content.orEmpty()
      val rawMode = l["mode"]?.jsonObject?.get("id")?.jsonPrimitive?.content
      val mode = TransitEngine.fromTflMode(rawMode, lineId)

      val lineLabel = when (mode) {
        TransportMode.WALK -> "Walk"
        TransportMode.BUS -> lineIdent?.get("name")?.jsonPrimitive?.content
          ?: routeOpt?.get("name")?.jsonPrimitive?.content
          ?: "Bus"
        else -> cleanLineTitle(
          lineIdent?.get("name")?.jsonPrimitive?.content
            ?: routeOpt?.get("name")?.jsonPrimitive?.content
            ?: mode.label
        )
      }

      val depPt = l["departurePoint"]?.jsonObject
      val arrPt = l["arrivalPoint"]?.jsonObject
      val fromStop = parseStopNode(depPt)
      val toStop = parseStopNode(arrPt)

      val midStops = (l["path"]?.jsonObject?.get("stopPoints") as? JsonArray)
        ?.mapNotNull { parseStopNode(it.jsonObject) }
        .orEmpty()

      val fallbackPts = listOfNotNull(fromStop?.point) + midStops.mapNotNull { it.point } + listOfNotNull(toStop?.point)
      val path = TransitEngine.parseTflLineString(
        l["path"]?.jsonObject?.get("lineString")?.jsonPrimitive?.content,
        fallbackPts
      )

      val dirs = (routeOpt?.get("directions") as? JsonArray)
        ?.mapNotNull { it.jsonPrimitive.content }
        .orEmpty()
      val dirRaw = routeOpt?.get("direction")?.jsonPrimitive?.content.orEmpty()
      val direction = listOf(dirRaw, *dirs.toTypedArray())
        .firstOrNull { it.equals("inbound", true) || it.equals("outbound", true) }
        ?.lowercase()
        .orEmpty()
      val towards = dirs.firstOrNull {
        !it.equals("inbound", true) && !it.equals("outbound", true) && !it.startsWith("Stop ", true)
      }

      val colorHex = TransitEngine.tflLineColorHex(lineId, mode)
      val alerts = mutableListOf<DisruptionAlert>()
      (l["disruptions"] as? JsonArray)?.forEachIndexed { dIdx, dElem ->
        val dObj = dElem.jsonObject
        val txt = dObj["description"]?.jsonPrimitive?.content
          ?: dObj["summary"]?.jsonPrimitive?.content
          ?: return@forEachIndexed
        val eval = TransitEngine.classifyDisruption(
          rawText = txt,
          categoryLabel = dObj["category"]?.jsonPrimitive?.content.orEmpty(),
          mode = mode,
          role = TransitEngine.StopRole.LINE,
          stepFreeRequired = stepFree
        )
        alerts += DisruptionAlert(
          id = "emb-$jIdx-$lIdx-$dIdx",
          targetName = lineLabel,
          shortTag = eval.shortTag,
          summary = eval.summary,
          blocksLeg = eval.blocksLeg,
          isMajor = eval.isMajor,
          isStrike = eval.isStrike,
          mode = mode,
          colorHex = colorHex
        )
      }

      val hasStairs = (l["obstacles"] as? JsonArray)?.any { obs ->
        val t = obs.jsonObject["type"]?.jsonPrimitive?.content.orEmpty()
        t.contains("STAIRS", true) || t.contains("ESCALATOR", true)
      } == true

      val depTime = l["departureTime"]?.jsonPrimitive?.content.orEmpty()
      val arrTime = l["arrivalTime"]?.jsonPrimitive?.content.orEmpty()

      JourneyLegModel(
        id = "${mode.name}:$lineId:${fromStop?.id ?: lIdx}:${toStop?.id ?: lIdx}",
        mode = mode,
        lineId = lineId,
        lineLabel = lineLabel,
        colorHex = colorHex,
        fromName = fromStop?.name ?: origin.name,
        toName = toStop?.name ?: destination.name,
        fromStopId = fromStop?.id?.takeIf { it.isNotBlank() },
        toStopId = toStop?.id?.takeIf { it.isNotBlank() },
        fromStopLetter = fromStop?.stopLetter,
        toStopLetter = toStop?.stopLetter,
        direction = direction,
        towards = towards,
        departTime = depTime,
        arriveTime = arrTime,
        scheduledArriveTime = l["scheduledArrivalTime"]?.jsonPrimitive?.content,
        durationMinutes = (l["duration"]?.jsonPrimitive?.intOrNull ?: 1).coerceAtLeast(1),
        distanceMetres = l["distance"]?.jsonPrimitive?.doubleOrNull?.toInt(),
        path = path,
        intermediateStops = midStops,
        alerts = alerts,
        hasStairs = hasStairs,
        isBlocked = alerts.any { it.blocksLeg }
      )
    }

    val transitCount = legs.count { it.mode.isTransit }
    val walkLegs = legs.filter { it.mode == TransportMode.WALK }

    return JourneyModel(
      id = legs.joinToString("|") { it.id },
      origin = origin,
      destination = destination,
      departTime = obj["startDateTime"]?.jsonPrimitive?.content ?: legs.first().departTime,
      arriveTime = obj["arrivalDateTime"]?.jsonPrimitive?.content ?: legs.last().arriveTime,
      durationMinutes = obj["duration"]?.jsonPrimitive?.intOrNull ?: legs.sumOf { it.durationMinutes },
      walkMinutes = walkLegs.sumOf { it.durationMinutes },
      walkMetres = walkLegs.sumOf { it.distanceMetres ?: 0 },
      changes = (transitCount - 1).coerceAtLeast(0),
      legs = legs,
      tag = "Recommended",
      isBlocked = legs.any { it.isBlocked },
      stepFreeOk = legs.none { it.hasStairs },
      fetchedAtMs = System.currentTimeMillis()
    )
  }

  private suspend fun enrichWithLiveDisruptions(
    journeys: List<JourneyModel>,
    stepFree: Boolean
  ): List<JourneyModel> = coroutineScope {
    val lineIds = journeys.flatMap { j -> j.legs.map { it.lineId } }
      .filter { it.matches(Regex("^[a-zA-Z0-9-]{1,36}$")) }
      .distinct()
      .take(18)

    val stopIds = journeys.flatMap { j ->
      j.legs.filter { it.mode.isTransit }.flatMap { listOfNotNull(it.fromStopId, it.toStopId) }
    }.filter { it.matches(Regex("^[a-zA-Z0-9-]{4,32}$")) }
      .map { it.uppercase() }
      .distinct()
      .take(20)

    val lineJob = async {
      if (lineIds.isEmpty()) null
      else getCachedJson(tflUrl("Line/${lineIds.joinToString(",")}/Status?detail=true"), 40).getOrNull()
    }

    val stopDisruptionJob = async {
      if (stopIds.isEmpty()) null
      else getCachedJson(
        tflUrl("StopPoint/${stopIds.sorted().joinToString(",")}/Disruption?getFamily=false&includeRouteBlockedStops=true"),
        25
      )
    }

    val lineAlertsByLine = HashMap<String, List<Pair<String, JsonObject>>>()
    lineJob.await()?.let { raw ->
      runCatching {
        (json.parseToJsonElement(raw) as? JsonArray)?.forEach { lElem ->
          val lObj = lElem.jsonObject
          val id = lObj["id"]?.jsonPrimitive?.content?.lowercase() ?: return@forEach
          val statuses = (lObj["lineStatuses"] as? JsonArray)?.mapNotNull { stElem ->
            val st = stElem.jsonObject
            val sev = st["statusSeverity"]?.jsonPrimitive?.intOrNull ?: 10
            if (sev == 10) null
            else (st["statusSeverityDescription"]?.jsonPrimitive?.content.orEmpty()) to st
          }.orEmpty()
          if (statuses.isNotEmpty()) lineAlertsByLine[id] = statuses
        }
      }
    }

    val stopFeedResult = stopDisruptionJob.await()
    val stopFeedConfirmed = stopFeedResult != null && stopFeedResult.isSuccess
    val stopReports = mutableListOf<JsonObject>()
    val closedIds = HashSet<String>()

    if (stopFeedResult != null && stopFeedResult.isSuccess) {
      runCatching {
        (json.parseToJsonElement(stopFeedResult.getOrThrow()) as? JsonArray)?.forEach { r ->
          val rObj = r.jsonObject
          stopReports += rObj
          val atco = rObj["atcoCode"]?.jsonPrimitive?.content?.uppercase()
          val desc = "${rObj["type"]?.jsonPrimitive?.content.orEmpty()} ${rObj["description"]?.jsonPrimitive?.content.orEmpty()}"
          if (atco != null && desc.contains(Regex("closed|closure|suspended", RegexOption.IGNORE_CASE))) {
            closedIds += atco
          }
        }
      }
    }

    journeys.map { journey ->
      val updatedLegs = journey.legs.map { leg ->
        if (!leg.mode.isTransit) return@map leg

        var boardHealth = if (stopFeedConfirmed) StopHealth.CLEAR else StopHealth.UNKNOWN
        var alightHealth = if (stopFeedConfirmed) StopHealth.CLEAR else StopHealth.UNKNOWN
        val extraAlerts = mutableListOf<DisruptionAlert>()

        // Check boarding & alighting stop disruptions
        stopReports.forEach { rep ->
          val atco = (rep["atcoCode"]?.jsonPrimitive?.content ?: rep["stationAtcoCode"]?.jsonPrimitive?.content)?.uppercase()
            ?: return@forEach
          val hitsBoard = leg.fromStopId?.uppercase() == atco
          val hitsAlight = leg.toStopId?.uppercase() == atco
          if (!hitsBoard && !hitsAlight) return@forEach

          val concerned = rep["concernedLines"] as? JsonArray
          if (!concerned.isNullOrEmpty() && leg.lineId.isNotBlank()) {
            val matchesLine = concerned.any {
              it.jsonObject["id"]?.jsonPrimitive?.content?.equals(leg.lineId, true) == true
            }
            if (!matchesLine) return@forEach
          }

          val txt = rep["closureText"]?.jsonPrimitive?.content
            ?: rep["description"]?.jsonPrimitive?.content
            ?: return@forEach
          val eval = TransitEngine.classifyDisruption(
            rawText = txt,
            categoryLabel = rep["type"]?.jsonPrimitive?.content.orEmpty(),
            mode = leg.mode,
            role = if (hitsBoard) TransitEngine.StopRole.BOARDING else TransitEngine.StopRole.ALIGHTING,
            stepFreeRequired = stepFree
          )
          if (hitsBoard) boardHealth = eval.stopHealth
          if (hitsAlight) alightHealth = eval.stopHealth

          extraAlerts += DisruptionAlert(
            id = "stop-$atco-${extraAlerts.size}",
            targetName = if (hitsBoard) leg.fromName else leg.toName,
            shortTag = eval.shortTag,
            summary = eval.summary,
            blocksLeg = eval.blocksLeg,
            isMajor = eval.isMajor,
            isStrike = eval.isStrike,
            mode = leg.mode,
            colorHex = leg.colorHex
          )
        }

        // Check line status scoped to leg stops
        val legStopSet = (listOfNotNull(leg.fromStopId, leg.toStopId) + leg.intermediateStops.map { it.id })
          .map { it.uppercase() }
          .toSet()

        lineAlertsByLine[leg.lineId.lowercase()]?.forEach { (sevDesc, stObj) ->
          val affected = stObj["disruption"]?.jsonObject?.get("affectedStops") as? JsonArray
          if (!affected.isNullOrEmpty()) {
            val overlaps = affected.any { a ->
              val aid = (a.jsonObject["naptanId"]?.jsonPrimitive?.content ?: a.jsonObject["id"]?.jsonPrimitive?.content)?.uppercase()
              aid != null && legStopSet.contains(aid)
            }
            if (!overlaps) return@forEach
          }
          val reason = stObj["reason"]?.jsonPrimitive?.content ?: sevDesc
          val eval = TransitEngine.classifyDisruption(
            rawText = reason,
            severityLabel = sevDesc,
            mode = leg.mode,
            role = TransitEngine.StopRole.LINE,
            stepFreeRequired = stepFree
          )
          extraAlerts += DisruptionAlert(
            id = "line-${leg.lineId}-${extraAlerts.size}",
            targetName = leg.lineLabel,
            shortTag = eval.shortTag,
            summary = eval.summary,
            blocksLeg = eval.blocksLeg,
            isMajor = eval.isMajor,
            isStrike = eval.isStrike,
            mode = leg.mode,
            colorHex = leg.colorHex
          )
        }

        // Verified replacement bus stop lookup if boarding bus stop is closed
        val replacement = if (
          leg.mode == TransportMode.BUS &&
          boardHealth == StopHealth.CLOSED &&
          leg.fromStopId != null &&
          leg.lineId.isNotBlank()
        ) {
          val dir = leg.direction.ifBlank { "outbound" }
          val seq = fetchBusSequence(leg.lineId, dir)
          TransitEngine.findVerifiedReplacementStop(
            closedStopId = leg.fromStopId,
            closedPoint = leg.path.firstOrNull(),
            lineName = leg.lineLabel,
            sequence = seq,
            closedIds = closedIds
          )
        } else null

        val merged = (leg.alerts + extraAlerts).distinctBy { "${it.shortTag}:${it.summary.take(50)}" }
        val blocked = boardHealth == StopHealth.CLOSED || alightHealth == StopHealth.CLOSED || merged.any { it.blocksLeg }

        leg.copy(
          boardHealth = boardHealth,
          alightHealth = alightHealth,
          replacementStop = replacement,
          alerts = merged,
          isBlocked = blocked
        )
      }

      val hasNoLift = updatedLegs.flatMap { it.alerts }.any { it.shortTag == "No step-free" }
      journey.copy(
        legs = updatedLegs,
        isBlocked = updatedLegs.any { it.isBlocked },
        hasUnverifiedStops = updatedLegs.any {
          it.mode.isTransit && (it.boardHealth == StopHealth.UNKNOWN || it.alightHealth == StopHealth.UNKNOWN)
        },
        stepFreeOk = journey.stepFreeOk && !hasNoLift
      )
    }
  }

  private suspend fun fetchBusSequence(lineId: String, direction: String): List<StopNode> {
    val raw = getCachedJson(
      tflUrl("Line/${encode(lineId)}/Route/Sequence/${encode(direction)}"),
      ttlSeconds = 900
    ).getOrNull() ?: return emptyList()

    return runCatching {
      val seqs = json.parseToJsonElement(raw).jsonObject["stopPointSequences"] as? JsonArray
      seqs?.flatMap { s ->
        (s.jsonObject["stopPoint"] as? JsonArray)?.mapNotNull { parseStopNode(it.jsonObject) }.orEmpty()
      }.orEmpty()
    }.getOrDefault(emptyList())
  }

  /**
   * Fetches real-time arrivals for a boarding stop filtered to line & direction
   * with graceful fallback if TfL omits direction on single-direction bus stops.
   */
  suspend fun fetchArrivalsResult(
    stopId: String,
    lineId: String?,
    direction: String?,
    towards: String? = null
  ): Result<List<ArrivalItem>> {
    val res = getCachedJson(
      tflUrl("StopPoint/${encode(stopId)}/Arrivals"),
      ttlSeconds = 15
    )
    if (res.isFailure) return Result.failure(res.exceptionOrNull() ?: Exception("Arrivals unavailable"))
    val raw = res.getOrThrow()

    val parsed = runCatching {
      val allForLine = (json.parseToJsonElement(raw) as? JsonArray)
        ?.mapNotNull { elem ->
          val obj = elem.jsonObject
          val lId = obj["lineId"]?.jsonPrimitive?.content.orEmpty()
          if (!lineId.isNullOrBlank() && !lId.equals(lineId, true)) return@mapNotNull null
          val secs = obj["timeToStation"]?.jsonPrimitive?.intOrNull ?: return@mapNotNull null
          val dir = obj["direction"]?.jsonPrimitive?.content.orEmpty()
          val mode = TransitEngine.fromTflMode(obj["modeName"]?.jsonPrimitive?.content, lId)
          val lName = obj["lineName"]?.jsonPrimitive?.content ?: lId
          val dest = cleanStopTitle(
            obj["destinationName"]?.jsonPrimitive?.content
              ?: obj["towards"]?.jsonPrimitive?.content
              ?: lName
          )
          Triple(
            dir,
            ArrivalItem(
              id = "${obj["id"]?.jsonPrimitive?.content}-$secs-$dest",
              lineName = lName,
              destination = dest,
              secondsToStation = secs.coerceAtLeast(0),
              platform = obj["platformName"]?.jsonPrimitive?.content,
              mode = mode,
              colorHex = TransitEngine.tflLineColorHex(lId, mode)
            ),
            obj["towards"]?.jsonPrimitive?.content.orEmpty()
          )
        }.orEmpty()

      val dirMatched = if (!direction.isNullOrBlank()) {
        allForLine.filter { (dir, _, _) -> dir.isBlank() || dir.equals(direction, true) }
      } else allForLine

      val towardsMatched = if (dirMatched.isEmpty() && !towards.isNullOrBlank()) {
        val token = towards.lowercase().split(" ", "/", ",").firstOrNull { it.length >= 4 }.orEmpty()
        allForLine.filter { (_, item, tw) ->
          token.isNotBlank() && (item.destination.lowercase().contains(token) || tw.lowercase().contains(token))
        }
      } else emptyList()

      val finalPool = when {
        dirMatched.isNotEmpty() -> dirMatched
        towardsMatched.isNotEmpty() -> towardsMatched
        else -> allForLine
      }
      finalPool.map { it.second }.sortedBy { it.secondsToStation }.take(5)
    }.getOrDefault(emptyList())

    return Result.success(parsed)
  }

  suspend fun fetchArrivals(
    stopId: String,
    lineId: String?,
    direction: String?
  ): List<ArrivalItem> = fetchArrivalsResult(stopId, lineId, direction).getOrDefault(emptyList())

  /**
   * Fetches Tube, Elizabeth, Overground, DLR, Tram statuses AND live Bus stop closures/diversions.
   */
  suspend fun fetchLineBoardResult(activeLineIds: Set<String> = emptySet()): Result<List<LineStatusItem>> = coroutineScope {
    val railJob = async {
      getCachedJson(
        tflUrl("Line/Mode/tube,elizabeth-line,overground,dlr,tram/Status?detail=false"),
        ttlSeconds = 45
      )
    }
    val busDisruptJob = async {
      getCachedJson(
        tflUrl("StopPoint/Mode/bus/Disruption"),
        ttlSeconds = 60
      )
    }

    val railRes = railJob.await()
    if (railRes.isFailure) {
      return@coroutineScope Result.failure(railRes.exceptionOrNull() ?: Exception("TfL status unavailable"))
    }

    val items = mutableListOf<LineStatusItem>()
    runCatching {
      (json.parseToJsonElement(railRes.getOrThrow()) as? JsonArray)?.forEach { elem ->
        val obj = elem.jsonObject
        val id = obj["id"]?.jsonPrimitive?.content ?: return@forEach
        val name = cleanLineTitle(obj["name"]?.jsonPrimitive?.content ?: id)
        val mode = TransitEngine.fromTflMode(obj["modeName"]?.jsonPrimitive?.content, id)
        val statuses = obj["lineStatuses"] as? JsonArray
        val primary = statuses?.firstOrNull {
          (it.jsonObject["statusSeverity"]?.jsonPrimitive?.intOrNull ?: 10) != 10
        }?.jsonObject ?: statuses?.firstOrNull()?.jsonObject

        val sev = primary?.get("statusSeverity")?.jsonPrimitive?.intOrNull ?: 10
        val desc = primary?.get("statusSeverityDescription")?.jsonPrimitive?.content ?: "Good Service"
        val reason = primary?.get("reason")?.jsonPrimitive?.content?.let(TransitEngine::cleanDisruptionText)

        items += LineStatusItem(
          id = id,
          name = name,
          mode = mode,
          colorHex = TransitEngine.tflLineColorHex(id, mode),
          severity = sev,
          statusTag = desc,
          detail = reason,
          affectsCurrentRoute = activeLineIds.contains(id.lowercase())
        )
      }
    }

    // Live London bus stop closures & diversions (deduplicated by stop name, capped to 18)
    busDisruptJob.await().getOrNull()?.let { busRaw ->
      runCatching {
        val seenStops = HashSet<String>()
        (json.parseToJsonElement(busRaw) as? JsonArray)?.forEach { elem ->
          if (seenStops.size >= 18) return@forEach
          val obj = elem.jsonObject
          val stopName = cleanStopTitle(obj["commonName"]?.jsonPrimitive?.content.orEmpty())
          val atco = obj["atcoCode"]?.jsonPrimitive?.content ?: stopName
          if (stopName.isBlank() || !seenStops.add(stopName.lowercase())) return@forEach
          val rawDesc = obj["description"]?.jsonPrimitive?.content
            ?: obj["closureText"]?.jsonPrimitive?.content
            ?: return@forEach
          val type = obj["type"]?.jsonPrimitive?.content.orEmpty()
          val eval = TransitEngine.classifyDisruption(
            rawText = rawDesc,
            categoryLabel = type,
            mode = TransportMode.BUS,
            role = TransitEngine.StopRole.BOARDING,
            stepFreeRequired = false
          )
          items += LineStatusItem(
            id = "bus-stop-$atco",
            name = stopName,
            mode = TransportMode.BUS,
            colorHex = TransportMode.BUS.defaultHex,
            severity = if (eval.blocksLeg) 2 else 6,
            statusTag = eval.shortTag,
            detail = eval.summary,
            affectsCurrentRoute = false
          )
        }
      }
    }

    val sorted = items.sortedWith(
      compareByDescending<LineStatusItem> { it.affectsCurrentRoute && !it.isGoodService }
        .thenBy { it.mode == TransportMode.BUS }
        .thenBy { it.isGoodService }
        .thenBy { it.severity }
        .thenBy { it.name }
    )
    Result.success(sorted)
  }

  suspend fun fetchLineBoard(activeLineIds: Set<String> = emptySet()): List<LineStatusItem> =
    fetchLineBoardResult(activeLineIds).getOrDefault(emptyList())

  private fun parseStopNode(obj: JsonObject?): StopNode? {
    if (obj == null) return null
    val id = obj["naptanId"]?.jsonPrimitive?.content
      ?: obj["id"]?.jsonPrimitive?.content
      ?: ""
    val rawName = obj["commonName"]?.jsonPrimitive?.content
      ?: obj["name"]?.jsonPrimitive?.content
      ?: return null
    val letter = obj["stopLetter"]?.jsonPrimitive?.content
      ?: obj["indicator"]?.jsonPrimitive?.content?.removePrefix("Stop ")?.takeIf { it.length <= 4 }
    val lat = obj["lat"]?.jsonPrimitive?.doubleOrNull
    val lon = obj["lon"]?.jsonPrimitive?.doubleOrNull
    val pt = if (lat != null && lon != null && !(lat == 0.0 && lon == 0.0)) GeoPoint(lat, lon) else null
    return StopNode(
      id = id,
      name = cleanStopTitle(rawName),
      stopLetter = letter,
      towards = obj["towards"]?.jsonPrimitive?.content,
      point = pt
    )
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
}
