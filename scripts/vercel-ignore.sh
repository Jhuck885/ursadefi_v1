#!/usr/bin/env bash
# Vercel "Ignored Build Step" (vercel.json ignoreCommand). Vercel reads the exit code the other way
# round from usual: exit 1 = build, exit 0 = skip.
#   main          -> always build (production)
#   other branch  -> build only when the newest commit message contains [preview]
if [ "${VERCEL_GIT_COMMIT_REF:-}" = "main" ]; then
  echo "Branch main: building."
  exit 1
fi
case "${VERCEL_GIT_COMMIT_MESSAGE:-}" in
  *"[preview]"*)
    echo "Branch ${VERCEL_GIT_COMMIT_REF:-?}: [preview] in the commit message, building."
    exit 1
    ;;
esac
echo "Branch ${VERCEL_GIT_COMMIT_REF:-?}: no [preview] in the commit message, skipping the build."
exit 0
