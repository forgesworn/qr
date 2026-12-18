import org.jetbrains.kotlin.gradle.dsl.JvmTarget

plugins {
    alias(libs.plugins.android.library)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.dokka)
    `maven-publish`
    signing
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
    // The public API takes a ComponentActivity and a LifecycleOwner.
    api(libs.activity)

    testImplementation(libs.junit)
}

// Document the scanner's own API, not the members it inherits from FrameLayout.
dokka {
    dokkaSourceSets.configureEach {
        suppressInheritedMembers.set(true)
    }
}

// The same API documentation build and audited third-party notices as the core.
val javadocJar by tasks.registering(Jar::class) {
    archiveClassifier.set("javadoc")
    from(tasks.named("dokkaGeneratePublicationHtml"))
    from(rootProject.file("../kotlin/core/src/javadoc/notices")) { into("META-INF/third-party") }
}

tasks.withType<Jar>().configureEach {
    isPreserveFileTimestamps = false
    isReproducibleFileOrder = true
    from(rootProject.file("../LICENSE")) { into("META-INF") }
}

publishing {
    publications {
        register<MavenPublication>("release") {
            artifactId = "qr-scanner"
            afterEvaluate { from(components["release"]) }
            artifact(javadocJar)
            pom {
                name.set("ForgeSworn QR scanner for Android")
                description.set("A CameraX QR scanner view for Android, built on the ForgeSworn QR decoder. AndroidX only: no Play services or ML Kit.")
                url.set("https://forgesworn.github.io/qr/")
                licenses {
                    license {
                        name.set("MIT")
                        url.set("https://opensource.org/license/mit/")
                        distribution.set("repo")
                    }
                }
                developers {
                    developer {
                        id.set("forgesworn")
                        name.set("ForgeSworn")
                        url.set("https://github.com/forgesworn")
                    }
                }
                scm {
                    connection.set("scm:git:https://github.com/forgesworn/qr.git")
                    developerConnection.set("scm:git:ssh://git@github.com/forgesworn/qr.git")
                    url.set("https://github.com/forgesworn/qr")
                }
                issueManagement {
                    system.set("GitHub")
                    url.set("https://github.com/forgesworn/qr/issues")
                }
            }
        }
    }
    repositories {
        // The core's staging folder, so one Central bundle holds both libraries.
        maven {
            name = "staging"
            url = uri(rootProject.file("../kotlin/build/staging-deploy"))
        }
    }
}

signing {
    val key = providers.environmentVariable("MAVEN_GPG_PRIVATE_KEY").orNull?.takeIf { it.isNotBlank() }
    isRequired = key != null
    if (key != null) {
        useInMemoryPgpKeys(key, providers.environmentVariable("MAVEN_GPG_PASSPHRASE").orNull)
        sign(publishing.publications["release"])
    }
}
