#!/usr/bin/env bash
# Regenerates the "Where Firebase AI Logic is called" README section with file:line links, so line numbers stay true.
set -eu
cd "$(git rev-parse --show-toplevel)"
emit() { # file, pattern, label
  grep -nE "$2" "$1" | head -n "${4:-1}" | while IFS=: read -r line _; do echo "- [$1:$line]($1#L$line): $3"; done
}
A=android/app/src/main/kotlin/dev/riserscribe/app/ai/FirebaseHybridProvider.kt
I=ios/RiserScribe/Sources/FirebaseHybridProvider.swift
W=web/core/src/providers/firebase.ts
{
echo "<!-- AI:START -->"
echo "All inference goes through Firebase AI Logic. The impairment guard, masking, confidence and deadlines are deterministic code. Keyboard dictation is the OS, not model inference."
echo
echo "**Android** (firebase-ai 18.2.0 + firebase-ai-ondevice 16.0.0-beta08)"
emit $A 'Firebase\.ai\(backend' "Firebase.ai(GenerativeBackend.googleAI())"
emit $A 'ai\.generativeModel\(' "generativeModel(..., onDeviceConfig = OnDeviceConfig(mode, maxOutputTokens))"
emit $A 'FbMode\.PREFER_ON_DEVICE' "PREFER_ON_DEVICE hybrid instance (structuring)"
emit $A 'FbMode\.ONLY_IN_CLOUD, cfg\.modelReview' "ONLY_IN_CLOUD instance (second opinion, close check)"
emit $A 'checkStatus\(\)' "onDeviceExtension.checkStatus()"
emit $A 'ext\.download\(\)' "download() with progress"
emit $A 'warmUp\(\)' "warmUp() when the Walk screen opens" 2
emit $A 'generateObject\(schema' "generateObject(JsonSchema, prompt): structured output"
emit $A 'inferenceSource ==' "provenance from response.inferenceSource"
emit $A 'cloudReview\.generateContent' "cloud review call"
emit $A 'OnDeviceErrors\.BUSY ->' "BUSY backoff 0.5/1/2/4 s, then cloud"
emit android/app/src/debug/kotlin/dev/riserscribe/app/AppCheckSetup.kt 'installAppCheckProviderFactory' "App Check debug provider (debug builds)"
emit android/app/src/release/kotlin/dev/riserscribe/app/AppCheckSetup.kt 'installAppCheckProviderFactory' "App Check Play Integrity (release builds)"
echo
echo "**iOS** (firebase-ios-sdk 12.13.0+, FirebaseAILogic)"
emit $I 'FirebaseAI\.firebaseAI\(backend' "FirebaseAI.firebaseAI(backend: .googleAI())"
emit $I 'HybridModel\(primary' "HybridModel(primary: SystemLanguageModel.default, secondary: Gemini)"
emit $I 'generativeModelSession\(model: HybridModel' "fresh generativeModelSession per call"
emit $I 'session\.respond\(to: prompt' "respond(to:options:) with output caps"
emit $I 'rawResponse\.modelVersion$' "provenance from rawResponse.modelVersion"
emit $I 'SystemLanguageModel\.default\.availability' "availability banner"
emit ios/RiserScribe/Sources/FirebaseLive.swift 'AppCheckDebugProviderFactory' "App Check debug provider before FirebaseApp.configure()"
emit ios/RiserScribe/Sources/FirebaseLive.swift 'AppAttestProvider\(app' "App Attest (release)"
echo
echo "**Web** (Firebase JS SDK 13, firebase/ai)"
emit $W 'getAI\(cfg\.app' "getAI(app, { backend: new GoogleAIBackend() })"
emit $W 'getGenerativeModel\(this\.ai' "getGenerativeModel(ai, { mode, inCloudParams, onDeviceParams })"
emit $W 'model\.generateContent\(prompt\)' "generateContent"
emit $W 'InferenceSource\.ON_DEVICE' "provenance from response.inferenceSource"
emit web/app/src/ai.ts 'initializeAppCheck' "App Check with reCAPTCHA v3"
echo "<!-- AI:END -->"
} > /tmp/ai-callsites.md
node -e '
const fs=require("fs");const b=fs.readFileSync("/tmp/ai-callsites.md","utf8");let r=fs.readFileSync("README.md","utf8");
r=/<!-- AI:START -->[\s\S]*<!-- AI:END -->/.test(r)?r.replace(/<!-- AI:START -->[\s\S]*<!-- AI:END -->/,b.trim()):r+"\n## Where Firebase AI Logic is called\n\n"+b;
fs.writeFileSync("README.md",r);'
missing=$(grep -c '^- \[' /tmp/ai-callsites.md); echo "ai-callsites: $missing links"
[ "$missing" -ge 20 ] || { echo "ai-callsites: some call sites not found"; exit 1; }
