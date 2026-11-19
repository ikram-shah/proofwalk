#!/usr/bin/env bash
# Grep tracked files for emails, phone numbers and street addresses. Allowlist: .pii-allow (regexes).
set -u
cd "$(git rev-parse --show-toplevel)"
files=$(git ls-files -co --exclude-standard | grep -vE '(^|/)(LICENSE|package-lock\.json|gradlew(\.bat)?|.*\.jar|.*\.png|.*\.webp|.*\.ico)$|^docs/BUILD_PLAN\.md$|^\.claude/|^scripts/pii-scan\.sh$')
pat_email='[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}'
pat_phone='(\(?[0-9]{3}\)?[-. ][0-9]{3}[-. ][0-9]{4})'
pat_addr='\b[0-9]{2,5} +[A-Z][a-z]+ +(Street|St|Avenue|Ave|Road|Rd|Boulevard|Blvd|Drive|Dr|Lane|Ln|Way|Court|Ct)\b'
hits=$(printf '%s\n' $files | xargs -r grep -nIE "$pat_email|$pat_phone|$pat_addr" 2>/dev/null || true)
if [ -f .pii-allow ]; then hits=$(printf '%s\n' "$hits" | grep -vEf .pii-allow || true); fi
hits=$(printf '%s\n' "$hits" | sed '/^$/d')
if [ -n "$hits" ]; then echo "$hits"; echo "pii-scan: FINDINGS"; exit 1; fi
echo "pii-scan: clean"
