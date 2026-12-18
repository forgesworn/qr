pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}

rootProject.name = "qr-android"
include(":scanner")

// Build against this repository's Kotlin core, not the last published one.
// The published scanner still names io.github.forgesworn:qr at the same version.
includeBuild("../kotlin") {
    dependencySubstitution {
        substitute(module("io.github.forgesworn:qr")).using(project(":core"))
    }
}
