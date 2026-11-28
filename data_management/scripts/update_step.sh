# Sourced by the cron update scripts and the entrypoint init. Defines a
# helper that runs one `python main.py <command>` step and keeps the chain
# going when a single step fails (e.g. a transient API error), so the
# remaining steps still run. Sets UPDATE_FAILED=1 when any step fails.

update_step() {
    echo "=== Step: $1 ==="
    if python main.py "$1"; then
        return 0
    fi
    echo "!!! Step '$1' failed; continuing with the remaining steps." >&2
    UPDATE_FAILED=1
    return 0
}
