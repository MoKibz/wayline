package uk.wayline.app.ui.components

import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsPressedAsState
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
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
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
import androidx.compose.material.icons.rounded.Straight
import androidx.compose.material.icons.rounded.Train
import androidx.compose.material.icons.rounded.TurnLeft
import androidx.compose.material.icons.rounded.TurnRight
import androidx.compose.material.icons.rounded.TurnSharpLeft
import androidx.compose.material.icons.rounded.TurnSharpRight
import androidx.compose.material.icons.rounded.TurnSlightLeft
import androidx.compose.material.icons.rounded.TurnSlightRight
import androidx.compose.material.icons.rounded.UTurnLeft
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
import androidx.compose.ui.composed
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.material3.ripple
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import uk.wayline.app.domain.JourneyFare
import uk.wayline.app.domain.JourneyLegModel
import uk.wayline.app.domain.JourneyModel
import uk.wayline.app.domain.ReplacementStop
import uk.wayline.app.domain.StopHealth
import uk.wayline.app.domain.TransitEngine
import uk.wayline.app.domain.TransportMode
import uk.wayline.app.domain.WalkTurnDirection
import uk.wayline.app.domain.WalkTurnStep
import uk.wayline.app.ui.theme.LiveGpsBlue
import uk.wayline.app.ui.theme.LocalWaylinePalette
import uk.wayline.app.ui.theme.StatusClear
import uk.wayline.app.ui.theme.StatusClosed
import uk.wayline.app.ui.theme.StatusWarn
import uk.wayline.app.ui.theme.TflBusRed

fun Color.contrastingInk(): Color =
  if (luminance() > 0.48f) Color(0xFF111215) else Color.White

/**
 * Tactile spring-scale + Material ripple + subtle haptic confirmation for primary/important actions.
 */
fun Modifier.waylineTactileClick(
  enabled: Boolean = true,
  haptic: Boolean = true,
  pressedScale: Float = 0.96f,
  onClick: () -> Unit
): Modifier = composed {
  val interactionSource = remember { MutableInteractionSource() }
  val isPressed by interactionSource.collectIsPressedAsState()
  val haptics = LocalHapticFeedback.current
  val scale by animateFloatAsState(
    targetValue = if (isPressed && enabled) pressedScale else 1f,
    animationSpec = spring(
      dampingRatio = 0.68f,
      stiffness = Spring.StiffnessHigh
    ),
    label = "wayline_press_scale"
  )

  this
    .graphicsLayer {
      scaleX = scale
      scaleY = scale
    }
    .clickable(
      enabled = enabled,
      interactionSource = interactionSource,
      indication = ripple(),
      onClick = {
        if (haptic) {
          haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
        }
        onClick()
      }
    )
}

/**
 * Smooth animated transit-line scanning bar displayed while calculating or recalculating a route.
 */
@Composable
fun RouteFindingProgressStrip(
  label: String = "Finding best route…",
  modifier: Modifier = Modifier
) {
  val palette = LocalWaylinePalette.current
  val infinite = rememberInfiniteTransition(label = "route_finding_pulse")
  val sweep by infinite.animateFloat(
    initialValue = -0.35f,
    targetValue = 1.15f,
    animationSpec = infiniteRepeatable(
      animation = tween(durationMillis = 1050, easing = LinearEasing),
      repeatMode = RepeatMode.Restart
    ),
    label = "route_finding_sweep"
  )

  Column(
    modifier = modifier
      .fillMaxWidth()
      .clip(RoundedCornerShape(14.dp))
      .background(palette.gpsSurface)
      .border(1.dp, LiveGpsBlue.copy(alpha = 0.30f), RoundedCornerShape(14.dp))
      .padding(horizontal = 12.dp, vertical = 10.dp),
    verticalArrangement = Arrangement.spacedBy(8.dp)
  ) {
    Text(
      text = label,
      style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.Bold),
      color = LiveGpsBlue
    )
    Canvas(
      modifier = Modifier
        .fillMaxWidth()
        .height(4.dp)
        .clip(CircleShape)
    ) {
      drawRect(color = LiveGpsBlue.copy(alpha = 0.18f))
      val barW = size.width * 0.36f
      val startX = (sweep * size.width).coerceIn(-barW, size.width)
      drawRect(
        color = LiveGpsBlue,
        topLeft = Offset(startX, 0f),
        size = androidx.compose.ui.geometry.Size(barW, size.height)
      )
    }
  }
}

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
  minHeight: Dp = 24.dp,
  modifier: Modifier = Modifier
) {
  val badgeText = TransitEngine.formatStopBadgeText(letter)
  if (badgeText.isEmpty()) return
  val bg = if (isClosed) StatusClosed else TflBusRed
  val isSingleChar = badgeText.length <= 1
  val shape = if (isSingleChar) CircleShape else RoundedCornerShape(999.dp)
  val sizingModifier = if (isSingleChar) {
    Modifier.size(minHeight)
  } else {
    Modifier
      .height(minHeight)
      .widthIn(min = minHeight + 8.dp)
  }

  Box(
    modifier = modifier
      .then(sizingModifier)
      .clip(shape)
      .background(bg)
      .border(1.5.dp, Color.White, shape)
      .padding(horizontal = if (isSingleChar) 0.dp else 7.dp),
    contentAlignment = Alignment.Center
  ) {
    Text(
      text = badgeText,
      color = Color.White,
      fontSize = if (minHeight >= 30.dp) 11.sp else 10.sp,
      fontWeight = FontWeight.ExtraBold,
      maxLines = 1,
      softWrap = false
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
  val smoothProgress by animateFloatAsState(
    targetValue = activeLegProgress.coerceIn(0f, 1f),
    animationSpec = tween(durationMillis = 420, easing = FastOutSlowInEasing),
    label = "journey_bar_progress"
  )

  Column(modifier = modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(9.dp)) {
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
          val prog = if (isCurrent) smoothProgress else 0f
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
          if (isCurrent && smoothProgress > 0.04f) {
            val clamped = smoothProgress.coerceIn(0.05f, 0.95f)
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
      modifier = Modifier
        .fillMaxWidth()
        .horizontalScroll(rememberScrollState()),
      horizontalArrangement = Arrangement.spacedBy(8.dp),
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
      modifier = Modifier.weight(1f, fill = false),
      verticalAlignment = Alignment.CenterVertically,
      horizontalArrangement = Arrangement.spacedBy(6.dp)
    ) {
      if (replacement.stopLetter != null) {
        LondonStopDisc(letter = replacement.stopLetter, isClosed = false)
      }
      Text(
        text = TransitEngine.stripRedundantStopSuffix(replacement.name, replacement.stopLetter),
        style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
        color = palette.text,
        maxLines = 1,
        overflow = TextOverflow.Ellipsis
      )
    }
  }
}

@Composable
fun FareBadge(
  fare: JourneyFare?,
  compact: Boolean = false,
  modifier: Modifier = Modifier
) {
  if (fare == null || fare.totalCostPence <= 0) return
  val palette = LocalWaylinePalette.current
  val sub = when {
    fare.isHopperFare -> "Hopper"
    !compact && !fare.chargeLevel.isNullOrBlank() -> fare.chargeLevel
    else -> null
  }
  Row(
    modifier = modifier
      .clip(RoundedCornerShape(9.dp))
      .background(palette.elevated)
      .border(1.dp, palette.hairline, RoundedCornerShape(9.dp))
      .padding(horizontal = 8.dp, vertical = 4.dp),
    verticalAlignment = Alignment.CenterVertically,
    horizontalArrangement = Arrangement.spacedBy(4.dp)
  ) {
    Text(
      text = fare.formattedCost,
      style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold),
      color = palette.text
    )
    if (sub != null) {
      Text(
        text = "· $sub",
        style = MaterialTheme.typography.labelSmall,
        color = palette.subtle
      )
    }
  }
}

@Composable
fun WalkTurnIcon(
  direction: WalkTurnDirection,
  tint: Color,
  modifier: Modifier = Modifier.size(16.dp)
) {
  val icon = when (direction) {
    WalkTurnDirection.LEFT -> Icons.Rounded.TurnLeft
    WalkTurnDirection.RIGHT -> Icons.Rounded.TurnRight
    WalkTurnDirection.SLIGHT_LEFT -> Icons.Rounded.TurnSlightLeft
    WalkTurnDirection.SLIGHT_RIGHT -> Icons.Rounded.TurnSlightRight
    WalkTurnDirection.SHARP_LEFT -> Icons.Rounded.TurnSharpLeft
    WalkTurnDirection.SHARP_RIGHT -> Icons.Rounded.TurnSharpRight
    WalkTurnDirection.UTURN -> Icons.Rounded.UTurnLeft
    else -> Icons.Rounded.Straight
  }
  Icon(imageVector = icon, contentDescription = null, tint = tint, modifier = modifier)
}

@Composable
fun ActiveWalkTurnStrip(
  step: WalkTurnStep,
  nextStep: WalkTurnStep?,
  modifier: Modifier = Modifier
) {
  val palette = LocalWaylinePalette.current
  Row(
    modifier = modifier
      .fillMaxWidth()
      .clip(RoundedCornerShape(14.dp))
      .background(palette.gpsSurface)
      .border(1.dp, LiveGpsBlue.copy(alpha = 0.45f), RoundedCornerShape(14.dp))
      .padding(horizontal = 10.dp, vertical = 9.dp),
    verticalAlignment = Alignment.CenterVertically,
    horizontalArrangement = Arrangement.SpaceBetween
  ) {
    Row(
      modifier = Modifier.weight(1f),
      verticalAlignment = Alignment.CenterVertically,
      horizontalArrangement = Arrangement.spacedBy(10.dp)
    ) {
      Box(
        modifier = Modifier
          .size(32.dp)
          .clip(RoundedCornerShape(10.dp))
          .background(LiveGpsBlue),
        contentAlignment = Alignment.Center
      ) {
        WalkTurnIcon(
          direction = step.turnDirection,
          tint = Color.White,
          modifier = Modifier.size(18.dp)
        )
      }
      Column(modifier = Modifier.weight(1f)) {
        Text(
          text = step.description,
          style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.Bold),
          color = palette.text,
          maxLines = 1,
          overflow = TextOverflow.Ellipsis
        )
        if (nextStep != null) {
          Text(
            text = "Then: ${nextStep.description}",
            style = MaterialTheme.typography.labelSmall,
            color = palette.subtle,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis
          )
        }
      }
    }
    if (step.distanceMetres > 0) {
      Spacer(modifier = Modifier.width(8.dp))
      Box(
        modifier = Modifier
          .clip(RoundedCornerShape(8.dp))
          .background(palette.sheet)
          .padding(horizontal = 8.dp, vertical = 4.dp)
      ) {
        Text(
          text = TransitEngine.formatDistance(step.distanceMetres),
          style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold),
          color = palette.text
        )
      }
    }
  }
}

@Composable
fun VerticalTubeSpine(
  legs: List<JourneyLegModel>,
  activeLegIndex: Int? = null,
  activeWalkStepIndex: Int? = null,
  confirmedStopIndex: Int? = null,
  onSyncStop: ((Int) -> Unit)? = null,
  modifier: Modifier = Modifier
) {
  val palette = LocalWaylinePalette.current
  var expandedStopsLegId by remember { mutableStateOf<String?>(null) }

  Column(
    modifier = modifier.fillMaxWidth(),
    verticalArrangement = Arrangement.spacedBy(2.dp)
  ) {
    legs.forEachIndexed { idx, leg ->
      val prevLeg = legs.getOrNull(idx - 1)
      val nextLeg = legs.getOrNull(idx + 1)
      val isDone = activeLegIndex != null && idx < activeLegIndex
      val isActive = activeLegIndex != null && idx == activeLegIndex
      val lineColor = when {
        isDone -> palette.mutedTrack
        leg.mode == TransportMode.WALK -> LiveGpsBlue
        else -> Color(leg.colorHex)
      }
      val stopsExpanded = expandedStopsLegId == leg.id

      val mergedFromPrev = prevLeg != null && TransitEngine.isSameTransferStop(
        legToName = prevLeg.toName,
        legToStopLetter = prevLeg.toStopLetter,
        nextFromName = leg.fromName,
        nextFromStopLetter = leg.fromStopLetter
      )
      val hideBottomRow = nextLeg != null && TransitEngine.isSameTransferStop(
        legToName = leg.toName,
        legToStopLetter = leg.toStopLetter,
        nextFromName = nextLeg.fromName,
        nextFromStopLetter = nextLeg.fromStopLetter
      )
      val effectiveFromLetter = leg.fromStopLetter ?: if (mergedFromPrev) prevLeg.toStopLetter else null
      val effectiveFromHealth = when {
        leg.boardHealth != StopHealth.CLEAR -> leg.boardHealth
        mergedFromPrev -> prevLeg.alightHealth
        else -> StopHealth.CLEAR
      }
      val departClock = TransitEngine.formatClockTime(leg.departTime)
      val arriveClock = TransitEngine.formatClockTime(leg.arriveTime)
      val showBottomClock = !hideBottomRow ||
        arriveClock != TransitEngine.formatClockTime(nextLeg.departTime)

      Row(
        modifier = Modifier
          .fillMaxWidth()
          .height(IntrinsicSize.Min)
          .clip(RoundedCornerShape(12.dp))
          .background(if (isActive) palette.elevated else Color.Transparent)
          .padding(
            horizontal = if (isActive) 10.dp else 4.dp,
            vertical = if (isActive) 8.dp else 4.dp
          ),
        horizontalArrangement = Arrangement.spacedBy(12.dp)
      ) {
        Column(
          modifier = Modifier
            .width(44.dp)
            .fillMaxHeight()
            .padding(top = 1.dp, bottom = if (hideBottomRow) 6.dp else 10.dp),
          verticalArrangement = Arrangement.SpaceBetween
        ) {
          Text(
            text = departClock,
            style = MaterialTheme.typography.labelSmall,
            color = if (isDone) palette.mutedTrack else palette.subtle,
            maxLines = 1,
            softWrap = false
          )
          if (showBottomClock) {
            Text(
              text = arriveClock,
              style = MaterialTheme.typography.labelSmall,
              color = if (isDone) palette.mutedTrack else palette.subtle,
              maxLines = 1,
              softWrap = false
            )
          }
        }

        Column(
          horizontalAlignment = Alignment.CenterHorizontally,
          modifier = Modifier
            .fillMaxHeight()
            .padding(top = 3.dp, bottom = if (hideBottomRow) 0.dp else 10.dp)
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
          if (!hideBottomRow) {
            Box(
              modifier = Modifier
                .size(10.dp)
                .clip(CircleShape)
                .background(lineColor)
            )
          }
        }

        Column(
          modifier = Modifier
            .weight(1f)
            .padding(bottom = if (hideBottomRow) 12.dp else 8.dp),
          verticalArrangement = Arrangement.spacedBy(7.dp)
        ) {
          Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp)
          ) {
            Text(
              text = TransitEngine.stripRedundantStopSuffix(leg.fromName, effectiveFromLetter),
              style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.SemiBold),
              color = if (isDone) palette.subtle else palette.text,
              maxLines = 1,
              overflow = TextOverflow.Ellipsis,
              modifier = Modifier.weight(1f, fill = false)
            )
            effectiveFromLetter?.let {
              LondonStopDisc(letter = it, isClosed = effectiveFromHealth == StopHealth.CLOSED)
            }
            StopHealthGlyph(effectiveFromHealth)
          }

          val canExpand = leg.intermediateStops.isNotEmpty() || (leg.mode == TransportMode.WALK && leg.walkSteps.isNotEmpty())
          Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            modifier = Modifier
              .clip(RoundedCornerShape(8.dp))
              .clickable(enabled = canExpand) {
                expandedStopsLegId = if (stopsExpanded) null else leg.id
              }
              .padding(vertical = 2.dp)
          ) {
            if (leg.mode == TransportMode.WALK) {
              val distPart = leg.distanceMetres?.let { "${TransitEngine.formatDistance(it)} · ${leg.durationMinutes}′" } ?: "${leg.durationMinutes}′"
              val turnsPart = if (leg.walkSteps.isNotEmpty()) " · ${leg.walkSteps.size} ${if (leg.walkSteps.size == 1) "turn" else "turns"}" else ""
              Text(
                text = "$distPart$turnsPart",
                style = MaterialTheme.typography.labelSmall,
                color = palette.subtle
              )
              if (leg.walkSteps.isNotEmpty()) {
                Icon(
                  imageVector = if (stopsExpanded) Icons.Rounded.ExpandLess else Icons.Rounded.ExpandMore,
                  contentDescription = if (stopsExpanded) "Hide walking turns" else "Show walking turns",
                  tint = palette.subtle,
                  modifier = Modifier.size(15.dp)
                )
              }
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

          if (stopsExpanded && leg.mode == TransportMode.WALK && leg.walkSteps.isNotEmpty()) {
            Column(
              modifier = Modifier
                .fillMaxWidth()
                .padding(start = 2.dp, top = 2.dp, bottom = 2.dp),
              verticalArrangement = Arrangement.spacedBy(5.dp)
            ) {
              leg.walkSteps.forEachIndexed { stepIdx, step ->
                val isCurStep = isActive && activeWalkStepIndex == stepIdx
                Row(
                  modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(8.dp))
                    .background(if (isCurStep) palette.gpsSurface else Color.Transparent)
                    .padding(horizontal = 6.dp, vertical = 4.dp),
                  verticalAlignment = Alignment.CenterVertically,
                  horizontalArrangement = Arrangement.SpaceBetween
                ) {
                  Row(
                    modifier = Modifier.weight(1f),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                  ) {
                    WalkTurnIcon(
                      direction = step.turnDirection,
                      tint = if (isCurStep) LiveGpsBlue else palette.subtle,
                      modifier = Modifier.size(14.dp)
                    )
                    Text(
                      text = step.description,
                      style = MaterialTheme.typography.labelSmall.copy(
                        fontWeight = if (isCurStep) FontWeight.SemiBold else FontWeight.Normal
                      ),
                      color = if (isCurStep) palette.text else palette.subtle,
                      maxLines = 1,
                      overflow = TextOverflow.Ellipsis
                    )
                  }
                  if (step.distanceMetres > 0) {
                    Spacer(modifier = Modifier.width(6.dp))
                    Text(
                      text = TransitEngine.formatDistance(step.distanceMetres),
                      style = MaterialTheme.typography.labelSmall,
                      color = palette.subtle
                    )
                  }
                }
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
              leg.intermediateStops.forEachIndexed { sIdx, stop ->
                val canSync = isActive && onSyncStop != null && leg.mode != TransportMode.WALK
                val isPassed = isActive && confirmedStopIndex != null && sIdx <= confirmedStopIndex
                Row(
                  modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(8.dp))
                    .then(
                      if (canSync && onSyncStop != null) {
                        Modifier.clickable { onSyncStop(sIdx) }.padding(horizontal = 6.dp, vertical = 4.dp)
                      } else {
                        Modifier
                      }
                    ),
                  verticalAlignment = Alignment.CenterVertically,
                  horizontalArrangement = Arrangement.SpaceBetween
                ) {
                  Row(
                    modifier = Modifier.weight(1f),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                  ) {
                    Box(
                      modifier = Modifier
                        .size(5.dp)
                        .clip(CircleShape)
                        .background(if (isPassed) StatusClear else lineColor)
                    )
                    Text(
                      text = stop.name,
                      style = MaterialTheme.typography.labelSmall.copy(
                        fontWeight = if (canSync && !isPassed) FontWeight.Medium else FontWeight.Normal
                      ),
                      color = if (canSync && !isPassed) palette.text else palette.subtle,
                      maxLines = 1,
                      overflow = TextOverflow.Ellipsis
                    )
                  }
                  if (canSync) {
                    Spacer(modifier = Modifier.width(6.dp))
                    Text(
                      text = if (isPassed) "Passed" else "Tap to sync",
                      style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold),
                      color = if (isPassed) StatusClear else LiveGpsBlue
                    )
                  }
                }
              }
            }
          }

          if (!hideBottomRow) {
            Row(
              verticalAlignment = Alignment.CenterVertically,
              horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
              Text(
                text = TransitEngine.stripRedundantStopSuffix(leg.toName, leg.toStopLetter),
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
