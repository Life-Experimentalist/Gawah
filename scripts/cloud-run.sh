#!/usr/bin/env bash
# Sets up what Gawah needs on Google Cloud and deploys it to Cloud Run. Safe to run again:
# what already exists is kept. Meant for Cloud Shell, from a clone of this repository.
#
#   bash scripts/cloud-run.sh PROJECT_ID [GEMINI_KEYS_FILE]
#
# The keys file is only read the first time, to create the secret.
# REGION and SERVICE can be overridden. AGENT_PLATFORM=1 runs the Judge and Writer on
# Gemini Enterprise Agent Platform instead of an API key. The steps are explained in docs/DEPLOY.md.
set -euo pipefail

PROJECT_ID=${1:?usage: bash scripts/cloud-run.sh PROJECT_ID [GEMINI_KEYS_FILE]}
KEYS_FILE=${2:-}
REGION=${REGION:-asia-south1}
SERVICE=${SERVICE:-gawah}
BUCKET=$PROJECT_ID-gawah-audio
RUNTIME_SA=gawah-run@$PROJECT_ID.iam.gserviceaccount.com

cd "$(dirname "$0")/.."
step() { printf '\n== %s\n' "$1"; }
exists() { "$@" >/dev/null 2>&1; }
# A new service account can take a little while to be visible to IAM.
retry() {
  local n
  for n in 1 2 3 4 5; do
    if "$@" >/dev/null; then return 0; fi
    echo "waiting for IAM ($n of 5)"
    sleep 10
  done
  "$@" >/dev/null
}
project_role() {
  retry gcloud projects add-iam-policy-binding "$PROJECT_ID" --member="serviceAccount:$1" --role="$2" --condition=None
}

gcloud config set project "$PROJECT_ID"

step "APIs"
APIS=(run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com firestore.googleapis.com
  storage.googleapis.com secretmanager.googleapis.com iam.googleapis.com generativelanguage.googleapis.com)
if [ "${AGENT_PLATFORM:-}" = 1 ]; then APIS+=(aiplatform.googleapis.com); fi
gcloud services enable "${APIS[@]}"

step "Firestore and the audio bucket"
exists gcloud firestore databases describe --database='(default)' ||
  gcloud firestore databases create --location="$REGION" --type=firestore-native
exists gcloud storage buckets describe "gs://$BUCKET" ||
  gcloud storage buckets create "gs://$BUCKET" --location="$REGION" --uniform-bucket-level-access --public-access-prevention

step "Secrets"
if ! exists gcloud secrets describe gawah-gemini-keys; then
  [ -f "$KEYS_FILE" ] || { echo "Pass the path of a file holding your Gemini API key as the second argument."; exit 1; }
  gcloud secrets create gawah-gemini-keys --data-file="$KEYS_FILE"
fi
if ! exists gcloud secrets describe gawah-access-code; then
  read -rsp "Choose the access code people type to sign up: " CODE
  echo
  [ -n "$CODE" ] || { echo "The access code cannot be empty."; exit 1; }
  printf '%s' "$CODE" | gcloud secrets create gawah-access-code --data-file=-
fi

step "The account the service runs as"
exists gcloud iam service-accounts describe "$RUNTIME_SA" || gcloud iam service-accounts create gawah-run
project_role "$RUNTIME_SA" roles/datastore.user
if [ "${AGENT_PLATFORM:-}" = 1 ]; then project_role "$RUNTIME_SA" roles/aiplatform.user; fi
for ROLE in roles/storage.objectCreator roles/storage.objectViewer; do
  retry gcloud storage buckets add-iam-policy-binding "gs://$BUCKET" --member="serviceAccount:$RUNTIME_SA" --role="$ROLE"
done
for SECRET in gawah-gemini-keys gawah-access-code; do
  retry gcloud secrets add-iam-policy-binding "$SECRET" --member="serviceAccount:$RUNTIME_SA" --role=roles/secretmanager.secretAccessor
done

step "Permission to build from source"
PROJECT_NUMBER=$(gcloud projects describe "$PROJECT_ID" --format='value(projectNumber)')
project_role "$PROJECT_NUMBER-compute@developer.gserviceaccount.com" roles/run.builder

step "Build and deploy"
VARS="AI_PROVIDER=gemini,STORE=google,GOOGLE_CLOUD_PROJECT=$PROJECT_ID,AUDIO_BUCKET=$BUCKET"
if [ "${AGENT_PLATFORM:-}" = 1 ]; then VARS="$VARS,GEMINI_BACKEND=vertex"; fi
gcloud run deploy "$SERVICE" --source . --region "$REGION" --service-account "$RUNTIME_SA" \
  --min-instances 0 --max-instances 2 \
  --update-env-vars "$VARS" \
  --update-secrets "GEMINI_API_KEYS=gawah-gemini-keys:latest,ACCESS_CODE=gawah-access-code:latest"

step "Open it to the public (the app does its own sign-in)"
gcloud run services add-iam-policy-binding "$SERVICE" --region "$REGION" --member=allUsers --role=roles/run.invoker >/dev/null ||
  gcloud run services update "$SERVICE" --region "$REGION" --no-invoker-iam-check

step "Check"
URL=$(gcloud run services describe "$SERVICE" --region "$REGION" --format='value(status.url)')
echo "Address: $URL"
curl -fsS "$URL/healthz"
echo
curl -fsS "$URL/api/config"
echo
