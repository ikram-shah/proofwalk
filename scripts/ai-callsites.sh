#!/usr/bin/env bash
# Regenerates the "Where Firebase AI Logic is called" README section with file:line links, so line numbers stay true.
set -eu
cd "$(git rev-parse --show-toplevel)"
emit() { # file, pattern, label
  grep -nE "$2" "$1" | head -n "${4:-1}" | while IFS=: read -r line _; do echo "- [$1:$line]($1#L$line): $3"; done
}
A=android/app/src/main/kotlin/dev/elementcall/app/ai/FirebaseHybridProvider.kt
I=ios/ElementCall/Sources/FirebaseHybridProvider.swift
L=ios/ElementCall/Sources/FirebaseLive.swift
W=web/core/src/providers/firebase.ts
out="$(mktemp)"
{
echo "<!-- AI:START -->"
echo "All inference goes through Firebase AI Logic. The evidence parser, thresholds, guard, confidence, masking and record checks are deterministic code shared by all three platforms. Keyboard dictation is the OS, not model inference."
echo
echo "**iOS** (firebase-ios-sdk 12.13.0+, FirebaseAILogic): the demo device"
emit $I 'FirebaseAI\.firebaseAI\(backend' "FirebaseAI.firebaseAI(backend: .googleAI())"
emit $I 'HybridModel\(primary' "HybridModel(primary: SystemLanguageModel.default, secondary: Gemini): the element call"
emit $I 'session\.respond\(to: prompt' "respond(to:options:) with the 32-token output cap"
emit $I 'rawResponse\.modelVersion$' "which model answered, from rawResponse.modelVersion"
emit $I 'SystemLanguageModel\.default\.availability' "on-device availability banner"
emit $I 'InlineDataPart\(data' "cloud re-check with the photo inline"
emit $L 'AppCheckDebugProviderFactory' "App Check debug provider before FirebaseApp.configure()"
emit $L 'AppAttestProvider\(app' "App Attest (release)"
echo
echo "**Web** (Firebase JS SDK 13, firebase/ai): the review queue and /try"
emit $W 'getAI\(cfg\.app' "getAI(app, { backend: new GoogleAIBackend() })"
emit $W 'getGenerativeModel\(this\.ai' "getGenerativeModel(ai, { mode, inCloudParams, onDeviceParams })"
emit $W 'model\.generateContent\(' "generateContent (photo inline for the re-check)"
emit $W 'InferenceSource\.ON_DEVICE' "which model answered, from response.inferenceSource"
emit web/app/src/ai.ts 'initializeAppCheck' "App Check with reCAPTCHA v3"
echo
echo "**Android** (firebase-ai 18.2.0 + firebase-ai-ondevice 16.0.0-beta08): compiles, not the demo"
emit $A 'Firebase\.ai\(backend' "Firebase.ai(GenerativeBackend.googleAI())"
emit $A 'ai\.generativeModel\(' "generativeModel(..., onDeviceConfig = OnDeviceConfig(mode, maxOutputTokens))"
emit $A 'FbMode\.PREFER_ON_DEVICE' "PREFER_ON_DEVICE instance (element call)"
emit $A 'FbMode\.ONLY_IN_CLOUD, cfg\.modelReview' "ONLY_IN_CLOUD instance (re-check, record check)"
emit $A 'generateObject\(schema' "generateObject(JsonSchema, prompt): {d, cs, q, m}"
emit $A 'inferenceSource ==' "which model answered, from response.inferenceSource"
emit $A 'cloudReview\.generateContent' "cloud call with the photo inline"
emit android/app/src/debug/kotlin/dev/elementcall/app/AppCheckSetup.kt 'installAppCheckProviderFactory' "App Check debug provider"
emit android/app/src/release/kotlin/dev/elementcall/app/AppCheckSetup.kt 'installAppCheckProviderFactory' "App Check Play Integrity"
echo "<!-- AI:END -->"
} > "$out"
node -e '
const fs=require("fs");const b=fs.readFileSync(process.argv[1],"utf8");let r=fs.readFileSync("README.md","utf8");
r=r.replace(/<!-- AI:START -->[\s\S]*<!-- AI:END -->/,b.trim());fs.writeFileSync("README.md",r);' "$out"
n=$(grep -c '^- \[' "$out"); rm -f "$out"; echo "ai-callsites: $n links"
[ "$n" -ge 20 ] || { echo "ai-callsites: some call sites not found"; exit 1; }
