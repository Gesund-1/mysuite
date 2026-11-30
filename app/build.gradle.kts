plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "id.mysuite.app"
    compileSdk = 35

    defaultConfig {
        applicationId = "id.mysuite.app"
        minSdk = 24
        targetSdk = 28
        versionCode = 3
        versionName = "1.1.5"
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.documentfile:documentfile:1.0.1")
    implementation("com.google.android.gms:play-services-code-scanner:16.1.0")
}
