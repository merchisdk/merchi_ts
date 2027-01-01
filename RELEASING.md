# Package releases

When enabled, `Publish changed packages` checks pushes to protected `main` and
runs hourly to reconcile interrupted releases. It does not push to `main`.

## Prepare a version PR

After the package changes land, create a branch from the current `main` with
the release tags fetched. Run `node .github/scripts/release-plan.mjs --write`
and review the generated changes to `packages/*/package.json`. Include the
versions of dependent packages in the same PR. Use an ordinary commit without
a CI skip marker and obtain an independent review before merging.

The read-only planning job stops if any required version is absent from the
reviewed manifests. If another release takes a planned version, regenerate
the plan from the current branch tip and get the new versions reviewed.
No changes to protected branch rules are necessary.

## Release behaviour

1. Read each package's latest npm version and source commit.
2. Detect package directory changes since its last verified release.
3. Add every workspace consumer of a changed package to the release plan.
4. Choose an unused patch version for each selected package.
5. Confirm the selected versions match the reviewed manifests before starting the publish job.
6. Build, typecheck, validate package contents and check the current main commit again.
7. Publish packages serially in topological dependency order.
8. Verify each exact npm version, allowing up to five minutes for registry
   propagation, then push a package-specific `<name>@<version>` Git tag.
   If `npm publish` exits 0 but the version is still not visible, the workflow
   emits a warning and continues with the remaining packages in dependency
   order. That package is left untagged so the next run can reconcile it.
   Dependents still publish against the version selected in the release plan.

The workflow stops if `npm publish` exits non-zero, if the registry version
differs or belongs to another commit, if npm's latest source commit is not
contained in `main`, if another release changes registry state after planning,
or if a release tag is already owned by another commit.

Workspace dependency ranges stay as `workspace:` in Git. Immediately before
packing, the release script converts them to the versions selected in the same
release plan, so consumers never reference an unpublished workspace range.

## Storefront release checklist

- Run the storefront reporter regression when changing Cart, Checkout, or
  error-catch. Reproduce the vendored reporter split, then check that both
  upgraded components report through the storefront's configured reporter.
- When a storefront needs a temporary `file:vendor/*.tgz` dependency, record
  every adopting repository, the source commit, and the planned npm replacement
  in the rollout issue. Include existing storefronts separately from the
  boilerplate template.
- After the matching npm package is available, follow up in each recorded
  repository. Replace the temporary reference, update the lockfile, run a frozen
  install and the storefront regression, and record the tested commit and the
  production deployment when applicable. Keep missing adoption evidence visible.
- If several SDK packages need to move together, link the package releases and
  describe the shared dependency and acceptance check in the rollout issue.
  Once System Agent supports coordinated releases, record the exact planned
  versions for all participating packages under `coordinated_packages` in
  `.github/system-agent-release-notes.json` before the first package publishes.
  Keep the map through publication retries so each verified member reports the
  same set. A later version of an individual package uses its own notice.

## Required repository setup

This repository is expected to be `merchisdk/merchi_ts`. If the final GitHub
repository name differs, update every package's `repository.url` before the
first release.

All workspace packages publish publicly under the `@merchi` npm organization:

| Package | Legacy package |
| --- | --- |
| `@merchi/sdk` | `merchi_sdk_ts` |
| `@merchi/product-form-sdk` | `merchi_sdk_product_form` |
| `@merchi/product-form` | `merchi_product_form` |
| `@merchi/invoice` | `merchi_invoice` |
| `@merchi/cart` | `merchi_cart` |
| `@merchi/checkout` | `merchi_checkout` |
| `@merchi/error-catch` | `merchi_sdk_error_catch` |
| `@merchi/product-editor` | `merchi_product_editor` |
| `@merchi/image-editor` | `merchi_image_editor` |

Each scoped package must be published once by a member with permission to
publish under `@merchi`. New scoped packages cannot use GitHub Actions trusted
publishing until that first version exists.

Perform the bootstrap publication from the exact commit already present on
`main`, not from an unmerged feature commit. Publish in the order produced by
`pnpm release:plan`; this ensures every internal dependency exists before its
consumers. The current initial order is:

1. `@merchi/error-catch`
2. `@merchi/image-editor`
3. `@merchi/invoice`
4. `@merchi/product-editor`
5. `@merchi/sdk`
6. `@merchi/checkout`
7. `@merchi/product-form`
8. `@merchi/product-form-sdk`
9. `@merchi/cart`

After the first publication, add this GitHub Actions trusted publisher in each
scoped package's settings on npmjs.com:

- Organization: `merchisdk`
- Repository: `merchi_ts`
- Workflow filename: `publish.yml`
- Allowed action: direct `npm publish`

Do not deprecate the legacy unscoped packages until downstream consumers have
migrated and the scoped releases have been verified. Subsequent scoped releases
need no long-lived npm token once trusted publishing is configured.

Keep the default workflow token read-only. Only the publish job needs
`contents: write` for package tags and `id-token: write` for npm trusted
publishing. The checkout does not persist the token. The final tag push uses
the GitHub CLI installed on the hosted runner. Keep branch protections in
force for the Actions bot.

## Local checks

```sh
pnpm release:test
pnpm release:plan
```

`release:plan` reads npm and Git history but does not change package versions.
The workflow alone calls it with `--write`.
