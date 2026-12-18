pluginManagement {
    repositories { google(); mavenCentral(); gradlePluginPortal() }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    versionCatalogs { create("libs") { from(files("../gradle/libs.versions.toml")) } }
    repositories {
        providers.gradleProperty("qrRepository").orNull?.let { location ->
            maven {
                url = uri(location)
                content { includeGroup("io.github.forgesworn") }
            }
        }
        google()
        mavenCentral()
    }
}
rootProject.name = "qr-scanner-published-consumer"
