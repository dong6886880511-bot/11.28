#!/usr/bin/env bash
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
data="${BUDDY_DATA_DIR:-${XDG_DATA_HOME:-$HOME/.local/share}/study-buddy-11.28}"
logs="$data/logs"
runtime_env="$data/open-notebook.env"
pids=()

cleanup() {
    trap - EXIT
    for ((index = ${#pids[@]} - 1; index >= 0; index--)); do
        kill "${pids[index]}" 2>/dev/null || true
    done
    wait || true
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

wait_http() {
    local url="$1" pid="$2" timeout="$3" deadline
    deadline=$((SECONDS + timeout))
    while ((SECONDS < deadline)); do
        if ! kill -0 "$pid" 2>/dev/null; then
            printf 'A required service exited before %s was ready. See %s.\n' "$url" "$logs" >&2
            return 1
        fi
        if curl --noproxy '*' --fail --silent --location --max-time 3 "$url" >/dev/null; then
            return 0
        fi
        sleep 1
    done
    printf 'Timed out waiting for %s. See %s.\n' "$url" "$logs" >&2
    return 1
}

for command in uv node npm surreal curl; do
    if ! command -v "$command" >/dev/null; then
        printf 'Missing %s. See study-buddy/README.md.\n' "$command" >&2
        exit 1
    fi
done

umask 077
mkdir -p "$logs"
cd "$root"
uv sync --locked --no-dev
if [[ ! -f "$runtime_env" ]]; then
    key="$(uv run --no-sync python -c 'import secrets; print(secrets.token_hex(32))')"
    printf 'OPEN_NOTEBOOK_ENCRYPTION_KEY=%s\n' "$key" > "$runtime_env"
fi

export PYTHONPATH="$root"
export SURREAL_URL='ws://127.0.0.1:8000/rpc'
export SURREAL_USER=root SURREAL_PASSWORD=root SURREAL_PASS=root
export SURREAL_NAMESPACE=open_notebook SURREAL_DATABASE=open_notebook
export API_HOST=127.0.0.1 API_PORT=5055 API_RELOAD=false
export INTERNAL_API_URL='http://127.0.0.1:5055'

(
    cd "$root/frontend"
    expected="$(sha256sum package-lock.json) $(node --version)"
    stamp=node_modules/.study-buddy-install
    if [[ ! -f "$stamp" || "$(cat "$stamp")" != "$expected" || ! -f node_modules/next/dist/bin/next ]]; then
        npm ci --no-audit --no-fund
        printf '%s\n' "$expected" > "$stamp"
    fi
)

surreal start --bind 127.0.0.1:8000 --user root --pass root "rocksdb:$data/surrealdb" >"$logs/SurrealDB.log" 2>&1 &
pids+=("$!")
wait_http 'http://127.0.0.1:8000/health' "$!" 45

uv run --no-sync --env-file "$runtime_env" python run_api.py >"$logs/API.log" 2>&1 &
pids+=("$!")
wait_http 'http://127.0.0.1:5055/health' "$!" 90

uv run --no-sync --env-file "$runtime_env" python -m surreal_commands.cli.worker --import-modules commands >"$logs/worker.log" 2>&1 &
worker="$!"
pids+=("$worker")

(
    cd "$root/frontend"
    exec node node_modules/next/dist/bin/next dev --hostname 127.0.0.1 --port 8502
) >"$logs/website.log" 2>&1 &
pids+=("$!")
wait_http 'http://127.0.0.1:8502/' "$!" 180
kill -0 "$worker" 2>/dev/null || { printf 'Background worker exited. See %s.\n' "$logs" >&2; exit 1; }

printf 'Open Notebook: http://127.0.0.1:8502/\nAPI docs: http://127.0.0.1:5055/docs\nService logs: %s\n' "$logs"
printf 'Press Ctrl+C to stop the local services.\n'
wait -n "${pids[@]}"
