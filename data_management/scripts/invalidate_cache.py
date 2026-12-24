"""Best-effort invalidation of the backend's in-memory API cache.

Called by the cron update scripts and the entrypoint init after data has
changed, so cached responses reflect the freshly updated database. Never
fails the calling script: a missing token/URL or an unreachable backend
(e.g. backend not up yet during first init) only prints a warning.
"""
import os
import sys
import urllib.request


def main():
    token = os.environ.get("CACHE_INVALIDATION_TOKEN")
    base_url = os.environ.get("INTERNAL_BACKEND_API_URL")
    if not token or not base_url:
        print("Cache invalidation skipped: CACHE_INVALIDATION_TOKEN or "
              "INTERNAL_BACKEND_API_URL not set.")
        return 0

    request = urllib.request.Request(
        base_url.rstrip("/") + "/api/cache/clear",
        method="POST",
        headers={"x-cache-token": token},
    )
    try:
        with urllib.request.urlopen(request, timeout=10) as response:
            print(f"Cache invalidated: {response.read().decode()}")
    except Exception as error:
        print(f"!!! Cache invalidation failed (backend unreachable?): {error}",
              file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
