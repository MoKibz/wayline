package uk.wayline.app.ui.components

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowForward
import androidx.compose.material.icons.automirrored.rounded.DirectionsWalk
import androidx.compose.material.icons.automirrored.rounded.HelpOutline
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.DirectionsBus
import androidx.compose.material.icons.rounded.ExpandLess
import androidx.compose.material.icons.rounded.ExpandMore
import androidx.compose.material.icons.rounded.Train
import androidx.compose.material.icons.rounded.WarningAmber
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import uk.wayline.app.domain.JourneyLegModel
import uk.wayline.app.domain.JourneyModel
import uk.wayline.app.domain.ReplacementStop
import uk.wayline.app.domain.StopHealth
import uk.wayline.app.domain.TransitEngine
import uk.wayline.app.domain.TransportMode
import uk.wayline.app.ui.theme.LiveGpsBlue
import uk.wayline.app.ui.theme.LocalWaylinePalette
import uk.wayline.app.ui.theme.StatusClear
import uk.wayline.app.ui.theme.StatusClosed
import uk.wayline.app.ui.theme.StatusWarn
import uk.wayline.app.ui.theme.TflBusRed

fun Color.contrastingInk(): Color =
  if (luminance() > 0.48f) Color(0xFF111215) else Color.White

@Composable
fun LineColorPill(
  label: String,
  mode: TransportMode,
  colorHex: Long,
  modifier: Modifier = Modifier
) {
  val bg = Color(colorHex)
  val fg = bg.contrastingInk()
  Row(
    modifier = modifier
      .clip(RoundedCornerShape(7.dp))
      .background(bg)
      .padding(horizontal = 8.dp, vertical = 3.dp),
    verticalAlignment = Alignment.CenterVertically,
    horizontalArrangement = Arrangement.spacedBy(4.dp)
  ) {
    Icon(
      imageVector = when (mode) {
        TransportMode.BUS -> Icons.Rounded.DirectionsBus
        TransportMode.WALK -> Icons.AutoMirrored.Rounded.DirectionsWalk
        else -> Icons.Rounded.Train
      },
      contentDescription = null,
      tint = fg,
      modifier = Modifier.size(12.dp)
    )
    Text(
      text = label,
      color = fg,
      style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold),
      maxLines = 1,
      overflow = TextOverflow.Ellipsis
    )
  }
}

@Composable
fun LondonStopDisc(
  letter: String,
  isClosed: Boolean = false,
  modifier: Modifier = Modifier
) {
  val bg = if (isClosed) StatusClosed else TflBusRed
  Box(
    modifier = modifier
      .size(24.dp)
      .clip(CircleShape)
      .background(bg)
      .border(1.5.dp, Color.White, CircleShape),
    contentAlignment = Alignment.Center
  ) {
    Text(
      text = letter.take(3).uppercase(),
      color = Color.White,
      fontSize = 10.sp,
      fontWeight = FontWeight.ExtraBold
    )
  }
}

@Composable
fun ModeColorDots(modes: List<TransportMode>, modifier: Modifier = Modifier) {
  Row(
    modifier = modifier,
    horizontalArrangement = Arrangement.spacedBy(4.dp),
    verticalAlignment = Alignment.CenterVertically
  ) {
    modes.take(5).forEach { m ->
      Box(
        modifier = Modifier
          .size(7.dp)
          .clip(CircleShape)
          .background(Color(m.defaultHex))
      )
    }
  }
}

/**
 * Proportional Horizontal Visual Route Timeline Bar with live intra-leg GPS progress!
 * Uses 100% solid opaque track colours so zero background layers bleed through.
 */
@Composable
fun ProportionalJourneyBar(
  journey: JourneyModel,
  activeLegIndex: Int? = null,
  activeLegProgress: Float = 0f,
  modifier: Modifier = Modifier
) {
  val palette = LocalWaylinePalette.current
  val total = journey.legs.sumOf { it.durationMinutes.coerceAtLeast(2) }.coerceAtLeast(1)

  Column(modifier = modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
    Row(
      modifier = Modifier
        .fillMaxWidth()
        .height(10.dp)
        .clip(RoundedCornerShape(5.dp)),
      horizontalArrangement = Arrangement.spacedBy(4.dp),
      verticalAlignment = Alignment.CenterVertically
    ) {
      journey.legs.forEachIndexed { idx, leg ->
        val weight = leg.durationMinutes.coerceAtLeast(2).toFloat() / total
        val done = activeLegIndex != null && idx < activeLegIndex
        val isCurrent = activeLegIndex != null && idx == activeLegIndex

        if (leg.mode == TransportMode.WALK) {
          val walkActiveColor = if (isCurrent || (activeLegIndex == null && idx == 0)) LiveGpsBlue else palette.subtle
          val dotColor = if (done) palette.mutedTrack else walkActiveColor
          val prog = if (isCurrent) activeLegProgress.coerceIn(0f, 1f) else 0f
          val mutedColor = palette.mutedTrack

          Canvas(
            modifier = Modifier
              .weight(weight)
              .fillMaxHeight()
          ) {
            val splitX = size.width * prog
            if (splitX > 2f) {
              drawLine(
                color = mutedColor,
                start = Offset(0f, size.height / 2f),
                end = Offset(splitX, size.height / 2f),
                strokeWidth = 5.dp.toPx(),
                pathEffect = PathEffect.dashPathEffect(floatArrayOf(8f, 10f), 0f)
              )
            }
            drawLine(
              color = dotColor,
              start = Offset(splitX, size.height / 2f),
              end = Offset(size.width, size.height / 2f),
              strokeWidth = 5.dp.toPx(),
              pathEffect = PathEffect.dashPathEffect(floatArrayOf(8f, 10f), 0f)
            )
          }
        } else {
          val segColor = when {
            done -> palette.mutedTrack
            leg.isBlocked -> StatusClosed
            else -> Color(leg.colorHex)
          }
          if (isCurrent && activeLegProgress > 0.04f) {
            val clamped = activeLegProgress.coerceIn(0.05f, 0.95f)
            Row(
              modifier = Modifier
                .weight(weight)
                .fillMaxHeight()
                .clip(RoundedCornerShape(4.dp))
            ) {
              Box(
                modifier = Modifier
                  .weight(clamped)
                  .fillMaxHeight()
                  .background(palette.mutedTrack)
              )
              Box(
                modifier = Modifier
                  .weight(1f - clamped)
                  .fillMaxHeight()
                  .background(segColor)
              )
            }
          } else {
            Box(
              modifier = Modifier
                .weight(weight)
                .fillMaxHeight()
                .clip(RoundedCornerShape(4.dp))
                .background(segColor)
            )
          }
        }
      }
    }

    Row(
      modifier = Modifier.fillMaxWidth(),
      horizontalArrangement = Arrangement.spacedBy(6.dp),
      verticalAlignment = Alignment.CenterVertically
    ) {
      journey.legs.forEachIndexed { idx, leg ->
        val done = activeLegIndex != null && idx < activeLegIndex
        if (leg.mode == TransportMode.WALK) {
          val distStr = leg.distanceMetres?.let { TransitEngine.formatDistance(it) } ?: "${leg.durationMinutes}′"
          Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(2.dp)
          ) {
            Icon(
              imageVector = Icons.AutoMirrored.Rounded.DirectionsWalk,
              contentDescription = "Walk",
              tint = if (done) palette.mutedTrack else palette.subtle,
              modifier = Modifier.size(13.dp)
            )
            Text(
              text = distStr,
              style = MaterialTheme.typography.labelSmall,
              color = if (done) palette.mutedTrack else palette.subtle
            )
          }
        } else {
          LineColorPill(
            label = leg.lineLabel,
            mode = leg.mode,
            colorHex = if (done) 0xFF3A404E else leg.colorHex
          )
        }
      }
    }
  }
}

@Composable
fun ClosureDetourStrip(
  closedStopLetter: String?,
  closedName: String,
  replacement: ReplacementStop,
  modifier: Modifier = Modifier
) {
  val palette = LocalWaylinePalette.current
  Row(
    modifier = modifier
      .fillMaxWidth()
      .clip(RoundedCornerShape(12.dp))
      .background(palette.closedSurface)
      .border(1.dp, StatusClosed, RoundedCornerShape(12.dp))
      .padding(horizontal = 10.dp, vertical = 8.dp),
    verticalAlignment = Alignment.CenterVertically,
    horizontalArrangement = Arrangement.SpaceBetween
  ) {
    Row(
      verticalAlignment = Alignment.CenterVertically,
      horizontalArrangement = Arrangement.spacedBy(6.dp)
    ) {
      Icon(
        imageVector = Icons.Rounded.Close,
        contentDescription = "Closed",
        tint = StatusClosed,
        modifier = Modifier.size(15.dp)
      )
      if (closedStopLetter != null) {
        LondonStopDisc(letter = closedStopLetter, isClosed = true)
      } else {
        Text(
          text = closedName,
          style = MaterialTheme.typography.labelMedium,
          color = StatusClosed,
          maxLines = 1
        )
      }
    }

    Row(
      verticalAlignment = Alignment.CenterVertically,
      horizontalArrangement = Arrangement.spacedBy(4.dp)
    ) {
      Icon(
        imageVector = Icons.AutoMirrored.Rounded.DirectionsWalk,
        contentDescription = null,
        tint = palette.subtle,
        modifier = Modifier.size(13.dp)
      )
      Text(
        text = replacement.distanceMetres?.let { "${it}m" } ?: "${replacement.walkMinutes ?: 2}′",
        style = MaterialTheme.typography.labelSmall,
        color = palette.text
      )
      Icon(
        imageVector = Icons.AutoMirrored.Rounded.ArrowForward,
        contentDescription = "Walk to",
        tint = StatusClear,
        modifier = Modifier.size(14.dp)
      )
    }

    Row(
      verticalAlignment = Alignment.CenterVertically,
      horizontalArrangement = Arrangement.spacedBy(6.dp)
    ) {
      if (replacement.stopLetter != null) {
        LondonStopDisc(letter = replacement.stopLetter, isClosed = false)
      }
      Text(
        text = replacement.name,
        style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
        color = palette.text,
        maxLines = 1,
        overflow = TextOverflow.Ellipsis
      )
    }
  }
}

@Composable
fun VerticalTubeSpine(
  legs: List<JourneyLegModel>,
  activeLegIndex: Int? = null,
  modifier: Modifier = Modifier
) {
  val palette = LocalWaylinePalette.current
  var expandedStopsLegId by remember { mutableStateOf<String?>(null) }

  Column(modifier = modifier.fillMaxWidth()) {
    legs.forEachIndexed { idx, leg ->
      val isDone = activeLegIndex != null && idx < activeLegIndex
      val isActive = activeLegIndex != null && idx == activeLegIndex
      val lineColor = when {
        isDone -> palette.mutedTrack
        leg.mode == TransportMode.WALK -> LiveGpsBlue
        else -> Color(leg.colorHex)
      }
      val stopsExpanded = expandedStopsLegId == leg.id

      Row(
        modifier = Modifier
          .fillMaxWidth()
          .height(IntrinsicSize.Min)
          .clip(RoundedCornerShape(10.dp))
          .background(if (isActive) palette.elevated else Color.Transparent)
          .padding(horizontal = if (isActive) 8.dp else 0.dp, vertical = if (isActive) 6.dp else 0.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp)
      ) {
        Column(
          modifier = Modifier.width(42.dp),
          verticalArrangement = Arrangement.SpaceBetween
        ) {
          Text(
            text = TransitEngine.formatClockTime(leg.departTime),
            style = MaterialTheme.typography.labelSmall,
            color = if (isDone) palette.mutedTrack else palette.subtle
          )
          Spacer(modifier = Modifier.height(18.dp))
          Text(
            text = TransitEngine.formatClockTime(leg.arriveTime),
            style = MaterialTheme.typography.labelSmall,
            color = if (isDone) palette.mutedTrack else palette.subtle
          )
        }

        Column(
          horizontalAlignment = Alignment.CenterHorizontally,
          modifier = Modifier.fillMaxHeight()
        ) {
          if (isDone) {
            Box(
              modifier = Modifier
                .size(14.dp)
                .clip(CircleShape)
                .background(StatusClear),
              contentAlignment = Alignment.Center
            ) {
              Icon(
                imageVector = Icons.Rounded.Check,
                contentDescription = "Completed",
                tint = Color.White,
                modifier = Modifier.size(10.dp)
              )
            }
          } else {
            Box(
              modifier = Modifier
                .size(10.dp)
                .clip(CircleShape)
                .background(Color.White)
                .border(2.5.dp, lineColor, CircleShape)
            )
          }
          Box(
            modifier = Modifier
              .width(if (leg.mode == TransportMode.WALK) 2.5.dp else 4.dp)
              .weight(1f)
              .background(lineColor)
          )
          Box(
            modifier = Modifier
              .size(10.dp)
              .clip(CircleShape)
              .background(lineColor)
          )
        }

        Column(
          modifier = Modifier
            .weight(1f)
            .padding(bottom = 14.dp),
          verticalArrangement = Arrangement.spacedBy(6.dp)
        ) {
          Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp)
          ) {
            Text(
              text = leg.fromName,
              style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold),
              color = if (isDone) palette.subtle else palette.text,
              maxLines = 1,
              overflow = TextOverflow.Ellipsis,
              modifier = Modifier.weight(1f, fill = false)
            )
            leg.fromStopLetter?.let { LondonStopDisc(letter = it, isClosed = leg.boardHealth == StopHealth.CLOSED) }
            StopHealthGlyph(leg.boardHealth)
          }

          Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            modifier = Modifier
              .clip(RoundedCornerShape(8.dp))
              .clickable(enabled = leg.intermediateStops.isNotEmpty()) {
                expandedStopsLegId = if (stopsExpanded) null else leg.id
              }
              .padding(vertical = 2.dp)
          ) {
            if (leg.mode == TransportMode.WALK) {
              Text(
                text = leg.distanceMetres?.let { "${TransitEngine.formatDistance(it)} · ${leg.durationMinutes}′" } ?: "${leg.durationMinutes}′",
                style = MaterialTheme.typography.labelSmall,
                color = palette.subtle
              )
            } else {
              LineColorPill(
                label = leg.lineLabel,
                mode = leg.mode,
                colorHex = if (isDone) 0xFF3A404E else leg.colorHex
              )
              Text(
                text = buildString {
                  leg.towards?.let { append("→ $it · ") }
                  val stopsCount = leg.intermediateStops.size + 1
                  append("$stopsCount ${if (stopsCount == 1) "stop" else "stops"}")
                },
                style = MaterialTheme.typography.labelSmall,
                color = palette.subtle,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f, fill = false)
              )
              if (leg.intermediateStops.isNotEmpty()) {
                Icon(
                  imageVector = if (stopsExpanded) Icons.Rounded.ExpandLess else Icons.Rounded.ExpandMore,
                  contentDescription = if (stopsExpanded) "Hide intermediate stops" else "Show intermediate stops",
                  tint = palette.subtle,
                  modifier = Modifier.size(15.dp)
                )
              }
            }
          }

          if (stopsExpanded && leg.intermediateStops.isNotEmpty()) {
            Column(
              modifier = Modifier
                .fillMaxWidth()
                .padding(start = 6.dp, top = 2.dp, bottom = 2.dp),
              verticalArrangement = Arrangement.spacedBy(4.dp)
            ) {
              leg.intermediateStops.forEach { stop ->
                Row(
                  verticalAlignment = Alignment.CenterVertically,
                  horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                  Box(
                    modifier = Modifier
                      .size(5.dp)
                      .clip(CircleShape)
                      .background(lineColor)
                  )
                  Text(
                    text = stop.name,
                    style = MaterialTheme.typography.labelSmall,
                    color = palette.subtle,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                  )
                }
              }
            }
          }

          Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp)
          ) {
            Text(
              text = leg.toName,
              style = MaterialTheme.typography.bodyMedium,
              color = if (isDone) palette.subtle else palette.text,
              maxLines = 1,
              overflow = TextOverflow.Ellipsis,
              modifier = Modifier.weight(1f, fill = false)
            )
            leg.toStopLetter?.let { LondonStopDisc(letter = it, isClosed = leg.alightHealth == StopHealth.CLOSED) }
            StopHealthGlyph(leg.alightHealth)
          }
        }
      }
    }
  }
}

@Composable
private fun StopHealthGlyph(health: StopHealth) {
  when (health) {
    StopHealth.CLEAR -> Unit
    StopHealth.CLOSED -> Icon(
      imageVector = Icons.Rounded.Close,
      contentDescription = "Stop closed",
      tint = StatusClosed,
      modifier = Modifier.size(14.dp)
    )
    StopHealth.DIVERTED, StopHealth.RESTRICTED -> Icon(
      imageVector = Icons.Rounded.WarningAmber,
      contentDescription = health.badgeText,
      tint = StatusWarn,
      modifier = Modifier.size(14.dp)
    )
    StopHealth.UNKNOWN -> Icon(
      imageVector = Icons.AutoMirrored.Rounded.HelpOutline,
      contentDescription = "Stop status unconfirmed",
      tint = LocalWaylinePalette.current.subtle,
      modifier = Modifier.size(14.dp)
    )
  }
}
