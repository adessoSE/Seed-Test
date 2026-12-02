#!/bin/sh
# Steps the featureCompatibilityVersion (FCV) of a Seed-Test 1.x MongoDB volume up to 8.0,
# the FCV target of the mongo:8.0 image of Seed-Test 2.0.0 (the floating mongo:8 is 8.3 and refuses 7.0).
#
# Usage: scripts/upgrade-mongo.sh [--dry-run] [--volume NAME] [--backup-dir DIR]
#   --dry-run      only detect and print the plan; nothing is written
#   --volume NAME  Docker volume holding /data/db (default: the single volume named *seedDB)
#   --backup-dir   where the backups go (default: ./seed-mongo-backup)
# Env: DOCKER=podman to use another Docker-compatible CLI.
#
# Run it with the 1.x stack stopped (`docker compose stop`, a clean shutdown) and BEFORE starting 2.0.0.
# Idempotent: with FCV 8.0 or higher it changes nothing. The volume is never deleted.
# Detection starts temporary mongo:<major> containers on the volume without auth (127.0.0.1 inside the container only). mongod has no read-only mode, so even --dry-run lets mongod write its normal startup files; it changes no data and no FCV.
set -eu

DOCKER=${DOCKER:-docker}
DRY=0
VOL=
BACKUP_DIR=./seed-mongo-backup
CNAME=seed-upgrade-mongo-tmp

while [ $# -gt 0 ]; do
  case $1 in
    --dry-run) DRY=1 ;;
    --volume) VOL=${2:?--volume needs a name}; shift ;;
    --backup-dir) BACKUP_DIR=${2:?--backup-dir needs a path}; shift ;;
    *) echo "Unknown argument: $1" >&2; exit 2 ;;
  esac
  shift
done

# Stops mongod gracefully (SIGTERM, clean shutdown); a killed mongod would leave a journal that the next major may not replay
cleanup() { "$DOCKER" stop -t 120 "$CNAME" >/dev/null 2>&1 || true; "$DOCKER" rm -f "$CNAME" >/dev/null 2>&1 || true; }
trap cleanup EXIT INT TERM
cleanup

if [ -z "$VOL" ]; then
  VOL=$("$DOCKER" volume ls -q | grep -E '(^|_)seedDB$' || true)
  case $VOL in
    '') echo "No volume named *seedDB found. Pass --volume NAME (see: $DOCKER volume ls)." >&2; exit 1 ;;
    *"
"*) echo "Several *seedDB volumes found, pass --volume NAME:" >&2; echo "$VOL" >&2; exit 1 ;;
  esac
fi
echo "Volume: $VOL"

# Refuse to touch a volume that a running container (e.g. the 1.x Seed-MongoDB) still uses
if [ -n "$("$DOCKER" ps -q --filter "volume=$VOL")" ]; then
  echo "A running container uses $VOL. Run 'docker compose stop' first." >&2
  exit 1
fi

# Runs the mongo shell of the temporary container (mongosh, or the legacy mongo shell in old images)
shell() {
  "$DOCKER" exec "$CNAME" sh -c 'if command -v mongosh >/dev/null 2>&1; then S=mongosh; else S=mongo; fi; exec $S --quiet --eval "$0"' "$1"
}

# start_mongo TAG [mongod flags...]: starts mongo:TAG on the volume and waits until it answers; returns 1 if it exits (e.g. FCV too old for this major)
start_mongo() {
  major=$1; shift
  cleanup
  "$DOCKER" run -d --name "$CNAME" -v "$VOL:/data/db" "mongo:$major" mongod --bind_ip 127.0.0.1 "$@" >/dev/null
  i=0
  while [ $i -lt 60 ]; do
    [ "$("$DOCKER" inspect -f '{{.State.Running}}' "$CNAME" 2>/dev/null)" = true ] || return 1
    shell 'quit(db.adminCommand({ping:1}).ok ? 0 : 1)' >/dev/null 2>&1 && return 0
    i=$((i + 1)); sleep 1
  done
  return 1
}

# Sets FCV ("6.0") and PROBE_MAJOR, and leaves a mongod of the highest accepted major running (not run in a subshell, so the variables survive).
# Highest first: a mongod refuses to start on an FCV more than one major behind, so the first one that starts is the newest match.
detect() {
  # mongo:8 floats (8.3 accepts FCV 8.0 and higher only), mongo:8.0 accepts FCV 7.0 and 8.0
  for m in 8 8.0 7.0 6.0 5.0; do
    if start_mongo "$m" --noauth; then
      PROBE_MAJOR=$m
      FCV=$(shell 'print(db.getSiblingDB("admin").adminCommand({getParameter:1, featureCompatibilityVersion:1}).featureCompatibilityVersion.version)' | tail -n 1)
      return 0
    fi
  done
  return 1
}

if ! detect; then
  echo "No mongo 5-8 could open the volume. Possible causes: data from MongoDB 4.x or older (upgrade 4.4 -> 5 by hand first), an unclean shutdown (start the old stack, then 'docker compose stop'), or damaged files. Nothing was changed." >&2
  exit 1
fi
echo "Detected featureCompatibilityVersion $FCV (readable by mongo:$PROBE_MAJOR)"

FCV_MAJOR=${FCV%%.*}
if [ "$FCV_MAJOR" -ge 8 ]; then
  echo "Nothing to do: mongo:8.0 can start on this volume."
  exit 0
fi

# Plan: one step per major, each needs the binary of the target major
plan=; n=$FCV_MAJOR
while [ "$n" -lt 8 ]; do n=$((n + 1)); plan="$plan $n.0"; done
echo "Plan: backup, then set FCV to:$plan"
if [ "$DRY" = 1 ]; then echo "Dry run: nothing changed."; exit 0; fi

# Mandatory backup: both a logical dump and a cold copy of the files (the copy restores the exact old state). Any failure aborts before a change.
mkdir -p "$BACKUP_DIR"
STAMP=$(date +%Y%m%d-%H%M%S)
DUMP="$BACKUP_DIR/seed-dump-$STAMP.archive.gz"
COPY="$BACKUP_DIR/seed-volume-$STAMP.tar.gz"
"$DOCKER" exec "$CNAME" mongodump --archive --gzip > "$DUMP"
[ -s "$DUMP" ] || { echo "mongodump produced no data, aborting." >&2; exit 1; }
cleanup
"$DOCKER" run --rm --entrypoint tar -v "$VOL:/data/db:ro" "mongo:$PROBE_MAJOR" czf - -C /data/db . > "$COPY"
[ -s "$COPY" ] || { echo "Volume copy is empty, aborting." >&2; exit 1; }
echo "Backups: $DUMP and $COPY"

for target in $plan; do
  major=$target
  echo "Setting FCV $target with mongo:$major ..."
  start_mongo "$major" --noauth || { echo "mongo:$major did not start on the volume. Check: $DOCKER logs $CNAME (log line 'featureCompatibilityVersion'). Restore from the backups if needed." >&2; "$DOCKER" logs "$CNAME" 2>&1 | tail -n 5 >&2; exit 1; }
  # confirm:true is mandatory from the 7.0 step on (an unknown extra field is rejected by older majors, so it is sent only there)
  if [ "${major%%.*}" -ge 7 ]; then extra=', confirm: true'; else extra=''; fi
  shell "db.getSiblingDB('admin').adminCommand({setFeatureCompatibilityVersion: '$target'$extra})" >/dev/null
  cleanup
done

echo "Done: the volume is at FCV 8.0. Start 2.0.0 with 'docker compose up -d'."
