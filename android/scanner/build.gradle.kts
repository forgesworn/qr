import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    alias(libs.plugins.android.library)
    alias(libs.plugins.kotlin.android)
    `maven-publish`
}

group = "io.github.forgesworn"
// The same version as the core and the npm package.
version = Regex("\"version\"\\s*:\\s*\"([^\"]+)\"")
    .find(rootProject.file("../package.json").readText())!!.groupValues[1]

android {
    namespace = "dev.forgesworn.qr.scanner"
    compileSdk = 35
    resourcePrefix = "qr_scanner_"

    defaultConfig {
        minSdk = 24
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    publishing {
        singleVariant("release") {
            withSourcesJar()
        }
    }
}

kotlin {
    explicitApi()
    compilerOptions {
        jvmTarget.set(JvmTarget.JVM_17)
    }
}

dependencies {
    // The ForgeSworn decoder; AndroidX only beyond it: no Play services, no ML Kit.
    implementation("io.github.forgesworn:qr:$version")
    implementation(libs.camera.core)
    implementation(libs.camera.camera2)
    implementation(libs.camera.lifecycle)
    implementation(libs.camera.view)
    implementation(libs.activity)

    testImplementation(libs.junit)
}

publishing {
    publications {
        register<MavenPublication>("release") {
            artifactId = "qr-scanner"
            afterEvaluate { from(components["release"]) }
            pom {
                name.set("ForgeSworn QR scanner for Android")
                description.set("A CameraX QR scanner view built on the ForgeSworn QR decoder.")
                url.set("https://github.com/forgesworn/qr")
                licenses {
                    license {
                        name.set("MIT")
                        url.set("https://opensource.org/license/mit")
                    }
                }
                scm {
                    url.set("https://github.com/forgesworn/qr")
                }
            }
        }
    }
}
