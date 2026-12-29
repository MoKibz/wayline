package uk.wayline.app.ui.components

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.sin
import uk.wayline.app.domain.RewardZoneEngine

private data class ButterflySpec(
  val phaseOffset: Float,
  val orbitSpeed: Float,
  val radiusXScale: Float,
  val radiusYScale: Float,
  val wobbleAmp: Float,
  val wobbleFreq: Float,
  val flapFreq: Float,
  val sizeDp: Float,
  val primaryColor: Color,
  val secondaryColor: Color,
  val accentColor: Color,
  val clockwise: Boolean
)

private val ORBIT_BUTTERFLIES = listOf(
  ButterflySpec(
    phaseOffset = 0.25f,
    orbitSpeed = 0.56f,
    radiusXScale = 1.08f,
    radiusYScale = 1.06f,
    wobbleAmp = 14f,
    wobbleFreq = 1.9f,
    flapFreq = 14.5f,
    sizeDp = 30f,
    primaryColor = Color(0xFFF472B6),
    secondaryColor = Color(0xFFFCE7F3),
    accentColor = Color(0xFFBE185D),
    clockwise = true
  ),
  ButterflySpec(
    phaseOffset = 1.32f,
    orbitSpeed = 0.44f,
    radiusXScale = 1.15f,
    radiusYScale = 1.12f,
    wobbleAmp = 18f,
    wobbleFreq = 1.4f,
    flapFreq = 12.2f,
    sizeDp = 26f,
    primaryColor = Color(0xFFEC4899),
    secondaryColor = Color(0xFFFBCFE8),
    accentColor = Color(0xFFFDE68A),
    clockwise = false
  ),
  ButterflySpec(
    phaseOffset = 2.40f,
    orbitSpeed = 0.62f,
    radiusXScale = 1.04f,
    radiusYScale = 1.14f,
    wobbleAmp = 12f,
    wobbleFreq = 2.2f,
    flapFreq = 16.0f,
    sizeDp = 24f,
    primaryColor = Color(0xFFF9A8D4),
    secondaryColor = Color(0xFFFFF1F2),
    accentColor = Color(0xFFDB2777),
    clockwise = true
  ),
  ButterflySpec(
    phaseOffset = 3.55f,
    orbitSpeed = 0.49f,
    radiusXScale = 1.14f,
    radiusYScale = 1.05f,
    wobbleAmp = 16f,
    wobbleFreq = 1.7f,
    flapFreq = 13.4f,
    sizeDp = 28f,
    primaryColor = Color(0xFFFB7185),
    secondaryColor = Color(0xFFFFE4E6),
    accentColor = Color(0xFF9D174D),
    clockwise = false
  ),
  ButterflySpec(
    phaseOffset = 4.65f,
    orbitSpeed = 0.52f,
    radiusXScale = 1.09f,
    radiusYScale = 1.16f,
    wobbleAmp = 15f,
    wobbleFreq = 2.0f,
    flapFreq = 15.2f,
    sizeDp = 22f,
    primaryColor = Color(0xFFE879F9),
    secondaryColor = Color(0xFFFAE8FF),
    accentColor = Color(0xFFBE185D),
    clockwise = true
  ),
  ButterflySpec(
    phaseOffset = 5.55f,
    orbitSpeed = 0.41f,
    radiusXScale = 1.16f,
    radiusYScale = 1.09f,
    wobbleAmp = 13f,
    wobbleFreq = 1.5f,
    flapFreq = 11.8f,
    sizeDp = 25f,
    primaryColor = Color(0xFFF43F5E),
    secondaryColor = Color(0xFFFBCFE8),
    accentColor = Color(0xFFFDF2F8),
    clockwise = false
  )
)

/**
 * Persistent decorated top-of-screen banner pill that remains accessible after the
 * British Library / E7 9DY reward popup is unlocked and dismissed, so the user can reopen it anytime.
 */
@Composable
fun RewardTopReopenPill(
  zoneLabel: String?,
  isDark: Boolean,
  reducedMotion: Boolean,
  onClick: () -> Unit,
  modifier: Modifier = Modifier
) {
  var timeSec by remember { mutableFloatStateOf(0f) }
  LaunchedEffect(reducedMotion) {
    if (reducedMotion) return@LaunchedEffect
    var startNs = 0L
    while (true) {
      withFrameNanos { frameNs ->
        if (startNs == 0L) startNs = frameNs
        timeSec = (frameNs - startNs) / 1_000_000_000f
      }
    }
  }

  val bgBrush = if (isDark) {
    Brush.horizontalGradient(listOf(Color(0xFF3E192D), Color(0xFF2D1222), Color(0xFF3A172B)))
  } else {
    Brush.horizontalGradient(listOf(Color(0xFFFFF1F6), Color(0xFFFFE4EF), Color(0xFFFFF1F6)))
  }
  val borderColor = if (isDark) Color(0xFFF472B6).copy(alpha = 0.72f) else Color(0xFFF472B6)
  val titleColor = if (isDark) Color(0xFFFCE7F3) else Color(0xFF831843)
  val pillBg = if (isDark) Color(0xFFEC4899).copy(alpha = 0.25f) else Color(0xFFFBCFE8)
  val pillText = if (isDark) Color(0xFFFBCFE8) else Color(0xFF9D174D)

  Surface(
    modifier = modifier
      .fillMaxWidth()
      .shadow(8.dp, RoundedCornerShape(999.dp), ambientColor = Color(0x66EC4899), spotColor = Color(0x66EC4899))
      .clip(RoundedCornerShape(999.dp))
      .background(bgBrush)
      .border(1.25.dp, borderColor, RoundedCornerShape(999.dp))
      .waylineTactileClick(onClick = onClick)
      .semantics {
        contentDescription = "Open your arrival reward message"
      },
    color = Color.Transparent,
    shape = RoundedCornerShape(999.dp)
  ) {
    Row(
      modifier = Modifier
        .fillMaxWidth()
        .padding(horizontal = 12.dp, vertical = 9.dp),
      verticalAlignment = Alignment.CenterVertically,
      horizontalArrangement = Arrangement.spacedBy(9.dp)
    ) {
      // Mini pink silk bow & rose emblem
      Canvas(modifier = Modifier.size(26.dp)) {
        drawPinkRose(
          center = Offset(size.width * 0.5f, size.height * 0.55f),
          radius = size.minDimension * 0.36f,
          leafAngleDeg = -35f
        )
        drawSilkBow(
          center = Offset(size.width * 0.5f, size.height * 0.24f),
          width = size.width * 0.72f,
          height = size.height * 0.36f
        )
      }

      Column(modifier = Modifier.weight(1f)) {
        Text(
          text = "You're in the right place",
          style = MaterialTheme.typography.labelLarge.copy(
            fontWeight = FontWeight.Bold,
            fontSize = 13.sp
          ),
          color = titleColor,
          maxLines = 1,
          overflow = TextOverflow.Ellipsis
        )
        Text(
          text = zoneLabel?.let { "$it · Tap to open reward" } ?: "Tap to view your reward",
          style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.sp),
          color = titleColor.copy(alpha = 0.78f),
          maxLines = 1,
          overflow = TextOverflow.Ellipsis
        )
      }

      // Gently fluttering mini butterfly + "Open" chip
      Row(
        modifier = Modifier
          .clip(RoundedCornerShape(999.dp))
          .background(pillBg)
          .padding(horizontal = 8.dp, vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(4.dp)
      ) {
        Canvas(modifier = Modifier.size(18.dp)) {
          val flap = if (reducedMotion) 0.92f else 0.32f + 0.68f * abs(sin(timeSec * 8.5f))
          drawSwallowtailButterfly(
            center = Offset(size.width / 2f, size.height / 2f),
            wingRadius = size.minDimension * 0.48f,
            headingDeg = -18f,
            flapScale = flap,
            primary = Color(0xFFEC4899),
            secondary = Color(0xFFFCE7F3),
            accent = Color(0xFF9D174D)
          )
        }
        Text(
          text = "Open",
          style = MaterialTheme.typography.labelSmall.copy(
            fontWeight = FontWeight.ExtraBold,
            fontSize = 11.sp
          ),
          color = pillText
        )
      }
    }
  }
}

/**
 * Decorated animated arrival popup framed with lush pink roses, satin silk bows,
 * and 6 swallowtail butterflies orbiting and fluttering smoothly around the card.
 */
@Composable
fun RewardFloralPopup(
  zoneLabel: String?,
  isDark: Boolean,
  reducedMotion: Boolean,
  onDismiss: () -> Unit
) {
  val haptic = LocalHapticFeedback.current
  val entranceScale = remember { Animatable(if (reducedMotion) 1f else 0.84f) }
  val entranceAlpha = remember { Animatable(if (reducedMotion) 1f else 0f) }
  var timeSec by remember { mutableFloatStateOf(0f) }
  var cardSizePx by remember { mutableStateOf(IntSize.Zero) }

  LaunchedEffect(Unit) {
    haptic.performHapticFeedback(HapticFeedbackType.LongPress)
    if (!reducedMotion) {
      entranceAlpha.animateTo(1f, tween(260, easing = FastOutSlowInEasing))
    }
  }

  LaunchedEffect(reducedMotion) {
    if (!reducedMotion) {
      entranceScale.animateTo(
        1f,
        spring(dampingRatio = 0.68f, stiffness = Spring.StiffnessMediumLow)
      )
    } else {
      entranceScale.snapTo(1f)
      entranceAlpha.snapTo(1f)
    }
  }

  LaunchedEffect(reducedMotion) {
    if (reducedMotion) return@LaunchedEffect
    var startNs = 0L
    while (true) {
      withFrameNanos { frameNs ->
        if (startNs == 0L) startNs = frameNs
        timeSec = (frameNs - startNs) / 1_000_000_000f
      }
    }
  }

  val cardGradient = if (isDark) {
    Brush.verticalGradient(
      listOf(Color(0xFF331526), Color(0xFF26101D), Color(0xFF1F0C17))
    )
  } else {
    Brush.verticalGradient(
      listOf(Color(0xFFFFFAFC), Color(0xFFFFEEF4), Color(0xFFFFE2EE))
    )
  }
  val titleInk = if (isDark) Color(0xFFFFF1F6) else Color(0xFF500724)
  val subtitleInk = if (isDark) Color(0xFFF9A8D4) else Color(0xFF9D174D)
  val borderRose = if (isDark) Color(0xFFF472B6).copy(alpha = 0.85f) else Color(0xFFF472B6)
  val innerFrameRose = if (isDark) Color(0xFFFBCFE8).copy(alpha = 0.32f) else Color(0xFFF9A8D4).copy(alpha = 0.85f)

  Box(
    modifier = Modifier
      .fillMaxSize()
      .alpha(entranceAlpha.value)
      .background(Color(0x961D0A15))
      .clickable(
        interactionSource = remember { MutableInteractionSource() },
        indication = null,
        onClick = onDismiss
      ),
    contentAlignment = Alignment.Center
  ) {
    // Soft romantic pink radial halo behind the popup
    Canvas(modifier = Modifier.fillMaxSize()) {
      drawCircle(
        brush = Brush.radialGradient(
          colors = listOf(
            Color(0x66F472B6),
            Color(0x28EC4899),
            Color.Transparent
          ),
          center = center,
          radius = size.minDimension * 0.58f
        ),
        center = center,
        radius = size.minDimension * 0.58f
      )
    }

    // Center card container (intercepts clicks so tapping inside card doesn't accidentally dismiss)
    Box(
      modifier = Modifier
        .padding(horizontal = 32.dp)
        .widthIn(max = 342.dp)
        .scale(entranceScale.value)
        .clickable(
          interactionSource = remember { MutableInteractionSource() },
          indication = null,
          onClick = {}
        ),
      contentAlignment = Alignment.TopCenter
    ) {
      // Main floral card shifted slightly down so top silk bow crowns gracefully over the upper edge
      Box(
        modifier = Modifier
          .padding(top = 24.dp)
          .fillMaxWidth()
          .onSizeChanged { cardSizePx = it }
          .shadow(
            elevation = 22.dp,
            shape = RoundedCornerShape(28.dp),
            ambientColor = Color(0x99EC4899),
            spotColor = Color(0x99BE185D)
          )
          .clip(RoundedCornerShape(28.dp))
          .background(cardGradient)
          .border(2.dp, borderRose, RoundedCornerShape(28.dp))
      ) {
        // Botanical inner frame + 4 lush pink rose corner bouquets + dainty bottom satin bows
        Canvas(modifier = Modifier.matchParentSize()) {
          val inset = 9.dp.toPx()
          drawRoundRect(
            color = innerFrameRose,
            topLeft = Offset(inset, inset),
            size = Size(size.width - inset * 2f, size.height - inset * 2f),
            cornerRadius = CornerRadius(20.dp.toPx(), 20.dp.toPx()),
            style = Stroke(width = 1.2.dp.toPx())
          )

          // Top-left pink rose cluster
          drawPinkRose(
            center = Offset(24.dp.toPx(), 26.dp.toPx()),
            radius = 22.dp.toPx(),
            leafAngleDeg = 35f
          )
          drawPinkRose(
            center = Offset(52.dp.toPx(), 18.dp.toPx()),
            radius = 13.dp.toPx(),
            leafAngleDeg = -18f
          )

          // Top-right pink rose cluster (tucked behind close button area gently)
          drawPinkRose(
            center = Offset(size.width - 24.dp.toPx(), 26.dp.toPx()),
            radius = 19.dp.toPx(),
            leafAngleDeg = 145f
          )

          // Bottom-left lush pink rose bouquet + dainty mini bow
          drawPinkRose(
            center = Offset(26.dp.toPx(), size.height - 26.dp.toPx()),
            radius = 23.dp.toPx(),
            leafAngleDeg = -35f
          )
          drawPinkRose(
            center = Offset(56.dp.toPx(), size.height - 18.dp.toPx()),
            radius = 13.dp.toPx(),
            leafAngleDeg = 18f
          )
          drawSilkBow(
            center = Offset(34.dp.toPx(), size.height - 54.dp.toPx()),
            width = 28.dp.toPx(),
            height = 16.dp.toPx()
          )

          // Bottom-right lush pink rose bouquet + dainty mini bow
          drawPinkRose(
            center = Offset(size.width - 26.dp.toPx(), size.height - 26.dp.toPx()),
            radius = 23.dp.toPx(),
            leafAngleDeg = -145f
          )
          drawPinkRose(
            center = Offset(size.width - 56.dp.toPx(), size.height - 18.dp.toPx()),
            radius = 13.dp.toPx(),
            leafAngleDeg = 162f
          )
          drawSilkBow(
            center = Offset(size.width - 34.dp.toPx(), size.height - 54.dp.toPx()),
            width = 28.dp.toPx(),
            height = 16.dp.toPx()
          )
        }

        // Top-right dismiss button
        Surface(
          modifier = Modifier
            .align(Alignment.TopEnd)
            .padding(top = 12.dp, end = 12.dp)
            .size(36.dp)
            .waylineTactileClick(onClick = onDismiss)
            .semantics { contentDescription = "Close reward popup" },
          shape = CircleShape,
          color = if (isDark) Color(0xFF4A1D35).copy(alpha = 0.92f) else Color.White.copy(alpha = 0.92f),
          border = BorderStroke(1.dp, borderRose.copy(alpha = 0.65f)),
          shadowElevation = 4.dp
        ) {
          Box(contentAlignment = Alignment.Center) {
            Icon(
              imageVector = Icons.Rounded.Close,
              contentDescription = null,
              tint = subtitleInk,
              modifier = Modifier.size(18.dp)
            )
          }
        }

        // Centered message typography & bottom dismiss CTA
        Column(
          modifier = Modifier
            .fillMaxWidth()
            .padding(start = 26.dp, end = 26.dp, top = 46.dp, bottom = 28.dp),
          horizontalAlignment = Alignment.CenterHorizontally
        ) {
          // Eyebrow ribbon tag
          Surface(
            shape = RoundedCornerShape(999.dp),
            color = if (isDark) Color(0xFF501B38) else Color(0xFFFCE7F3),
            border = BorderStroke(1.dp, borderRose.copy(alpha = 0.55f))
          ) {
            Text(
              text = "✦  Special Arrival  ✦",
              style = MaterialTheme.typography.labelMedium.copy(
                fontWeight = FontWeight.Bold,
                letterSpacing = 0.8.sp
              ),
              color = subtitleInk,
              modifier = Modifier.padding(horizontal = 14.dp, vertical = 5.dp)
            )
          }

          Spacer(modifier = Modifier.height(18.dp))

          // Exact requested message
          Text(
            text = RewardZoneEngine.REWARD_MESSAGE,
            style = MaterialTheme.typography.headlineSmall.copy(
              fontFamily = FontFamily.Serif,
              fontWeight = FontWeight.SemiBold,
              fontSize = 21.sp,
              lineHeight = 30.sp
            ),
            color = titleInk,
            textAlign = TextAlign.Center
          )

          if (!zoneLabel.isNullOrBlank()) {
            Spacer(modifier = Modifier.height(14.dp))
            Text(
              text = zoneLabel,
              style = MaterialTheme.typography.labelMedium.copy(
                fontWeight = FontWeight.SemiBold,
                letterSpacing = 0.4.sp
              ),
              color = subtitleInk.copy(alpha = 0.85f)
            )
          }

          Spacer(modifier = Modifier.height(22.dp))

          // Dismiss CTA — closes popup and reminds user it stays pinned at top
          Surface(
            modifier = Modifier
              .waylineTactileClick(onClick = onDismiss)
              .shadow(
                elevation = 8.dp,
                shape = RoundedCornerShape(999.dp),
                ambientColor = Color(0x66EC4899),
                spotColor = Color(0x66BE185D)
              ),
            shape = RoundedCornerShape(999.dp),
            color = Color(0xFFDB2777),
            border = BorderStroke(1.dp, Color(0xFFFBCFE8).copy(alpha = 0.7f))
          ) {
            Text(
              text = "Close · Keep at top",
              style = MaterialTheme.typography.labelLarge.copy(
                fontWeight = FontWeight.Bold,
                fontSize = 14.sp
              ),
              color = Color.White,
              modifier = Modifier.padding(horizontal = 24.dp, vertical = 12.dp)
            )
          }
        }
      }

      // Large satin silk ribbon bow crowning the top center of the popup card
      Canvas(
        modifier = Modifier
          .size(width = 112.dp, height = 62.dp)
          .offset(y = (-2).dp)
      ) {
        drawSilkBow(
          center = Offset(size.width / 2f, size.height * 0.44f),
          width = size.width * 0.92f,
          height = size.height * 0.82f
        )
      }
    }

    // Full-screen foreground canvas animating 6 swallowtail butterflies flying smoothly AROUND the popup
    Canvas(modifier = Modifier.fillMaxSize()) {
      val halfW = if (cardSizePx.width > 0) cardSizePx.width / 2f else 150.dp.toPx()
      val halfH = if (cardSizePx.height > 0) cardSizePx.height / 2f else 180.dp.toPx()
      val centerPt = Offset(size.width / 2f, size.height / 2f + 12.dp.toPx())
      val t = if (reducedMotion) 0f else timeSec

      // Subtle rose-gold twinkling sparkles drifting around the floral perimeter
      for (i in 0 until 14) {
        val angle = (i * 2.0 * PI / 14.0).toFloat() + t * 0.18f
        val rX = halfW + 18.dp.toPx() + sin(t * 1.4f + i) * 14.dp.toPx()
        val rY = halfH + 26.dp.toPx() + cos(t * 1.1f + i * 1.7f) * 14.dp.toPx()
        val sx = centerPt.x + cos(angle) * rX
        val sy = centerPt.y + sin(angle) * rY
        val twinkle = if (reducedMotion) 0.55f else 0.25f + 0.75f * abs(sin(t * 2.6f + i * 0.9f))
        drawSparkleStar(
          center = Offset(sx, sy),
          radius = (3.2f + (i % 3) * 1.3f).dp.toPx(),
          color = if (i % 2 == 0) Color(0xFFFBCFE8).copy(alpha = twinkle * 0.9f)
          else Color(0xFFFDE68A).copy(alpha = twinkle * 0.85f)
        )
      }

      // 6 animated butterflies orbiting around the popup card
      for (spec in ORBIT_BUTTERFLIES) {
        val dir = if (spec.clockwise) 1f else -1f
        val theta = spec.phaseOffset + dir * t * spec.orbitSpeed
        val dt = 0.04f
        val thetaNext = spec.phaseOffset + dir * (t + dt) * spec.orbitSpeed

        fun samplePos(ang: Float, timeVal: Float): Offset {
          val wobble = sin(timeVal * spec.wobbleFreq + spec.phaseOffset) * spec.wobbleAmp.dp.toPx()
          val rx = halfW * spec.radiusXScale + 14.dp.toPx() + wobble
          val ry = halfH * spec.radiusYScale + 22.dp.toPx() + wobble * 0.85f
          // Soft super-ellipse shaping so butterflies hug the rounded rectangle silhouette of the popup
          val c = cos(ang)
          val s = sin(ang)
          val x = centerPt.x + c * rx + sin(ang * 2f) * 10.dp.toPx()
          val y = centerPt.y + s * ry + cos(ang * 2f) * 8.dp.toPx()
          return Offset(x, y)
        }

        val pos = samplePos(theta, t)
        val nextPos = samplePos(thetaNext, t + dt)
        val headingDeg = if (reducedMotion) {
          (spec.phaseOffset * 57.3f) % 360f
        } else {
          (Math.toDegrees(atan2((nextPos.y - pos.y).toDouble(), (nextPos.x - pos.x).toDouble())).toFloat() + 90f)
        }
        val flap = if (reducedMotion) {
          0.92f
        } else {
          0.22f + 0.78f * abs(sin(t * spec.flapFreq + spec.phaseOffset * 2f))
        }

        // Delicate fairy-dust trail dot just behind each flying butterfly
        if (!reducedMotion) {
          val trailPos = samplePos(theta - dir * 0.14f, (t - 0.22f).coerceAtLeast(0f))
          drawCircle(
            color = spec.secondaryColor.copy(alpha = 0.55f),
            radius = 2.4.dp.toPx(),
            center = trailPos
          )
        }

        drawSwallowtailButterfly(
          center = pos,
          wingRadius = (spec.sizeDp * 0.5f).dp.toPx(),
          headingDeg = headingDeg,
          flapScale = flap,
          primary = spec.primaryColor,
          secondary = spec.secondaryColor,
          accent = spec.accentColor
        )
      }
    }
  }
}

private fun DrawScope.drawPinkRose(
  center: Offset,
  radius: Float,
  leafAngleDeg: Float
) {
  // Fan of 3 soft sage eucalyptus leaves behind the rose
  val leafAngles = listOf(leafAngleDeg - 28f, leafAngleDeg, leafAngleDeg + 30f)
  for ((idx, angle) in leafAngles.withIndex()) {
    rotate(degrees = angle, pivot = center) {
      val leafLen = radius * (if (idx == 1) 1.55f else 1.32f)
      val leafW = radius * 0.44f
      val leafPath = Path().apply {
        moveTo(center.x, center.y)
        cubicTo(
          center.x + leafLen * 0.35f, center.y - leafW,
          center.x + leafLen * 0.85f, center.y - leafW * 0.55f,
          center.x + leafLen, center.y
        )
        cubicTo(
          center.x + leafLen * 0.85f, center.y + leafW * 0.55f,
          center.x + leafLen * 0.35f, center.y + leafW,
          center.x, center.y
        )
        close()
      }
      drawPath(
        path = leafPath,
        brush = Brush.linearGradient(
          colors = listOf(Color(0xFF059669), Color(0xFF34D399), Color(0xFF6EE7B7)),
          start = center,
          end = Offset(center.x + leafLen, center.y)
        )
      )
      drawLine(
        color = Color(0xFFA7F3D0).copy(alpha = 0.65f),
        start = center,
        end = Offset(center.x + leafLen * 0.82f, center.y),
        strokeWidth = (radius * 0.05f).coerceAtLeast(1f),
        cap = StrokeCap.Round
      )
    }
  }

  // Soft blush backing bloom
  drawCircle(
    color = Color(0xFFFCE7F3),
    radius = radius * 0.96f,
    center = center
  )

  // Outer 5 soft blush-pink petals
  for (i in 0 until 5) {
    rotate(degrees = i * 72f + 12f, pivot = center) {
      val petalCenter = Offset(center.x, center.y - radius * 0.44f)
      drawCircle(
        brush = Brush.radialGradient(
          colors = listOf(Color(0xFFFCE7F3), Color(0xFFF9A8D4), Color(0xFFF472B6)),
          center = petalCenter,
          radius = radius * 0.62f
        ),
        radius = radius * 0.54f,
        center = petalCenter
      )
      drawCircle(
        color = Color.White.copy(alpha = 0.48f),
        radius = radius * 0.54f,
        center = petalCenter,
        style = Stroke(width = (radius * 0.045f).coerceAtLeast(0.8f))
      )
    }
  }

  // Middle 5 richer rose petals
  for (i in 0 until 5) {
    rotate(degrees = i * 72f + 46f, pivot = center) {
      val petalCenter = Offset(center.x, center.y - radius * 0.27f)
      drawCircle(
        brush = Brush.radialGradient(
          colors = listOf(Color(0xFFF9A8D4), Color(0xFFEC4899), Color(0xFFDB2777)),
          center = petalCenter,
          radius = radius * 0.42f
        ),
        radius = radius * 0.38f,
        center = petalCenter
      )
    }
  }

  // Velvet rosebud swirl heart
  drawCircle(
    brush = Brush.radialGradient(
      colors = listOf(Color(0xFF9D174D), Color(0xFFBE185D), Color(0xFFEC4899)),
      center = center,
      radius = radius * 0.34f
    ),
    radius = radius * 0.31f,
    center = center
  )
  // Delicate spiral highlight inside the rose heart
  val swirl = Path().apply {
    moveTo(center.x - radius * 0.14f, center.y)
    cubicTo(
      center.x - radius * 0.12f, center.y - radius * 0.18f,
      center.x + radius * 0.18f, center.y - radius * 0.16f,
      center.x + radius * 0.14f, center.y + radius * 0.06f
    )
    cubicTo(
      center.x + radius * 0.10f, center.y + radius * 0.20f,
      center.x - radius * 0.14f, center.y + radius * 0.18f,
      center.x - radius * 0.06f, center.y + radius * 0.02f
    )
  }
  drawPath(
    path = swirl,
    color = Color(0xFFFCE7F3).copy(alpha = 0.72f),
    style = Stroke(width = (radius * 0.07f).coerceAtLeast(1.1f), cap = StrokeCap.Round)
  )
}

private fun DrawScope.drawSilkBow(
  center: Offset,
  width: Float,
  height: Float
) {
  val halfW = width * 0.5f
  val halfH = height * 0.5f

  // Left & right trailing ribbon tails with swallowtail V-notches
  for (sign in listOf(-1f, 1f)) {
    val tail = Path().apply {
      moveTo(center.x + sign * width * 0.04f, center.y + height * 0.08f)
      cubicTo(
        center.x + sign * halfW * 0.42f, center.y + halfH * 0.42f,
        center.x + sign * halfW * 0.68f, center.y + halfH * 0.85f,
        center.x + sign * halfW * 0.78f, center.y + halfH * 1.18f
      )
      lineTo(center.x + sign * halfW * 0.52f, center.y + halfH * 0.96f)
      lineTo(center.x + sign * halfW * 0.42f, center.y + halfH * 1.24f)
      cubicTo(
        center.x + sign * halfW * 0.28f, center.y + halfH * 0.86f,
        center.x + sign * halfW * 0.14f, center.y + halfH * 0.48f,
        center.x, center.y + height * 0.12f
      )
      close()
    }
    drawPath(
      path = tail,
      brush = Brush.linearGradient(
        colors = listOf(Color(0xFFBE185D), Color(0xFFEC4899), Color(0xFFF9A8D4)),
        start = center,
        end = Offset(center.x + sign * halfW * 0.78f, center.y + halfH * 1.2f)
      )
    )
    drawPath(
      path = tail,
      color = Color(0xFF9D174D).copy(alpha = 0.45f),
      style = Stroke(width = (width * 0.018f).coerceAtLeast(1f), join = StrokeJoin.Round)
    )
  }

  // Billowing left & right satin bow loops
  for (sign in listOf(-1f, 1f)) {
    val loop = Path().apply {
      moveTo(center.x, center.y)
      cubicTo(
        center.x + sign * halfW * 0.42f, center.y - halfH * 1.05f,
        center.x + sign * halfW * 1.08f, center.y - halfH * 0.72f,
        center.x + sign * halfW * 0.98f, center.y + halfH * 0.06f
      )
      cubicTo(
        center.x + sign * halfW * 0.92f, center.y + halfH * 0.72f,
        center.x + sign * halfW * 0.32f, center.y + halfH * 0.52f,
        center.x, center.y + halfH * 0.14f
      )
      close()
    }
    drawPath(
      path = loop,
      brush = Brush.radialGradient(
        colors = listOf(Color(0xFFFCE7F3), Color(0xFFF472B6), Color(0xFFDB2777)),
        center = Offset(center.x + sign * halfW * 0.52f, center.y - halfH * 0.18f),
        radius = halfW * 0.85f
      )
    )
    // Inner satin crease fold shadow
    val crease = Path().apply {
      moveTo(center.x + sign * halfW * 0.12f, center.y + halfH * 0.02f)
      cubicTo(
        center.x + sign * halfW * 0.45f, center.y - halfH * 0.16f,
        center.x + sign * halfW * 0.68f, center.y - halfH * 0.08f,
        center.x + sign * halfW * 0.76f, center.y + halfH * 0.08f
      )
    }
    drawPath(
      path = crease,
      color = Color(0xFF9D174D).copy(alpha = 0.55f),
      style = Stroke(width = (height * 0.06f).coerceAtLeast(1.1f), cap = StrokeCap.Round)
    )
    drawPath(
      path = loop,
      color = Color(0xFFBE185D).copy(alpha = 0.55f),
      style = Stroke(width = (width * 0.018f).coerceAtLeast(1f))
    )
  }

  // Center knotted silk ribbon core
  val knotW = width * 0.22f
  val knotH = height * 0.36f
  drawRoundRect(
    brush = Brush.verticalGradient(
      colors = listOf(Color(0xFFFBCFE8), Color(0xFFEC4899), Color(0xFFBE185D)),
      startY = center.y - knotH / 2f,
      endY = center.y + knotH / 2f
    ),
    topLeft = Offset(center.x - knotW / 2f, center.y - knotH / 2f),
    size = Size(knotW, knotH),
    cornerRadius = CornerRadius(knotW * 0.42f, knotW * 0.42f)
  )
  drawRoundRect(
    color = Color(0xFF9D174D).copy(alpha = 0.5f),
    topLeft = Offset(center.x - knotW / 2f, center.y - knotH / 2f),
    size = Size(knotW, knotH),
    cornerRadius = CornerRadius(knotW * 0.42f, knotW * 0.42f),
    style = Stroke(width = (width * 0.016f).coerceAtLeast(0.9f))
  )
}

private fun DrawScope.drawSwallowtailButterfly(
  center: Offset,
  wingRadius: Float,
  headingDeg: Float,
  flapScale: Float,
  primary: Color,
  secondary: Color,
  accent: Color
) {
  withTransform({
    translate(left = center.x, top = center.y)
    rotate(degrees = headingDeg, pivot = Offset.Zero)
  }) {
    // Symmetric left & right wings compressed smoothly by flapScale for realistic 3D wingbeat
    for (sign in listOf(-1f, 1f)) {
      withTransform({
        scale(scaleX = sign * flapScale, scaleY = 1f, pivot = Offset.Zero)
      }) {
        // Upper forewing
        val forewing = Path().apply {
          moveTo(0f, -wingRadius * 0.12f)
          cubicTo(
            wingRadius * 0.35f, -wingRadius * 1.15f,
            wingRadius * 1.25f, -wingRadius * 0.92f,
            wingRadius * 1.04f, -wingRadius * 0.12f
          )
          cubicTo(
            wingRadius * 0.92f, wingRadius * 0.18f,
            wingRadius * 0.35f, wingRadius * 0.18f,
            0f, wingRadius * 0.06f
          )
          close()
        }
        drawPath(
          path = forewing,
          brush = Brush.radialGradient(
            colors = listOf(secondary, primary, accent),
            center = Offset(wingRadius * 0.45f, -wingRadius * 0.32f),
            radius = wingRadius * 0.95f
          )
        )
        drawPath(
          path = forewing,
          color = accent.copy(alpha = 0.55f),
          style = Stroke(width = (wingRadius * 0.07f).coerceAtLeast(0.8f))
        )

        // Lower hindwing
        val hindwing = Path().apply {
          moveTo(0f, wingRadius * 0.04f)
          cubicTo(
            wingRadius * 0.72f, wingRadius * 0.08f,
            wingRadius * 0.94f, wingRadius * 0.68f,
            wingRadius * 0.56f, wingRadius * 0.94f
          )
          cubicTo(
            wingRadius * 0.28f, wingRadius * 1.06f,
            wingRadius * 0.06f, wingRadius * 0.62f,
            0f, wingRadius * 0.32f
          )
          close()
        }
        drawPath(
          path = hindwing,
          brush = Brush.radialGradient(
            colors = listOf(secondary, primary),
            center = Offset(wingRadius * 0.36f, wingRadius * 0.46f),
            radius = wingRadius * 0.72f
          )
        )

        // Pearlescent shimmer spots on wingtips
        drawCircle(
          color = Color.White.copy(alpha = 0.85f),
          radius = wingRadius * 0.12f,
          center = Offset(wingRadius * 0.68f, -wingRadius * 0.42f)
        )
        drawCircle(
          color = Color.White.copy(alpha = 0.75f),
          radius = wingRadius * 0.09f,
          center = Offset(wingRadius * 0.46f, wingRadius * 0.52f)
        )
      }
    }

    // Slender dark-rose body
    drawLine(
      color = Color(0xFF500724),
      start = Offset(0f, -wingRadius * 0.42f),
      end = Offset(0f, wingRadius * 0.52f),
      strokeWidth = (wingRadius * 0.14f).coerceAtLeast(1.4f),
      cap = StrokeCap.Round
    )
    // Delicate curled antennae
    for (sign in listOf(-1f, 1f)) {
      val antenna = Path().apply {
        moveTo(0f, -wingRadius * 0.40f)
        quadraticTo(
          sign * wingRadius * 0.16f, -wingRadius * 0.72f,
          sign * wingRadius * 0.30f, -wingRadius * 0.78f
        )
      }
      drawPath(
        path = antenna,
        color = Color(0xFF500724).copy(alpha = 0.85f),
        style = Stroke(width = (wingRadius * 0.06f).coerceAtLeast(0.8f), cap = StrokeCap.Round)
      )
    }
  }
}

private fun DrawScope.drawSparkleStar(center: Offset, radius: Float, color: Color) {
  val path = Path().apply {
    moveTo(center.x, center.y - radius)
    quadraticTo(center.x, center.y, center.x + radius, center.y)
    quadraticTo(center.x, center.y, center.x, center.y + radius)
    quadraticTo(center.x, center.y, center.x - radius, center.y)
    quadraticTo(center.x, center.y, center.x, center.y - radius)
    close()
  }
  drawPath(path = path, color = color)
}
