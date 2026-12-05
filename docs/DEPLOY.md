# Deploy to Google Cloud

One Cloud Run service built from the `Dockerfile`, with Firestore, a private Cloud Storage
bucket, Secret Manager and Gemini.

**Not yet run.** The commands below were written from Google's documentation and the code. No
part of this page has been run against a real Google Cloud project, and the image has not been
built with Docker. Only the built server output has been run on its own, on a laptop.

Run the commands in Cloud Shell, or any bash shell with `gcloud` signed in as an owner of the
project.

## The short way

`scripts/cloud-run.sh` does steps 1 to 7 and can be run again to redeploy. It has only been
tried against a stand-in for `gcloud`. In [Cloud Shell](https://shell.cloud.google.com), upload
your Gemini keys file (one key per line) with the upload button, then:

```bash
git clone https://github.com/Life-Experimentalist/Gawah.git
cd Gawah
bash scripts/cloud-run.sh your-project-id ~/gemini-keys.txt
rm ~/gemini-keys.txt
```

It asks for the access code, and prints the address when it is done. Put `AGENT_PLATFORM=1`
in front of `bash` to run the Judge and Writer on Agent Platform (see step 4). If a step fails,
fix what `gcloud` names and run it again.

## 1. Names

```bash
export PROJECT_ID=your-project-id
export REGION=asia-south1
export SERVICE=gawah
export BUCKET=$PROJECT_ID-gawah-audio
export RUNTIME_SA=gawah-run@$PROJECT_ID.iam.gserviceaccount.com
export DEPLOY_SA=gawah-deploy@$PROJECT_ID.iam.gserviceaccount.com
gcloud config set project $PROJECT_ID
```

## 2. APIs, database, bucket

```bash
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com \
  firestore.googleapis.com storage.googleapis.com secretmanager.googleapis.com \
  iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com generativelanguage.googleapis.com

gcloud firestore databases create --location=$REGION --type=firestore-native

gcloud storage buckets create gs://$BUCKET --location=$REGION \
  --uniform-bucket-level-access --public-access-prevention
```

The queries use single fields only, so no composite index is needed.

## 3. Secrets

Put the Gemini API keys in a file (one per line or separated by commas), outside the repository.
The access code is what people type to sign up. Without it, sign-up stays closed.

```bash
gcloud secrets create gawah-gemini-keys --data-file=/path/to/gemini-keys.txt
read -rs CODE && printf '%s' "$CODE" | gcloud secrets create gawah-access-code --data-file=-
```

Live voice sessions always use a Gemini API key. Check in the billing console which account the
key's project bills to, and whether your credits cover the Gemini API, before relying on them.
Google's [billing page](https://ai.google.dev/gemini-api/docs/billing) says free-trial and
Welcome credits cannot pay for Gemini API usage; only other eligible Cloud credits can.

## 4. The account the service runs as

```bash
gcloud iam service-accounts create gawah-run

gcloud projects add-iam-policy-binding $PROJECT_ID \
  --member=serviceAccount:$RUNTIME_SA --role=roles/datastore.user
for ROLE in roles/storage.objectCreator roles/storage.objectViewer; do
  gcloud storage buckets add-iam-policy-binding gs://$BUCKET \
    --member=serviceAccount:$RUNTIME_SA --role=$ROLE
done
for SECRET in gawah-gemini-keys gawah-access-code; do
  gcloud secrets add-iam-policy-binding $SECRET \
    --member=serviceAccount:$RUNTIME_SA --role=roles/secretmanager.secretAccessor
done
```

The service can create and read audio objects. It has no role that deletes them.

To run the Judge and Writer on Gemini Enterprise Agent Platform (formerly Vertex AI) instead of
an API key, enable `aiplatform.googleapis.com`, grant `roles/aiplatform.user` and set
`GEMINI_BACKEND=vertex`. Leave `GOOGLE_CLOUD_LOCATION` unset (it means `global`): Gemini 3.8
Flash is listed for `global`, `us` and `eu`, not `asia-south1`, whatever region Cloud Run is in.
The fallback there is 3.5 Flash, because new projects are refused 3.6 Flash.

## 5. Let Cloud Run build from source

```bash
PROJECT_NUMBER=$(gcloud projects describe $PROJECT_ID --format='value(projectNumber)')
gcloud projects add-iam-policy-binding $PROJECT_ID \
  --member=serviceAccount:$PROJECT_NUMBER-compute@developer.gserviceaccount.com --role=roles/run.builder
```

## 6. First deploy

From a clone of the repository. `.gcloudignore` keeps local secrets and notes out of the upload.

```bash
gcloud run deploy $SERVICE --source . --region $REGION --service-account $RUNTIME_SA \
  --min-instances 0 --max-instances 2 \
  --update-env-vars "AI_PROVIDER=gemini,STORE=google,GOOGLE_CLOUD_PROJECT=$PROJECT_ID,AUDIO_BUCKET=$BUCKET" \
  --update-secrets "GEMINI_API_KEYS=gawah-gemini-keys:latest,ACCESS_CODE=gawah-access-code:latest"
```

Then open the service to the public, once. The app does its own sign-in.

```bash
gcloud run services add-iam-policy-binding $SERVICE --region $REGION \
  --member=allUsers --role=roles/run.invoker
```

If an organisation policy refuses `allUsers`, use
`gcloud run services update $SERVICE --region $REGION --no-invoker-iam-check`.

The Cloud Run address is HTTPS, which phones need before they allow the microphone.

## 7. Check it

```bash
URL=$(gcloud run services describe $SERVICE --region $REGION --format='value(status.url)')
curl $URL/healthz        # {"ok":true,"ai":"gemini","store":"google"}
curl $URL/api/config     # accessCodeRequired and signUpOpen are both true
gcloud run services logs read $SERVICE --region $REGION --limit 50
```

Then walk one made-up deal through on two phones: sign up, speak, approve, share the invite,
approve from the second phone, open the sealed record and its audio.

## 8. Deploy from GitHub (manual)

`.github/workflows/deploy.yml` runs the checks and deploys. It signs in with Workload Identity
Federation, so the repository holds no key. GitHub shows a manual workflow only once the file is
on the default branch.

```bash
gcloud iam service-accounts create gawah-deploy
for ROLE in roles/run.sourceDeveloper roles/serviceusage.serviceUsageConsumer; do
  gcloud projects add-iam-policy-binding $PROJECT_ID --member=serviceAccount:$DEPLOY_SA --role=$ROLE
done
gcloud iam service-accounts add-iam-policy-binding $RUNTIME_SA \
  --member=serviceAccount:$DEPLOY_SA --role=roles/iam.serviceAccountUser

export REPO=Life-Experimentalist/Gawah
gcloud iam workload-identity-pools create github --location=global --display-name="GitHub Actions"
gcloud iam workload-identity-pools providers create-oidc gawah --location=global \
  --workload-identity-pool=github --issuer-uri="https://token.actions.githubusercontent.com" \
  --attribute-mapping="google.subject=assertion.sub,attribute.repository=assertion.repository" \
  --attribute-condition="assertion.repository == '$REPO'"

POOL=$(gcloud iam workload-identity-pools describe github --location=global --format='value(name)')
gcloud iam service-accounts add-iam-policy-binding $DEPLOY_SA \
  --role=roles/iam.workloadIdentityUser \
  --member="principalSet://iam.googleapis.com/$POOL/attribute.repository/$REPO"
```

Set the repository variables with `gh` (none of them is a secret):

```bash
PROVIDER=$(gcloud iam workload-identity-pools providers describe gawah --location=global \
  --workload-identity-pool=github --format='value(name)')
gh variable set GCP_PROJECT_ID --body "$PROJECT_ID"
gh variable set GCP_REGION --body "$REGION"
gh variable set CLOUD_RUN_SERVICE --body "$SERVICE"
gh variable set GCP_RUNTIME_SERVICE_ACCOUNT --body "$RUNTIME_SA"
gh variable set GCP_DEPLOY_SERVICE_ACCOUNT --body "$DEPLOY_SA"
gh variable set GCP_WORKLOAD_IDENTITY_PROVIDER --body "$PROVIDER"
gh variable set AUDIO_BUCKET --body "$BUCKET"
```

New IAM bindings can take about five minutes to take effect. Then run **Deploy to Cloud Run**
from the Actions tab, or `gh workflow run deploy.yml`. `ci.yml` is the checks alone.

## 9. Gemini Enterprise (MCP)

The service is an MCP server at `$URL/mcp` (Streamable HTTP). An MCP client can read deals,
draft and check them, send them and ask for a lawyer brief. It can never approve for a person.

1. In Google Cloud, create an OAuth client of type *Web application* with the redirect URI
   `https://vertexaisearch.cloud.google.com/oauth-redirect`.
2. Sign up in the app and read your person id from `GET /api/me`.
3. Tell the service which client and which accounts to accept. The `^;^` prefix lets a value
   contain commas. An email with `=person_id` acts as that person; without it, it can only check
   the ledger.

   ```bash
   gcloud run services update $SERVICE --region $REGION --update-env-vars \
     "^;^MCP_GOOGLE_CLIENT_ID=your-client-id;MCP_ALLOWED_EMAILS=you@example.com=p_yourid"
   ```

4. In the organisation policy, allow custom MCP server connectors for Gemini Enterprise (the
   policy that disables them is on by default), and allow the service's host name as egress. You
   need `roles/discoveryengine.editor`. If the Cloud Run service is not open to everyone, the
   Gemini Enterprise service agent also needs `roles/run.invoker`.
5. In the console: **Gemini Enterprise > Connected data stores > New data store > Add MCP
   server**. Give the `/mcp` URL and the OAuth client, with authorisation URL
   `https://accounts.google.com/o/oauth2/v2/auth`, token URL
   `https://oauth2.googleapis.com/token` and scopes `openid email`. Verify, then create.
6. Open the data store, **Actions > Reload custom actions**, and enable the ones you want.

Source:
[Set up a custom MCP server](https://docs.cloud.google.com/gemini/enterprise/docs/connectors/custom-mcp-server/set-up-custom-mcp-server).
The URLs and scopes in step 5 are the standard Google OAuth ones and have not been tried in
that console.

For a script or a test, `MCP_TOKEN` is a static operator credential that can only check the
ledger.

## Cost

The service scales to zero, with at most two instances. The running cost is mostly Gemini, and
Live audio is the largest part of it. Each deal page shows the tokens measured for that deal and
an estimate at list price. Set a budget alert on the project.
