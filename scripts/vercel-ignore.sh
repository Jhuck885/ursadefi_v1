#!/usr/bin/env bash
# Ursa Invoice deploy filter, run by Vercel as the project's ignoreCommand (see vercel.json).
# Vercel reads the result as: 0 = do not build this commit, 1 = build it.
# Production (main) always builds. Any other branch builds only when the latest
# commit message asks for it with the [preview] tag.

branch="${VERCEL_GIT_COMMIT_REF:-}"
message="${VERCEL_GIT_COMMIT_MESSAGE:-}"

if [[ "$branch" == "main" ]]; then
  echo "deploy-filter: main, build"
  exit 1
fi

if [[ "$message" == *"[preview]"* ]]; then
  echo "deploy-filter: $branch has [preview], build"
  exit 1
fi

echo "deploy-filter: $branch has no [preview], skip"
exit 0
