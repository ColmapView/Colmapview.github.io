# Manifest access requirements

A manifest binds a scene to exact resources. Access metadata describes permissions
a reader may need; the provider remains the authority. Access is separate from
license, photo availability, compatibility and Hub publication permission.

## Contract

Native COLMAP manifests, versions 1–5, accept an optional `access` array:

```json
"access": [
  { "provider": "huggingface", "repository": "owner/dataset", "requirement": "gated" }
]
```

| Field | Meaning |
| --- | --- |
| `provider` | Currently only `huggingface`; other providers need a future explicit contract. |
| `repository` | Exact, case-sensitive dataset ID `owner/dataset`, without URL, revision or path. Model repositories are not supported. |
| `requirement` | `gated`: terms acceptance or publisher approval may be needed. `private`: an authorized account is required. |

Each declaration applies only to reads from that exact repository. Use multiple
declarations when geometry and media come from different repositories. Resource
URLs still determine paths and revisions; hints never rewrite them.

Omit `access` for unknown requirements or expected anonymous access. Omission is
**not** proof of public access. Arrays contain 1–16 unique repository IDs, each at
most 193 characters. Components start with a letter or digit and contain letters,
digits, dots, underscores or hyphens. Declarations reject unknown fields, including
tokens, secrets, request headers and custom login URLs.

This optional addition does not change resource interpretation and needs no new
manifest version. Older viewers ignore it and retain provider-error handling.
Video and archive features retain their existing version requirements. The
separate `colmapview-camera-dataset` format does not accept this field yet; its
provider-denial login handling still works.

## Viewer behavior

A hint alone never opens a login popup or blocks anonymous access. If a matching
repository refuses a model, geometry, settings or companion archive request
(401/403), sign in, accept terms or request access at Hugging Face as needed,
then choose **Retry loading**. Failed model reads leave the current scene open.

Opening a model does not establish access to every photo or video. Declare
checked media paths separately; access hints do not supply missing mappings.

Credentials stay in tab memory and go directly to recognized provider endpoints,
never to the Hub Worker. Never put credentials in any manifest field or URL.
This contract provides no proxy or way around publisher permissions.

## Hub publication

The curated Hub derives `requirement: gated` from reviewed source access metadata
and emits pinned native launch manifests. Cards show **Gated · HF login required**
with **Login required** placeholders instead of restricted preview pixels. Gate
status does not assert that photos or points are absent.

The operator-only `gatedPublicListing` flag permits publicly listed gated sources
in the curated catalog. A manifest declaration cannot grant that permission.
Private sources remain excluded. User **Share on Hub** publication still requires
server verification of anonymous public access; it never trusts a manifest hint
as proof. The Worker does not read restricted source bytes or store credentials.

## Authoring and maintenance

Start with [the gated-scene template](examples/gated-scene.manifest.json). Replace
the placeholder repository and pinned revision consistently. List only existing
files; retain camera calibration, registered names and selected geometry frames.
See [the manifest standard](dataset-manifests.md) for photo/mask paths and exact
video-frame bindings. No photo mapping or source-byte check is implied by a hint.

When permissions change, update the source review and generate new immutable
manifest assets. Retain old assets and stable short-link identities.
