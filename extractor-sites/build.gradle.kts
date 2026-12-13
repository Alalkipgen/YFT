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
    implementation(project(":core-model"))
    implementation(libs.kotlinx.coroutines.core)
    testImplementation(libs.junit)
    testImplementation(libs.kotlinx.coroutines.test)
}
