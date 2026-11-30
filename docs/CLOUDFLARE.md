# Cloudflare Workers Builds

This project is a Vite static-assets Worker. Build and deployment commands are
separate from the local Vite preview command.

## Repository configuration

- Wrangler is pinned to `4.135.0` in `package.json` and `package-lock.json`.
- `wrangler.jsonc` contains an empty `previews` block. There are no preview
  bindings or secrets that need separate values.
- CI runs `npm ci`, tests, typecheck, build and `npx wrangler --version`.

Worker Previews require Wrangler 4.135.0 or later. Older Wrangler 3.x emits a
deprecation message for `wrangler preview` and does not create the new Worker
Preview workflow.

## Workers Builds dashboard settings

Use the following settings:

| Setting | Value |
| --- | --- |
| Production branch | `main` |
| Build command | `npm run build` |
| Deploy command | `npx wrangler deploy` |
| Preview command | `npx wrangler preview` |

Do not put `npx wrangler preview` in the production Deploy command field.
Cloudflare runs the Deploy command for production deployments and the Preview
command for branch / pull-request Previews.

Do not substitute `npx wrangler dev`: it starts a local development server and
is not the Workers Builds Preview deployment command.

Do not use `wrangler versions upload` for branch previews. Version URLs use
production resources; Worker Previews are the correct branch / PR workflow.

Preview URLs are public by default. This app currently serves public static
assets and has no private Preview content; configure Cloudflare Access before
sharing a Preview if that changes.

## Safe verification sequence

1. Merge the reviewed Wrangler/configuration PR only after CI passes.
2. In Workers Builds, verify the four settings above without changing the
   production domain or route.
3. Push a non-production branch and confirm the Preview build returns a
   Preview URL.
4. Open the Preview URL and verify the static app, worker assets and PWA
   service worker.
5. Only deploy production from `main` using `npx wrangler deploy` after the
   Preview has been reviewed.

No dashboard setting, custom domain, production route or production deployment
is changed by this repository PR.
