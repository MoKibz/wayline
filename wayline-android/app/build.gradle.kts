import java.util.Properties

plugins {
  alias(libs.plugins.android.application)
  alias(libs.plugins.compose.compiler)
  alias(libs.plugins.kotlin.serialization)
}

val localProps = Properties().apply {
  val file = rootProject.file("local.properties")
  if (file.exists()) {
    file.inputStream().use { load(it) }
  }
}

val keystoreProps = Properties().apply {
  val file = rootProject.file("keystore.properties")
  if (file.exists()) {
    file.inputStream().use { load(it) }
  }
}

fun signingProp(key: String, envKey: String): String? =
  (keystoreProps.getProperty(key) ?: localProps.getProperty(key) ?: System.getenv(envKey))
    ?.trim()
    ?.takeIf { it.isNotEmpty() }

val releaseStorePath = signingProp("storeFile", "WAYLINE_KEYSTORE_PATH")
val releaseStorePassword = signingProp("storePassword", "WAYLINE_KEYSTORE_PASSWORD")
val releaseKeyAlias = signingProp("keyAlias", "WAYLINE_KEY_ALIAS")
val releaseKeyPassword = signingProp("keyPassword", "WAYLINE_KEY_PASSWORD")
val hasReleaseSigning =
  releaseStorePath != null &&
    releaseStorePassword != null &&
    releaseKeyAlias != null &&
    releaseKeyPassword != null &&
    rootProject.file(releaseStorePath).exists()

val isBundleBuild = gradle.startParameter.taskNames.any { it.contains("bundle", ignoreCase = true) }
val isReleaseApkBuild =
  gradle.startParameter.taskNames.any { it.contains("Release", ignoreCase = true) } && !isBundleBuild

val waylineApiBaseUrl: String =
  (localProps.getProperty("WAYLINE_API_BASE_URL")
    ?: System.getenv("WAYLINE_API_BASE_URL")
    ?: "https://wayline-wayline-vercel.vercel.app").trim().trimEnd('/')

android {
  namespace = "uk.wayline.app"
  compileSdk = 36

  defaultConfig {
    applicationId = "uk.wayline.app"
    minSdk = 26
    targetSdk = 36
    versionCode = 1
    versionName = "1.0.0"
    testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"

    // Security: never embed TFL_API_KEY inside client APKs; route through Wayline's gateway
    buildConfigField("String", "WAYLINE_API_BASE_URL", "\"${waylineApiBaseUrl.replace("\"", "\\\"")}\"")
  }

  signingConfigs {
    if (hasReleaseSigning) {
      create("release") {
        storeFile = rootProject.file(releaseStorePath!!)
        storePassword = releaseStorePassword
        keyAlias = releaseKeyAlias
        keyPassword = releaseKeyPassword
        enableV2Signing = true
        enableV3Signing = true
      }
    }
  }

  splits {
    abi {
      // Strip x86/x86_64 emulator libs (~22 MB) from release APKs while keeping debug emulator builds working
      isEnable = isReleaseApkBuild
      reset()
      include("arm64-v8a", "armeabi-v7a")
      isUniversalApk = false
    }
  }

  bundle {
    abi {
      enableSplit = true
    }
  }

  buildTypes {
    release {
      isMinifyEnabled = true
      isShrinkResources = true
      if (hasReleaseSigning) {
        signingConfig = signingConfigs.getByName("release")
      }
      proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
    }
  }

  compileOptions {
    sourceCompatibility = JavaVersion.VERSION_17
    targetCompatibility = JavaVersion.VERSION_17
  }

  buildFeatures {
    compose = true
    buildConfig = true
    aidl = false
    shaders = false
  }

  packaging {
    resources {
      excludes += "/META-INF/{AL2.0,LGPL2.1}"
    }
  }
}

kotlin {
  jvmToolchain(17)
}

dependencies {
  val composeBom = platform(libs.androidx.compose.bom)
  implementation(composeBom)
  androidTestImplementation(composeBom)

  implementation(libs.androidx.core.ktx)
  implementation(libs.androidx.lifecycle.runtime.ktx)
  implementation(libs.androidx.lifecycle.runtime.compose)
  implementation(libs.androidx.lifecycle.viewmodel.compose)
  implementation(libs.androidx.activity.compose)

  implementation(libs.androidx.compose.ui)
  implementation(libs.androidx.compose.ui.tooling.preview)
  implementation(libs.androidx.compose.material3)
  implementation(libs.androidx.compose.material.icons.extended)

  implementation(libs.kotlinx.coroutines.android)
  implementation(libs.kotlinx.serialization.json)
  implementation(libs.okhttp)
  implementation(libs.maplibre.sdk)

  debugImplementation(libs.androidx.compose.ui.tooling)
  debugImplementation(libs.androidx.compose.ui.test.manifest)

  testImplementation(libs.junit)
  testImplementation(libs.kotlinx.coroutines.test)

  androidTestImplementation(libs.androidx.compose.ui.test.junit4)
  androidTestImplementation(libs.androidx.test.core)
  androidTestImplementation(libs.androidx.test.ext.junit)
  androidTestImplementation(libs.androidx.test.runner)
  androidTestImplementation(libs.androidx.test.espresso.core)
}
