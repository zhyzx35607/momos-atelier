#!/usr/bin/env bash
set -u
set -o pipefail

root_directory=$(git rev-parse --show-toplevel)
log_directory=${CI_REPLAY_LOG_DIR:-"$root_directory/.tmp/image-feedback-recovery/full-ci"}
mkdir -p "$log_directory"
combined_log="$log_directory/full-console.txt"
manifest="$log_directory/manifest.txt"
: > "$combined_log"
: > "$manifest"

export CI=true
export REPLAY_LOG_DIRECTORY="$log_directory"
overall_status=0
job_status=0

run_step() {
  local step_name=$1
  local command_text=$2
  local step_log="$log_directory/${step_name}.txt"
  local started_at
  local finished_at
  local exit_code

  started_at=$(date -u +%Y-%m-%dT%H:%M:%SZ)
  printf '%s\t%s\t%s\n' "$step_name" "$started_at" "$command_text" >> "$manifest"
  (
    printf 'START=%s\nHEAD=%s\nCOMMAND=%s\n' "$started_at" "$(git rev-parse HEAD)" "$command_text"
    bash -lc "$command_text"
    exit_code=$?
    finished_at=$(date -u +%Y-%m-%dT%H:%M:%SZ)
    printf 'EXIT_CODE=%s\nEND=%s\n' "$exit_code" "$finished_at"
    exit "$exit_code"
  ) > "$step_log" 2>&1
  exit_code=$?
  cat "$step_log" | tee -a "$combined_log"
  printf '\n' | tee -a "$combined_log" >/dev/null
  if [ "$exit_code" -ne 0 ]; then
    return "$exit_code"
  fi
}

run_job() {
  local job_name=$1
  shift
  job_status=0
  printf '\n===== JOB %s =====\n' "$job_name" | tee -a "$combined_log"
  while [ "$#" -gt 0 ]; do
    if ! run_step "$job_name-$1" "$2"; then
      job_status=1
      printf 'JOB=%s FAILED_AT=%s\n' "$job_name" "$1" | tee -a "$combined_log"
      return 1
    fi
    shift 2
  done
  printf 'JOB=%s RESULT=success\n' "$job_name" | tee -a "$combined_log"
  return 0
}

if ! run_job quality \
  01-npm-ci 'npm ci' \
  02-lint 'npm run lint' \
  03-typecheck 'npm run typecheck' \
  04-test 'npm test' \
  05-build 'npm run build'; then
  overall_status=1
fi

for shard in 1 2 3 4 5 6; do
  if ! run_job "e2e-shard-${shard}" \
    "01-npm-ci" 'npm ci' \
    "02-playwright-install" 'npx playwright install --with-deps chromium' \
    "03-test" "npm run test:e2e -- --shard=${shard}/6 --workers=1"; then
    overall_status=1
  fi
done

if ! run_job commission-smokes \
  01-npm-ci 'npm ci' \
  02-playwright-install 'npx playwright install --with-deps chromium' \
  03-milestones 'npm run smoke:commission-milestones' \
  04-client-feedback 'npm run smoke:client-feedback' \
  05-intake 'npm run smoke:commission-intake' \
  06-draft-resume 'COMMISSION_DRAFT_RESUME_EVIDENCE_DIR="$REPLAY_LOG_DIRECTORY/commission-draft-resume"; set -o pipefail; mkdir -p "$COMMISSION_DRAFT_RESUME_EVIDENCE_DIR"; npm run smoke:commission-draft-resume 2>&1 | tee "$COMMISSION_DRAFT_RESUME_EVIDENCE_DIR/ci-console.log"' \
  07-invoices 'npm run smoke:commission-invoices' \
  08-keyboard-primary-flow 'KEYBOARD_PRIMARY_FLOW_EVIDENCE_DIR="$REPLAY_LOG_DIRECTORY/keyboard-primary-flow"; set -o pipefail; mkdir -p "$KEYBOARD_PRIMARY_FLOW_EVIDENCE_DIR"; npm run smoke:keyboard-primary-flow 2>&1 | tee "$KEYBOARD_PRIMARY_FLOW_EVIDENCE_DIR/ci-console.log"'; then
  overall_status=1
fi

if ! run_job artwork-smokes \
  01-npm-ci 'npm ci' \
  02-playwright-install 'npx playwright install --with-deps chromium' \
  03-poppler 'sudo apt-get update && sudo apt-get install -y poppler-utils' \
  04-artwork-export 'node scripts/smoke-artwork-export.mjs' \
  05-watermarked-previews 'node scripts/smoke-watermarked-previews.mjs' \
  06-contact-sheets 'npm run smoke:contact-sheets' \
  07-artwork-palettes 'node scripts/smoke-artwork-palettes.mjs' \
  08-draft-word-goal 'node scripts/smoke_draft_word_goal.mjs' \
  09-draft-version-compare 'node scripts/smoke_draft_version_compare.mjs'; then
  overall_status=1
fi

if ! run_job gallery-smokes \
  01-npm-ci 'npm ci' \
  02-playwright-install 'npx playwright install --with-deps chromium' \
  03-keyboard-browse 'npm run smoke:gallery-keyboard-browse' \
  04-orientation-filter 'npm run smoke:gallery-orientation-filter' \
  05-favorites 'npm run smoke:gallery-favorites' \
  06-work-copy 'npm run smoke:work-copy' \
  07-compare 'node scripts/smoke_gallery_compare.mjs' \
  08-selected-artworks-zip 'node scripts/smoke_gallery_selected_artworks_zip.mjs' \
  09-offline-showcase 'OFFLINE_SHOWCASE_EVIDENCE_DIR="$REPLAY_LOG_DIRECTORY/offline-showcase"; set -o pipefail; mkdir -p "$OFFLINE_SHOWCASE_EVIDENCE_DIR"; npm run smoke:offline-showcase 2>&1 | tee "$OFFLINE_SHOWCASE_EVIDENCE_DIR/ci-console.log"' \
  10-unsaved-work-recovery 'UNSAVED_WORK_EVIDENCE_DIR="$REPLAY_LOG_DIRECTORY/unsaved-work-recovery"; set -o pipefail; mkdir -p "$UNSAVED_WORK_EVIDENCE_DIR"; node scripts/smoke-unsaved-work-recovery.mjs 2>&1 | tee "$UNSAVED_WORK_EVIDENCE_DIR/ci-console.log"' \
  11-work-backup-restore 'WORK_BACKUP_RESTORE_EVIDENCE_DIR="$REPLAY_LOG_DIRECTORY/work-backup-restore"; set -o pipefail; mkdir -p "$WORK_BACKUP_RESTORE_EVIDENCE_DIR"; node scripts/smoke-work-backup-restore.mjs 2>&1 | tee "$WORK_BACKUP_RESTORE_EVIDENCE_DIR/ci-console.log"'; then
  overall_status=1
fi

if ! run_job delivery-smokes \
  01-npm-ci 'npm ci' \
  02-playwright-install 'npx playwright install --with-deps chromium' \
  03-image-feedback 'IMAGE_FEEDBACK_EVIDENCE_DIR="$REPLAY_LOG_DIRECTORY/image-feedback"; set -o pipefail; mkdir -p "$IMAGE_FEEDBACK_EVIDENCE_DIR"; npm run smoke:image-feedback 2>&1 | tee "$IMAGE_FEEDBACK_EVIDENCE_DIR/ci-console.log"' \
  04-delivery-gallery 'npm run smoke:delivery-gallery' \
  05-client-proof-gallery 'npm run smoke:client-proof-gallery'; then
  overall_status=1
fi

if ! run_step summary-historical-failure 'QUALITY_RESULT=success; END_TO_END_RESULT=success; COMMISSION_SMOKES_RESULT=success; ARTWORK_SMOKES_RESULT=success; GALLERY_SMOKES_RESULT=failure; DELIVERY_SMOKES_RESULT=success; for result in "$QUALITY_RESULT" "$END_TO_END_RESULT" "$COMMISSION_SMOKES_RESULT" "$ARTWORK_SMOKES_RESULT" "$GALLERY_SMOKES_RESULT" "$DELIVERY_SMOKES_RESULT"; do test "$result" = success; done'; then
  printf 'Historical aggregate failure input correctly exited non-zero.\n' | tee -a "$combined_log"
else
  printf 'ERROR: historical aggregate failure input unexpectedly passed.\n' | tee -a "$combined_log"
  overall_status=1
fi

if ! run_step summary-all-success 'QUALITY_RESULT=success; END_TO_END_RESULT=success; COMMISSION_SMOKES_RESULT=success; ARTWORK_SMOKES_RESULT=success; GALLERY_SMOKES_RESULT=success; DELIVERY_SMOKES_RESULT=success; for result in "$QUALITY_RESULT" "$END_TO_END_RESULT" "$COMMISSION_SMOKES_RESULT" "$ARTWORK_SMOKES_RESULT" "$GALLERY_SMOKES_RESULT" "$DELIVERY_SMOKES_RESULT"; do test "$result" = success; done'; then
  overall_status=1
fi

if ! run_job deploy-pages-shell \
  01-npm-ci 'npm ci' \
  02-build 'npm run build'; then
  overall_status=1
fi

printf '\nOVERALL_RESULT=%s\n' "$([ "$overall_status" -eq 0 ] && printf success || printf failure)" | tee -a "$combined_log"
exit "$overall_status"
