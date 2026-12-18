import org.jetbrains.kotlin.gradle.dsl.JvmTarget

// An app that takes the scanner only through Maven resolution, with no project
// dependency on this repository's sources.
plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
}

android {
    namespace = "dev.forgesworn.qr.scanner.consumer"
    compileSdk = 35
    defaultConfig {
        applicationId = "dev.forgesworn.qr.scanner.consumer"
        minSdk = 24
        targetSdk = 35
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
}

kotlin { compilerOptions { jvmTarget.set(JvmTarget.JVM_17) } }

dependencies {
    implementation("io.github.forgesworn:qr-scanner:${providers.gradleProperty("qrVersion").get()}")
    testImplementation(libs.junit)
}
