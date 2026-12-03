#!/usr/bin/env bash
# Fails if any personal identifier listed in scripts/privacy-patterns.local is found.
# That file is git-ignored on purpose: the list itself is personal data.
# Format: one extended-regex alternative per line, e.g. your name, phone, email.
cd "$(dirname "$0")/.." || exit 1
LIST=scripts/privacy-patterns.local
if [ ! -s "$LIST" ]; then
  echo "privacy check skipped: create $LIST (one pattern per line) to enable it"
  exit 0
fi
PATTERN=$(grep -v '^\s*$' "$LIST" | paste -sd'|' -)
if grep -rnIE "$PATTERN" . --exclude-dir=node_modules --exclude-dir=.git --exclude-dir=.superpowers --exclude=privacy-patterns.local; then
  echo "privacy check FAILED: personal identifiers found above"
  exit 1
fi
echo "privacy check passed"
