# JNA resolves Pointer.peer and Structure fields by reflection at runtime, and
# UniFFI binds native symbols by the interface method names: R8 must keep both
# names and members intact. AWT is desktop-only and never reached on Android.
-dontwarn java.awt.**
-keep class com.sun.jna.** { *; }
-keep class uniffi.tiro_dsp.** { *; }
-keepclassmembers class * extends com.sun.jna.Structure { *; }
-keepclassmembers interface * extends com.sun.jna.Library { *; }
