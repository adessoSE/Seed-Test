#!/usr/bin/env bash
# Seed-Test tests Seed-Test: registers a throwaway user, imports the sanity project (e2e/fixtures-data/SeedSanity.zip)
# and runs its "Sanity" group through POST /api/v1/sanity/repositories/:repositoryId/groups/:groupId/runs. The stories open the frontend at http://frontend:4200,
# the compose service name, because the browser runs inside the backend container. So this needs a stack started from
# docker-test.yml (or another compose file with a service named "frontend").
#
# Usage: scripts/ci-sanity.sh [report-file]   (default report file: sanityReport.txt)
# Env:   SEED_API  backend API base URL (default http://localhost:8080/api/v1)
# Exits non-zero when any request fails, when a step fails or when no step passed.
# Needs: bash, curl, node, sha256sum.
set -euo pipefail

API="${SEED_API:-http://localhost:8080/api/v1}"
REPORT="${1:-sanityReport.txt}"
ZIP="$(cd "$(dirname "$0")/.." && pwd)/e2e/fixtures-data/SeedSanity.zip"
# Git Bash curl on Windows (mingw) cannot open /c/... paths; it needs C:/... instead
if command -v cygpath >/dev/null 2>&1; then ZIP="$(cygpath -m "$ZIP")"; fi
RUN_ID="$(node -e "process.stdout.write(require('node:crypto').randomBytes(6).toString('hex'))")"
EMAIL="sanity-${RUN_ID}@seedtest.test"
# The frontend sends the SHA-256 hex digest of the password, never the plaintext; the backend stores bcrypt(digest)
DIGEST="$(printf '%s' "pw-${RUN_ID}-$RANDOM$RANDOM" | sha256sum | cut -d' ' -f1)"
JAR="$(mktemp)"
trap 'rm -f "$JAR"' EXIT

# Prints the response body; fails with the body on stderr when the status is not the expected one.
call() {
	local expected="$1"; shift
	local out status
	out="$(curl -sS -b "$JAR" -c "$JAR" -w '\n%{http_code}' "$@")"
	status="${out##*$'\n'}"
	if [ "$status" != "$expected" ]; then
		echo "ci-sanity: $* -> HTTP $status (expected $expected): ${out%$'\n'*}" >&2
		return 1
	fi
	printf '%s' "${out%$'\n'*}"
}

# Reads one field from JSON on stdin: the _id of the first array element whose name field equals the value.
id_by() {
	node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const e=JSON.parse(s).find(x=>x[process.argv[1]]===process.argv[2]);if(!e)process.exit(1);process.stdout.write(String(e._id))})" "$1" "$2"
}

CREDS="{\"email\":\"$EMAIL\",\"password\":\"$DIGEST\"}"
call 201 -X POST -H 'Content-Type: application/json' -d "$CREDS" "$API/users" >/dev/null
call 200 -X POST -H 'Content-Type: application/json' -d "$CREDS" "$API/auth/login" >/dev/null

PROJECT="Sanity-$RUN_ID"
call 200 -X POST -F "file=@$ZIP;type=application/zip" "$API/repositories/imports?projectName=$PROJECT" >/dev/null
REPO_ID="$(call 200 "$API/repositories" | id_by repoName "$PROJECT")"
GROUP_ID="$(call 200 "$API/repositories/$REPO_ID/groups" | id_by name Sanity)"

# The sanity route authenticates the credentials in the body itself (no session); a story run takes a while
call 200 --max-time 900 -X POST -H 'Content-Type: application/json' -d "$CREDS" \
	"$API/sanity/repositories/$REPO_ID/groups/$GROUP_ID/runs" > "$REPORT"
cat "$REPORT"; echo

failed="$(sed -n 's/^Steps: \([0-9]*\) failed.*/\1/p' "$REPORT")"
passed="$(sed -n 's/^Steps: [0-9]* failed, \([0-9]*\) passed.*/\1/p' "$REPORT")"
if [ "${failed:-x}" != "0" ] || [ "${passed:-0}" -eq 0 ]; then
	echo "ci-sanity: sanity run failed (failed steps: ${failed:-?}, passed steps: ${passed:-?})" >&2
	exit 1
fi
