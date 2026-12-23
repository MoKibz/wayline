# Wayline Android R8 / ProGuard rules
-keepattributes *Annotation*, InnerClasses
-dontnote kotlinx.serialization.AnnotationsKt

# Keep kotlinx.serialization generated serializers & domain models
-keep,includedescriptorclasses class uk.wayline.app.domain.**$$serializer { *; }
-keepclassmembers class uk.wayline.app.domain.** {
    *** Companion;
}
-keepclasseswithmembers class uk.wayline.app.domain.** {
    kotlinx.serialization.KSerializer serializer(...);
}

# Keep MapLibre Native JNI callbacks
-keep class org.maplibre.android.** { *; }
-dontwarn org.maplibre.android.**

# OkHttp optional platform warnings
-dontwarn okhttp3.**
-dontwarn okio.**
