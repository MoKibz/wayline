package uk.wayline.app.ui.components

import android.app.TimePickerDialog
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Schedule
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import java.util.Locale
import uk.wayline.app.domain.RewardLiveConfig
import uk.wayline.app.domain.RewardZoneEngine
import uk.wayline.app.ui.theme.LocalWaylinePalette
import uk.wayline.app.ui.theme.StatusClear
import uk.wayline.app.ui.theme.StatusClosed

/**
 * Hidden creator-only control dialog (unlocked via 5 taps on the Settings footer + server PIN).
 * Lets the creator push a live "wait until HH:mm" timer & custom note to their partner's app.
 */
@Composable
fun CreatorRewardDialog(
  currentConfig: RewardLiveConfig,
  unlockedPin: String?,
  busy: Boolean,
  error: String?,
  savedNotice: String?,
  onUnlock: (String) -> Unit,
  onSave: (waitUntil: String?, customText: String) -> Unit,
  onPreview: () -> Unit,
  onDismiss: () -> Unit
) {
  val palette = LocalWaylinePalette.current
  val context = LocalContext.current

  var pinInput by remember { mutableStateOf("") }
  var waitEnabled by remember(currentConfig.waitUntil) { mutableStateOf(!currentConfig.waitUntil.isNullOrBlank()) }
  var waitTime by remember(currentConfig.waitUntil) {
    mutableStateOf(currentConfig.waitUntil ?: RewardZoneEngine.londonTimePlusMinutes(15))
  }
  var customText by remember(currentConfig.customText) { mutableStateOf(currentConfig.customText) }

  LaunchedEffect(unlockedPin) {
    if (unlockedPin != null) {
      waitEnabled = !currentConfig.waitUntil.isNullOrBlank()
      waitTime = currentConfig.waitUntil ?: RewardZoneEngine.londonTimePlusMinutes(15)
      customText = currentConfig.customText
    }
  }

  Dialog(
    onDismissRequest = onDismiss,
    properties = DialogProperties(usePlatformDefaultWidth = false)
  ) {
    Surface(
      modifier = Modifier
        .fillMaxWidth()
        .padding(horizontal = 20.dp),
      shape = RoundedCornerShape(24.dp),
      color = palette.sheet,
      border = BorderStroke(1.dp, palette.hairline),
      shadowElevation = 18.dp
    ) {
      Column(
        modifier = Modifier
          .fillMaxWidth()
          .verticalScroll(rememberScrollState())
          .padding(18.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
      ) {
        Row(
          modifier = Modifier.fillMaxWidth(),
          horizontalArrangement = Arrangement.SpaceBetween,
          verticalAlignment = Alignment.CenterVertically
        ) {
          Column(modifier = Modifier.weight(1f)) {
            Text(
              text = "Creator message control",
              style = MaterialTheme.typography.titleMedium.copy(fontWeight = FontWeight.Bold),
              color = palette.text
            )
            Text(
              text = "Live timer & note synced to your partner's card",
              style = MaterialTheme.typography.labelSmall,
              color = palette.subtle
            )
          }
          Box(
            modifier = Modifier
              .size(36.dp)
              .clip(RoundedCornerShape(999.dp))
              .background(palette.elevated)
              .clickable(onClick = onDismiss),
            contentAlignment = Alignment.Center
          ) {
            Icon(
              imageVector = Icons.Rounded.Close,
              contentDescription = "Close creator menu",
              tint = palette.subtle,
              modifier = Modifier.size(18.dp)
            )
          }
        }

        if (unlockedPin == null) {
          Box(
            modifier = Modifier
              .fillMaxWidth()
              .clip(RoundedCornerShape(14.dp))
              .background(palette.elevated)
              .border(1.dp, palette.hairline, RoundedCornerShape(14.dp))
              .padding(horizontal = 14.dp, vertical = 13.dp)
          ) {
            if (pinInput.isEmpty()) {
              Text(
                text = "Enter creator passcode",
                style = MaterialTheme.typography.bodyMedium,
                color = palette.subtle
              )
            }
            BasicTextField(
              value = pinInput,
              onValueChange = { pinInput = it.take(16) },
              singleLine = true,
              visualTransformation = PasswordVisualTransformation(),
              keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.NumberPassword),
              textStyle = MaterialTheme.typography.bodyMedium.copy(
                color = palette.text,
                fontWeight = FontWeight.SemiBold
              ),
              cursorBrush = SolidColor(Color(0xFFDB2777)),
              modifier = Modifier.fillMaxWidth()
            )
          }

          if (!error.isNullOrBlank()) {
            Text(
              text = error,
              style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
              color = StatusClosed
            )
          }

          Surface(
            modifier = Modifier
              .fillMaxWidth()
              .clip(RoundedCornerShape(14.dp))
              .clickable(enabled = !busy) { onUnlock(pinInput) },
            shape = RoundedCornerShape(14.dp),
            color = Color(0xFFDB2777)
          ) {
            Row(
              modifier = Modifier.padding(vertical = 13.dp),
              horizontalArrangement = Arrangement.Center,
              verticalAlignment = Alignment.CenterVertically
            ) {
              if (busy) {
                CircularProgressIndicator(
                  color = Color.White,
                  strokeWidth = 2.dp,
                  modifier = Modifier.size(16.dp)
                )
                Spacer(modifier = Modifier.width(8.dp))
              }
              Text(
                text = if (busy) "Checking…" else "Unlock creator menu",
                style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.Bold),
                color = Color.White
              )
            }
          }
        } else {
          // Wait until HH:mm timer section
          Column(
            modifier = Modifier
              .fillMaxWidth()
              .clip(RoundedCornerShape(16.dp))
              .background(palette.elevated)
              .border(1.dp, palette.hairline, RoundedCornerShape(16.dp))
              .padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
          ) {
            Row(
              modifier = Modifier.fillMaxWidth(),
              horizontalArrangement = Arrangement.SpaceBetween,
              verticalAlignment = Alignment.CenterVertically
            ) {
              Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp)
              ) {
                Icon(
                  imageVector = Icons.Rounded.Schedule,
                  contentDescription = null,
                  tint = Color(0xFFDB2777),
                  modifier = Modifier.size(17.dp)
                )
                Text(
                  text = "Show \"wait until hh:mm\"",
                  style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.Bold),
                  color = palette.text
                )
              }
              Surface(
                modifier = Modifier
                  .clip(RoundedCornerShape(999.dp))
                  .clickable { waitEnabled = !waitEnabled },
                shape = RoundedCornerShape(999.dp),
                color = if (waitEnabled) Color(0xFFDB2777) else palette.sheet
              ) {
                Text(
                  text = if (waitEnabled) "On" else "Off",
                  style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.Bold),
                  color = if (waitEnabled) Color.White else palette.subtle,
                  modifier = Modifier.padding(horizontal = 12.dp, vertical = 5.dp)
                )
              }
            }

            if (waitEnabled) {
              Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically
              ) {
                Surface(
                  modifier = Modifier
                    .weight(1f)
                    .clip(RoundedCornerShape(12.dp))
                    .clickable {
                      val parts = waitTime.split(":")
                      val initH = parts.getOrNull(0)?.toIntOrNull() ?: 12
                      val initM = parts.getOrNull(1)?.toIntOrNull() ?: 0
                      TimePickerDialog(
                        context,
                        { _, h, m ->
                          waitTime = String.format(Locale.UK, "%02d:%02d", h, m)
                        },
                        initH,
                        initM,
                        true
                      ).show()
                    },
                  shape = RoundedCornerShape(12.dp),
                  color = palette.sheet,
                  border = BorderStroke(1.dp, palette.hairline)
                ) {
                  Row(
                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                  ) {
                    Text(
                      text = "wait until \"$waitTime\"",
                      style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.Bold),
                      color = palette.text
                    )
                    Text(
                      text = "Pick time",
                      style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold),
                      color = Color(0xFFDB2777)
                    )
                  }
                }
              }

              Row(
                modifier = Modifier
                  .fillMaxWidth()
                  .horizontalScroll(rememberScrollState()),
                horizontalArrangement = Arrangement.spacedBy(6.dp)
              ) {
                listOf(5L, 10L, 15L, 30L, 45L).forEach { mins ->
                  val target = RewardZoneEngine.londonTimePlusMinutes(mins)
                  Surface(
                    modifier = Modifier
                      .clip(RoundedCornerShape(10.dp))
                      .clickable { waitTime = target },
                    shape = RoundedCornerShape(10.dp),
                    color = palette.sheet,
                    border = BorderStroke(1.dp, palette.hairline)
                  ) {
                    Text(
                      text = "+${mins}m ($target)",
                      style = MaterialTheme.typography.labelSmall.copy(fontWeight = FontWeight.SemiBold),
                      color = palette.text,
                      modifier = Modifier.padding(horizontal = 10.dp, vertical = 7.dp)
                    )
                  }
                }
              }
            }
          }

          // Custom message beneath timer
          Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Row(
              modifier = Modifier.fillMaxWidth(),
              horizontalArrangement = Arrangement.SpaceBetween
            ) {
              Text(
                text = "Custom message beneath timer",
                style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.Bold),
                color = palette.text
              )
              Text(
                text = "${customText.length}/280",
                style = MaterialTheme.typography.labelSmall,
                color = palette.subtle
              )
            }
            Box(
              modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 84.dp)
                .clip(RoundedCornerShape(14.dp))
                .background(palette.elevated)
                .border(1.dp, palette.hairline, RoundedCornerShape(14.dp))
                .padding(12.dp)
            ) {
              if (customText.isEmpty()) {
                Text(
                  text = "Write a personal note to show beneath the timer…",
                  style = MaterialTheme.typography.bodyMedium,
                  color = palette.subtle
                )
              }
              BasicTextField(
                value = customText,
                onValueChange = { customText = it.take(280) },
                textStyle = MaterialTheme.typography.bodyMedium.copy(
                  color = palette.text,
                  lineHeight = 20.sp
                ),
                cursorBrush = SolidColor(Color(0xFFDB2777)),
                modifier = Modifier.fillMaxWidth()
              )
            }
          }

          if (!error.isNullOrBlank()) {
            Text(
              text = error,
              style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
              color = StatusClosed
            )
          }
          if (!savedNotice.isNullOrBlank()) {
            Row(
              verticalAlignment = Alignment.CenterVertically,
              horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
              Icon(
                imageVector = Icons.Rounded.Check,
                contentDescription = null,
                tint = StatusClear,
                modifier = Modifier.size(16.dp)
              )
              Text(
                text = savedNotice,
                style = MaterialTheme.typography.labelMedium.copy(fontWeight = FontWeight.SemiBold),
                color = StatusClear
              )
            }
          }

          Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp)
          ) {
            Surface(
              modifier = Modifier
                .clip(RoundedCornerShape(14.dp))
                .clickable(onClick = onPreview),
              shape = RoundedCornerShape(14.dp),
              color = palette.elevated,
              border = BorderStroke(1.dp, palette.hairline)
            ) {
              Text(
                text = "Preview",
                style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.Bold),
                color = palette.text,
                modifier = Modifier.padding(horizontal = 16.dp, vertical = 12.dp)
              )
            }

            Surface(
              modifier = Modifier
                .weight(1f)
                .clip(RoundedCornerShape(14.dp))
                .clickable(enabled = !busy) {
                  onSave(if (waitEnabled) waitTime else null, customText)
                },
              shape = RoundedCornerShape(14.dp),
              color = Color(0xFFDB2777)
            ) {
              Row(
                modifier = Modifier.padding(vertical = 12.dp),
                horizontalArrangement = Arrangement.Center,
                verticalAlignment = Alignment.CenterVertically
              ) {
                if (busy) {
                  CircularProgressIndicator(
                    color = Color.White,
                    strokeWidth = 2.dp,
                    modifier = Modifier.size(16.dp)
                  )
                  Spacer(modifier = Modifier.width(8.dp))
                }
                Text(
                  text = if (busy) "Saving…" else "Save & push live",
                  style = MaterialTheme.typography.labelLarge.copy(fontWeight = FontWeight.Bold),
                  color = Color.White
                )
              }
            }
          }
        }
      }
    }
  }
}
