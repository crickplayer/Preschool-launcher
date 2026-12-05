pluginManagement {
    repositories {
        google()
        maven("https://repo.maven.apache.org/maven2")
        mavenCentral()
        gradlePluginPortal()
    }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        maven("https://repo.maven.apache.org/maven2")
        mavenCentral()
    }
}
rootProject.name = "PreschoolLauncher"
include(":app")
