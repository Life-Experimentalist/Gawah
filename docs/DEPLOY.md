# Deploy to Google Cloud

One Cloud Run service built from the `Dockerfile`, with Firestore, a private Cloud Storage
bucket, Secret Manager and Gemini.

**Partly run.** The manual GitHub workflow in section 8 has built the image and deployed it to
Cloud Run on a real project, and `/health` and `/api/config` answer. The script in "Start here" and
sections 1 to 7 were written from Google's documentation and have only been tried against a
stand-in for `gcloud`. No deal has been walked through by voice on the deployed copy yet. Cloud Run
keeps `/healthz` for itself, so use `/health`.

## What you are being asked to do

Two jobs, in this order. Neither needs a code change.

1. **Host it.** Run one script in Cloud Shell. It sets up Google Cloud and puts the app on Cloud Run
   (section "Start here" below).
2. **Connect GitHub to Google Cloud**, so that pressing a button in GitHub builds, tests and
   deploys a new version (section 8, "Deploy from GitHub"). No key is stored in GitHub.

## What it is built on

One TypeScript service serves the pages, the API and the MCP server. The exact versions are the
ones pinned in `package.json`.

| Layer | What is used |
|---|---|
| Runtime | Node.js 24 (`node:24-slim` in the `Dockerfile`), TypeScript 7 |
| App | TanStack Start and Router, React 19, Vite 8, Nitro. Built with `npm run build`, started with `node .output/server/index.mjs` |
| Interface | Kumo UI (`@cloudflare/kumo`), Phosphor Icons, Anek fonts bundled in the app |
| Voice agent | Gemini Live. With an API key (`gemini-4-live`), the browser connects directly with a short-lived token. With `GEMINI_BACKEND=vertex` (`gemini-3.8-live`), the browser connects to `/api/live/relay` with a two-minute signed ticket, and the server holds the Vertex socket. That needs `LIVE_RELAY_SECRET` (secret `gawah-live-relay-secret`) and `roles/aiplatform.user` on the runtime service account |
| Judge and Writer | `gemini-3.8-flash`, with `gemini-3.5-flash` behind it. API key, or Gemini Enterprise Agent Platform with `AGENT_PLATFORM=1` |
| Hosting | Cloud Run, 0 to 2 instances, built from the `Dockerfile` by Cloud Build |
| Data | Firestore (Native mode, `(default)` database) and a private Cloud Storage bucket for audio |
| Secrets | Secret Manager: `gawah-gemini-keys` and `gawah-access-code` |
| Deploys from GitHub | GitHub Actions with Workload Identity Federation, run by hand only |
| Tests | `node --test`, no network. `npm test` and `npm run typecheck` run before every deploy |

The app calls Google over plain REST, so there is no Google SDK to install. Every setting it
reads is listed in `.env.example`.

## Start here if you are hosting it

You do not need to change any code. One script does the setup, from a browser, in Cloud Shell.

### What you need

- A Google Cloud project with billing on, and the Owner role on it. If the project belongs to
  someone else, ask them to add your Google account under **IAM**. A project of its own is
  simplest: the app needs the `(default)` Firestore database in Native mode.
- A Gemini API key in a plain text file, one key per line. Get it privately from whoever asked
  you to host the app, or make one for the same project in
  [AI Studio](https://aistudio.google.com/apikey).
- An access code that you make up. People type it to sign up.
- A look at what will pay. Google's [billing page](https://ai.google.dev/gemini-api/docs/billing)
  says free-trial and Welcome credits cannot pay for Gemini API usage, and live voice always uses
  a Gemini API key.

### Deploy

Open [Cloud Shell](https://shell.cloud.google.com), upload the keys file (the upload button in
its menu), then run this with your own project id:

```bash
git clone https://github.com/Life-Experimentalist/Gawah.git
cd Gawah
bash scripts/cloud-run.sh your-project-id ~/gemini-keys.txt && rm ~/gemini-keys.txt
```

It asks for the access code (nothing shows while you type). If `gcloud` asks whether to create a
repository for the built image, answer yes. The script keeps whatever already exists, so if a step
fails, fix what `gcloud` names and run the same line again. `REGION` (default `asia-south1`) and
`SERVICE` (default `gawah`) can be set in front of `bash`. `AGENT_PLATFORM=1` there runs the
Judge and Writer on Gemini Enterprise Agent Platform instead of API keys (see section 4); live
voice still needs the keys file.

### Check it

The script ends by printing the address and these two lines:

```
{"ok":true,"ai":"gemini","store":"google"}
{"ai":"gemini","store":"google","accessCodeRequired":true,"signUpOpen":true}
```

Those only show that the service started. Then walk one made-up deal through, on two phones or two
separate browser profiles, with headphones if both are in one room:

1. Open the address, sign up with the access code and a first name.
2. Start a deal, allow recording, tap to talk, and say a deal with an amount and a date.
3. Correct yourself while Gawah is speaking, then say yes to the read-back.
4. Send it. Open the invite link on the second phone, sign up, allow recording, listen and say yes.
5. On the sealed record, play both recordings.

In the console, Firestore should now hold `people`, `deals` and `ledger_seq`, and the bucket
`your-project-id-gawah-audio` should hold audio.

### Then connect GitHub

Once the walk works, do section 8 below so deploys can run from GitHub. It needs admin rights on
the GitHub repository (to add variables), and the same Google Cloud project.

### Send back

- The address, and the two lines the script printed.
- The access code, privately. Never put it, or a key, in the repository, an issue or a public chat.
- Which of the five steps above worked. For anything that failed, what the page showed and the
  output of `gcloud run services logs read gawah --region asia-south1 --limit 50`. Read the log
  before you pass it on, and pass it on privately.

### If something fails

| What you see | What to do |
|---|---|
| Enabling APIs fails and mentions billing | Link a billing account to the project, run again |
| Permission denied while creating something or adding a role | Your account needs the Owner role on this project |
| The build fails | Open the build log link that `gcloud` prints and send it back. The image has never been built before |
| It deploys, but sign-up or saving fails and the log names Firestore | The project's `(default)` database must be in Native mode. A new project avoids an old Datastore one |
| Voice does not start, or the log shows Gemini refusing the key or running out of quota | Check the key and what it bills to, then add the new key as below |
| An organisation policy refuses `allUsers` | The script then switches off the invoker check instead. If that is refused too, ask the organisation's administrator |

To change the keys or the access code later, add a new version of the secret and run the script
again:

```bash
gcloud secrets versions add gawah-gemini-keys --data-file=gemini-keys.txt
printf '%s' 'new-code' | gcloud secrets versions add gawah-access-code --data-file=-
```

To update the app, run `git pull` in the clone and run the script again. To switch it off,
`gcloud run services delete gawah --region asia-south1`; the database, bucket and secrets stay
until you delete them. Set a budget alert on the project either way (see Cost below).

## The same, by hand

Sections 1 to 7 are what the script does. It has only been tried against a stand-in for `gcloud`.
Run them in Cloud Shell, or any bash shell with `gcloud` signed in as an owner of the project.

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

With `GEMINI_BACKEND=developer`, Live voice sessions use a Gemini API key. Check in the billing
console which account the key's project bills to, and whether your credits cover the Gemini API,
before relying on them. Google's [billing page](https://ai.google.dev/gemini-api/docs/billing)
says free-trial and Welcome credits cannot pay for Gemini API usage; only other eligible Cloud
credits can. With `GEMINI_BACKEND=vertex`, Live instead uses the runtime service account and the
signed relay described below.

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
curl $URL/health         # {"ok":true,"ai":"gemini","store":"google"}
curl $URL/api/config     # accessCodeRequired and signUpOpen are both true
gcloud run services logs read $SERVICE --region $REGION --limit 50
```

Use `/health`, not `/healthz`: Cloud Run reserves some paths ending in `z`
([known issues](https://docs.cloud.google.com/run/docs/known-issues)). Then do the two-phone walk
under **Check it** above.

## 8. Deploy from GitHub (manual)

`.github/workflows/deploy.yml` installs, runs `npm run typecheck` and `npm test`, then runs
`gcloud run deploy --source .`. It signs in with Workload Identity Federation: GitHub proves who it
is with a short-lived token, so the repository holds no Google key. The workflow runs only when
someone presses **Run workflow**. It never runs on a push.

You need:

- The Google Cloud project from the script above, and the Owner role on it.
- Admin rights on the GitHub repository, to add Actions variables. A fork works too: set `REPO`
  below to the fork.
- `gcloud` signed in (Cloud Shell is fine) and, optionally, `gh` signed in (`gh auth login`). Without
  `gh`, add the seven variables in the browser: repository **Settings > Secrets and variables >
  Actions > Variables > New repository variable**. None of them is a secret.

GitHub shows a manual workflow only once the file is on the default branch.

### 8a. Google side

Run in Cloud Shell. These names must match the ones the script used.

```bash
export PROJECT_ID=your-project-id
export REGION=asia-south1
export SERVICE=gawah
export BUCKET=$PROJECT_ID-gawah-audio
export RUNTIME_SA=gawah-run@$PROJECT_ID.iam.gserviceaccount.com
export DEPLOY_SA=gawah-deploy@$PROJECT_ID.iam.gserviceaccount.com
export REPO=Life-Experimentalist/Gawah        # owner/name of the GitHub repository
gcloud config set project $PROJECT_ID
gcloud services enable iamcredentials.googleapis.com sts.googleapis.com

# The account GitHub deploys as. It is not the account the app runs as.
gcloud iam service-accounts create gawah-deploy
for ROLE in roles/run.sourceDeveloper roles/serviceusage.serviceUsageConsumer; do
  gcloud projects add-iam-policy-binding $PROJECT_ID --member=serviceAccount:$DEPLOY_SA --role=$ROLE
done
gcloud iam service-accounts add-iam-policy-binding $RUNTIME_SA \
  --member=serviceAccount:$DEPLOY_SA --role=roles/iam.serviceAccountUser

# The door GitHub comes in by, locked to this one repository.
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

If the pool or provider already exists, `gcloud` says so; that is fine, carry on.

### 8b. GitHub side

With `gh`, from a clone of the repository (or add `--repo $REPO` to each line):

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

`GCP_WORKLOAD_IDENTITY_PROVIDER` looks like
`projects/123456789/locations/global/workloadIdentityPools/github/providers/gawah`.

### 8c. Run it

New IAM bindings can take about five minutes to take effect. Then open the repository's **Actions**
tab, choose **Deploy to Cloud Run**, press **Run workflow**. Or `gh workflow run deploy.yml`.
When it is green, check the address with `/health` as in section 7. `ci.yml` is the checks alone,
also by hand.

The workflow uses `--update-env-vars` and `--update-secrets`, so settings added by hand (the MCP
ones in section 9) and who may call the service are kept. Secrets are read from Secret Manager at
run time; nothing secret is in GitHub.

The workflow deploys Live voice on Vertex as `gemini-3.8-live` in `us-central1`, separate from the
Judge and Writer location. Before running it, create `gawah-live-relay-secret` in Secret Manager
and give the runtime service account `roles/aiplatform.user`. Confirm that the project can open
that Live model in that region; a model ID being accepted is not enough unless the socket returns
`setupComplete`.

### If the GitHub deploy fails

| What you see | What to do |
|---|---|
| `Unable to acquire impersonation credentials` or a Workload Identity error in the auth step | Wait five minutes, run again. Then check `GCP_WORKLOAD_IDENTITY_PROVIDER` is the full path above, and that `REPO` is exactly `owner/name` as GitHub spells it (case counts) |
| The auth step says the variable is empty | One of the seven variables is missing or misspelled. Check **Settings > Secrets and variables > Actions > Variables** |
| The build step fails with permission denied on a storage bucket or a service account | The roles in 8a were written from Google's documentation and have not been run. Read the exact permission in the log, and grant the matching role to `$DEPLOY_SA`: for the build's service account, `roles/iam.serviceAccountUser` on `$PROJECT_NUMBER-compute@developer.gserviceaccount.com`; for the source bucket, `roles/storage.admin` on the `run-sources-$PROJECT_ID-$REGION` bucket. Tell whoever asked you which one it was |
| It deploys, but the app breaks | The service account the app runs as is `$RUNTIME_SA`. Compare with section 4. Read the log: `gcloud run services logs read $SERVICE --region $REGION --limit 50` |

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

Thinking tokens are billed as output, which is the dearest token. All built-in tasks (the draft
Judge, Writer, summaries, the brief and the yes/no reply check) run at thinking level `low`.
`GEMINI_THINKING` (`low`, `medium` or `high`) sets one level for every call instead. On
`eval/cases.json` (typed text, one run each, real Gemini) `low` used 53% fewer output tokens
(42,194 against 90,192) for the same input. Quality was close but not identical: it missed one of
three "unsaid detail asked about" cases that the default caught, and scored one more on "allowed".
One run is not a measurement of accuracy. Voice agent token use and spoken Hindi or Telugu were not
measured.
