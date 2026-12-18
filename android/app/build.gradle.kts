import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// Release imzosi: keystore.properties (repoga yozilmaydi) yoki muhit o'zgaruvchilari
val ks = Properties().apply {
    val f = rootProject.file("keystore.properties")
    if (f.exists()) f.inputStream().use { load(it) }
}
fun ksv(k: String, env: String): String? = ks.getProperty(k) ?: System.getenv(env)

android {
    namespace = "uz.registan.imtihon"
    compileSdk = 35

    defaultConfig {
        applicationId = "uz.registan.imtihon"
        minSdk = 24
        targetSdk = 35
        versionCode = 1
        versionName = "1.0.0"
    }

    signingConfigs {
        create("release") {
            val path = ksv("storeFile", "REG_KS_FILE")
            if (path != null) {
                storeFile = file(path)
                storePassword = ksv("storePassword", "REG_KS_PASS")
                keyAlias = ksv("keyAlias", "REG_KS_ALIAS") ?: "registan"
                keyPassword = ksv("keyPassword", "REG_KS_PASS")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            if (ksv("storeFile", "REG_KS_FILE") != null) signingConfig = signingConfigs.getByName("release")
        }
    }

    buildFeatures { buildConfig = true }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    lint {
        abortOnError = true
        checkReleaseBuilds = true
    }

    dependenciesInfo {
        includeInApk = false
        includeInBundle = false
    }
}

kotlin {
    compilerOptions { jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17) }
}

dependencies {
    implementation("androidx.core:core:1.15.0")
}
