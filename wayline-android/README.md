# Wayline for Android

Minimal, visual-first London public transport navigation built natively with **Kotlin**, **Jetpack Compose**, **MapLibre Native OpenGL (3D Extruded Buildings + 2D Vector Street Map)**, and the **Transport for London Unified API**.

## Design Philosophy — Show, Don't Tell

- **Full-Bleed 3D/2D London Canvas**: Edge-to-edge 60fps OpenGL map (`LondonMapCanvas.kt`) with 3D extruded London buildings (`52°` pitch) and 1-tap `3D` ↔ `2D` toggle.
- **Proportional Visual Route Bar**: `ProportionalJourneyBar` communicates leg ratios, walking segments, and official TfL line/bus colours in a single glance without paragraphs of text.
- **Visual Closure & Reroute Storytelling**: Closed bus stops render as crimson markers on the map with dotted walking detours to verified open stops along `/Line/{id}/Route/Sequence/{direction}` and a compact `[✕ Stop A] ── 180m ──▶ [Stop C]` strip.
- **Live Turn-by-Turn HUD**: Floating top pill displays active service + live TfL countdowns (`Due · 4m`), while the compact bottom card presents the iconic circular London Stop Letter disc `(R)` and 1-tap stage advancement (`At stop` → `On board` → `Got off` → `Arrived`).

## Build & Run

1. Open `wayline-android` in **Android Studio** (or build via Gradle CLI with JDK 17+ and Android SDK 36).
2. *(Optional)* Add `TFL_API_KEY=your_key` to `local.properties` (see `local.properties.example`).

```powershell
cd wayline-android
.\gradlew.bat testDebugUnitTest assembleDebug
adb install -r app\build\outputs\apk\debug\app-debug.apk
```
