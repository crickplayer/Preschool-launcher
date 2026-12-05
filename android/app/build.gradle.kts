import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val versionProps = Properties().apply { rootProject.file("version.properties").inputStream().use { load(it) } }
fun prop(name: String, default: String = "") = (project.findProperty(name) as String?)?.trim() ?: default

// Optional release signing: android/keystore.properties (git-ignored) with
// storeFile, storePassword, keyAlias, keyPassword.
val keystoreFile = rootProject.file("keystore.properties")
val keystoreProps = Properties().apply { if (keystoreFile.exists()) keystoreFile.inputStream().use { load(it) } }

android {
    namespace = "app.preschool.launcher"
    compileSdk = 34

    defaultConfig {
        applicationId = "app.preschool.launcher"
        minSdk = 29
        targetSdk = 34
        versionCode = versionProps.getProperty("VERSION_CODE").toInt()
        versionName = versionProps.getProperty("VERSION_NAME")
        buildConfigField("String", "UPDATE_REPO", "\"${prop("UPDATE_REPO")}\"")
        buildConfigField("String", "UPDATE_CHANNEL", "\"${prop("UPDATE_CHANNEL", "stable")}\"")
        buildConfigField("String", "UPDATE_PUBLIC_KEY", "\"${prop("UPDATE_PUBLIC_KEY")}\"")
        buildConfigField("int", "SHELL_API", "1")
    }

    signingConfigs {
        if (keystoreFile.exists()) {
            create("release") {
                storeFile = rootProject.file(keystoreProps.getProperty("storeFile"))
                storePassword = keystoreProps.getProperty("storePassword")
                keyAlias = keystoreProps.getProperty("keyAlias")
                keyPassword = keystoreProps.getProperty("keyPassword")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            if (keystoreFile.exists()) signingConfig = signingConfigs.getByName("release")
        }
    }

    buildFeatures { buildConfig = true }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }

    // The web app in ../web is bundled as the factory content pack.
    sourceSets["main"].assets.srcDir(layout.buildDirectory.dir("generated/webassets"))
}

val copyWeb by tasks.registering(Copy::class) {
    from(rootProject.file("../web"))
    into(layout.buildDirectory.dir("generated/webassets/web"))
}
tasks.named("preBuild") { dependsOn(copyWeb) }

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.webkit:webkit:1.11.0")
    implementation("androidx.work:work-runtime-ktx:2.9.1")
    implementation("org.bouncycastle:bcprov-jdk18on:1.78.1")
}
