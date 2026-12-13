plugins {
    alias(libs.plugins.kotlin.jvm)
}

kotlin {
    jvmToolchain(17)
}

// Published with its sources as a YFT library (.github/workflows/libs-publish.yml).
java {
    withSourcesJar()
}

dependencies {
    api(project(":extractor-api"))
    implementation(libs.kotlinx.coroutines.core)
    testImplementation(libs.junit)
    testImplementation(libs.kotlinx.coroutines.test)
}

// The ejs solver scripts stay in the app's assets, where the WebView host and the scripts read them
// (scripts/update-youtube-solver.sh); the jar carries the same files for engines outside Android.
tasks.processResources {
    from(rootProject.file("app/src/main/assets/youtube-solver")) {
        include("yt.solver.core.min.js", "yt.solver.lib.min.js")
        into("com/alal/yft/youtube/solver")
    }
}

// The qjs vector check reads the binary and the cached players from the environment
// (YFT_QJS, YFT_SOLVER_PLAYERS); without YFT_QJS it is skipped unless YFT_SOLVER_VECTORS_REQUIRED=true.
tasks.test {
    systemProperty("yft.solverVectors", rootProject.file("scripts/youtube-solver-vectors.json").path)
    inputs.file(rootProject.file("scripts/youtube-solver-vectors.json"))
    inputs.property("qjs", providers.environmentVariable("YFT_QJS").orElse(""))
    inputs.property("players", providers.environmentVariable("YFT_SOLVER_PLAYERS").orElse(""))
}
