# Supply chain: builds, provenance and releases

What the pipeline does, and what it does not prove.

## What runs

| Workflow | When | What |
|---|---|---|
| `ci.yml` | every push and pull request | Tests on Node 24 and 26. Builds the page. Audits shipped dependencies (fails on high or critical). Builds the Worker without deploying. |
| `ci.yml` `deploy` | push to `main`, after the above pass | Deploys the demo Worker, then checks `/healthz`. Skipped with a message when `CLOUDFLARE_API_TOKEN` is not set. |
| `release.yml` | a tag like `v0.2.0` | Tests, bundles the tagged source, writes a software bill of materials (SPDX, production dependencies) and checksums, signs provenance attestations, publishes a GitHub release. |
| `codeql.yml` | push, pull request, weekly | GitHub code scanning for JavaScript. |
| Dependabot | weekly | Proposes updates to npm packages and to the actions used here. |

## One-time setup (repository owner)

1. Repository **Settings > Secrets and variables > Actions**: add `CLOUDFLARE_API_TOKEN` (an API token limited to Workers edit on one account) and `CLOUDFLARE_ACCOUNT_ID`. Without them the deploy job does nothing.
2. **Settings > Environments**: create `production`. Add a required reviewer if you want a pause before each deploy.
3. **Settings > Actions > General**: allow workflows to create releases, and keep "Read repository contents" as the default permission.
4. Artifact attestations need a public repository, or GitHub Enterprise Cloud for a private one.

## Check a release

```bash
gh release download v0.2.0 -R Life-Experimentalist/Gawah
sha256sum -c SHA256SUMS
gh attestation verify gawah-v0.2.0.tgz -R Life-Experimentalist/Gawah
gh attestation verify gawah-v0.2.0.sbom.spdx.json -R Life-Experimentalist/Gawah
```

A pass means: this file was produced by the `release.yml` workflow of this repository, from the commit and tag named in the attestation, and has not changed since.

## What this does not prove

- That the code is correct or free of vulnerabilities. Tests, the audit and CodeQL help; they are not a guarantee.
- That the **live demo Worker** matches a release. `wrangler deploy` builds the Worker again at deploy time, and that bundle is not attested. The release bundle is what is attested.
- That the Docker image is safe. No image is published yet, so there is nothing to attest for one.
- That a stranger can trust the maintainer. An attestation names the workflow, not the person.

## Known gaps

- The workflow actions are referenced by version tag (`@v5`), not by commit SHA. Dependabot keeps them current; pinning by SHA is stricter and not done yet.
- The action versions here were written from documentation without a run on GitHub. The first run may need a fix.
- The SBOM lists npm production dependencies only. It does not cover the Worker runtime, the Docker base image or system packages.
