#!/bin/sh
# Bumps android/app/build.gradle's versionCode by 1, called by
# `make android-bundle` before every release build. Play Console permanently
# rejects re-uploading a versionCode it's already seen, and every
# android-bundle run produces a build meant to be uploaded — so "next build =
# next versionCode" needs no separate manual step or judgment call.
#
# versionName (the "2.0" users see) is left alone: change it by hand in
# build.gradle, and keep it equal to iOS's MARKETING_VERSION.
#
# Leaves build.gradle's bump as an uncommitted change — commit it as part of
# shipping that release, same as any other source change.
set -eu

cd "$(dirname "$0")/../android" # frontend/android/

GRADLE_FILE=app/build.gradle

current=$(sed -n 's/.*versionCode \([0-9][0-9]*\).*/\1/p' "$GRADLE_FILE")
if [ -z "$current" ]; then
	echo "==> Impossible de trouver versionCode dans $GRADLE_FILE" >&2
	exit 1
fi
next=$((current + 1))

sed -i '' "s/versionCode $current/versionCode $next/" "$GRADLE_FILE"
name=$(sed -n 's/.*versionName "\([^"]*\)".*/\1/p' "$GRADLE_FILE")

echo "==> Version bumpée : versionCode=$next, versionName=$name"
