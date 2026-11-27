#!/usr/bin/env bash
# Regenerates the "Every Firebase AI Logic call site" README section with file:line links, so line numbers stay true.
set -eu
cd "$(git rev-parse --show-toplevel)"
emit() { # file, pattern, label
  grep -nE "$2" "$1" | head -n "${4:-1}" | while IFS=: read -r line _; do echo "- [$1:$line]($1#L$line): $3"; done
}
I=ios/ElementCall/Sources/FirebaseHybridProvider.swift
L=ios/ElementCall/Sources/FirebaseLive.swift
W=web/core/src/providers/firebase.ts
out="$(mktemp)"
{
echo "<!-- AI:START -->"
echo "All inference goes through Firebase AI Logic. The evidence parser, thresholds, guard, confidence, masking and record checks are deterministic code shared by the web app and the iPhone app. Keyboard dictation is the OS, not model inference."
echo
echo "**iOS** (firebase-ios-sdk 12.13.0+, FirebaseAILogic): the demo device"
emit $I 'FirebaseAI\.firebaseAI\(backend' "FirebaseAI.firebaseAI(backend: .googleAI())"
emit $I 'generativeModelSession\(model: HybridModel\(primary' "HybridModel(primary: SystemLanguageModel.default, secondary: Gemini): the element call"
emit $I 'session\.respond\(to: prompt' "respond(to:options:) with the on-device output cap (spec.json maxOutputTokens)"
emit $I 'rawResponse\.modelVersion$' "which model answered, from rawResponse.modelVersion"
emit $I 'SystemLanguageModel\.default\.availability' "on-device availability banner"
emit $I 'ai\.generativeModel\(modelName' "cloud-only model for the visit report (one call per visit)"
emit $L 'AppCheckDebugProviderFactory' "App Check debug provider before FirebaseApp.configure()"
emit $L 'AppAttestProvider\(app' "App Attest (release)"
echo
echo "**Web** (Firebase JS SDK 13, firebase/ai): /try and the visit report for /district"
emit $W 'getAI\(cfg\.app' "getAI(app, { backend: new GoogleAIBackend() })"
emit $W 'getGenerativeModel\(this\.ai' "getGenerativeModel(ai, { mode, inCloudParams, onDeviceParams })"
emit $W 'model\.generateContent\(' "generateContent, retried on 429/500/503"
emit $W 'InferenceSource\.ON_DEVICE' "which model answered, from response.inferenceSource"
emit web/app/src/ai.ts 'initializeAppCheck\(app, \{ provider: new ReCaptcha' "App Check with reCAPTCHA Enterprise (Fraud Defense)"
echo "<!-- AI:END -->"
} > "$out"
node -e '
const fs=require("fs");const b=fs.readFileSync(process.argv[1],"utf8");let r=fs.readFileSync("README.md","utf8");
r=r.replace(/<!-- AI:START -->[\s\S]*<!-- AI:END -->/,b.trim());fs.writeFileSync("README.md",r);' "$out"
n=$(grep -c '^- \[' "$out"); rm -f "$out"; echo "ai-callsites: $n links"
[ "$n" -ge 13 ] || { echo "ai-callsites: some call sites not found"; exit 1; }
