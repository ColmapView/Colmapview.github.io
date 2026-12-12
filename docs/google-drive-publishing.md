# Publish datasets to Google Drive

Load a COLMAP reconstruction with its source photos or manifest-matched video frames, then choose **Share → Google Drive** in the viewer toolbar.

1. **Sign in** with Google and allow ColmapView to create and manage the files it creates in Drive.
2. Choose a ZIP file name. Files are saved in **My Drive**.
3. **Access → Anyone with the link** is the default. Choose **Private** to restrict access. ColmapView enables reader access after verifying the upload. An organization's sharing policy can prevent this step.
4. Click **Save private dataset** or **Publish shared dataset**. After completion, copy the viewer link or open the file in Drive. Loading another dataset returns the dialog to a new form, clearing a finished publication's link or a stopped one's status; editing the model also clears a finished publication's link.

Public viewer links to supported Drive archives need no sign-in when the Drive API key is configured. Private recipients must have permission and authorize the archive through Picker or Drive Open with, unless the app already has access. Loading supports ZIP and TAR, including compressed TAR; publication creates ZIP. Loading and publishing share the [tab-local Google connection](account-sessions.md). Sign-in never starts an upload. Sign out clears this tab; it does not revoke the provider grant or remove files.

Private save and reopening through Drive's actual Open with menu passed on October 20, 2026 with viewer 0.19.5. See the [dated browser-only validation](account-sessions.md#live-checks--2026-10-20).

After the upload is verified, ColmapView creates a Spatial Hub link with the current-view thumbnail and metadata where the Hub is enabled: a short name when the ZIP is shared with anyone with the link, an unguessable one when it is private. The result shows the Share link. If the Hub request fails, **Retry Hub link** retries only that step; it never repeats the Drive upload. Reopening the dialog keeps the completed result, and after a new dataset or an edit resets it, the Previous upload block keeps the Hub link.

Share links use `https://colmapview.opsiclear.com/s/<id>` and open the saved viewer URL directly. Existing `/hub/<id>` links and private delete links still work. Updated viewers accept the shorter address only when it identifies the same record on the configured Hub origin; older Hub responses remain supported.

## Dataset contents

The ZIP contains the current COLMAP reconstruction in binary format, source photos or matched video frames, available masks, the active splat, and embedded `colmapview.yaml` settings. Pending reconstruction transforms are applied to exported COLMAP data, with the splat transform and current viewer settings saved for reopening. Apply pending image deletions before publishing.

**Images → Source formats** preserves source photo bytes and metadata by default. Video-backed views save the manifest’s fixed matched frame as PNG, or JPEG at 95% quality for JPEG filenames. Playing or seeking keeps this image selection unchanged; source recordings stay at their original host. Choose **JPEG (85% quality)** for lossy full-resolution copies without metadata and with transparency flattened on white. Image names and mask references change together; pixel coordinates, masks and splats are preserved. JPEG, PNG, WebP, GIF, BMP, and TIFF sources are supported when the browser can decode them, up to 64 megapixels and 128 MiB per image. For unsupported files, switch back to **Source formats**.

Publication copies the active splat, rather than every catalogued splat. Originals from local files, archives, and remote URLs are supported. Private Hugging Face source assets require the existing repository read connection; dataset files are pinned to a commit before copying, while files in Hugging Face model or Space repositories are copied unpinned, like other hosts' files. The source repository and its visibility are unchanged.

The complete ZIP, including overhead, must fit **2 GiB**. JPEG copies count at their encoded size. Individual source images and masks are limited to **128 MiB**; exported COLMAP files and the splat are bounded only by the ZIP. On hosts without a file listing, if all mask requests for the first eight images return 404, later masks are treated as absent. If requests return 403 or are blocked, the viewer checks each image.

## Progress and recovery

Keep the browser tab open. Closing the dialog leaves publication running; reopen it with **Share → Google Drive**. Closing or reloading the tab loses its upload state and connection. Sign in again for another upload; an interrupted upload does not resume after reload.

Retry resumes the same file directly with Google and verifies its size and checksum. Reconnect the same Google account if sign-in expires. Loading another dataset cancels publication. Editing the model or marking images for deletion cancels ZIP preparation, but an already prepared ZIP keeps uploading.

**Cancel upload** stops transfers. A completed file or sharing change may remain in Drive, so review its Drive link before starting another publication. ColmapView does not automatically delete files. Every new publication creates a new file; existing Drive datasets are not overwritten.

The recovery dialog shows a Drive file link after Google confirms that the file exists. If the upload failed before that confirmation, use **Check upload and retry** to reconcile its status.

## Deployment configuration

Use the separate development or production Google Cloud project and web OAuth client described in [Drive loading setup](google-drive-loading.md). Hosted Drive publication is enabled only at `https://colmapview.opsiclear.com`; GitHub and Pages previews offer an explicit link there. Enable **Google Drive API**, register the exact custom JavaScript origin, and configure the production `CUSTOM_GOOGLE_DRIVE_CLIENT_ID` repository variable. Private archive reopening also needs **Google Picker API**, `CUSTOM_GOOGLE_DRIVE_APP_ID` (the same project's numeric number), and `CUSTOM_GOOGLE_DRIVE_API_KEY`. The custom build maps these to their `VITE_` values and explicitly enables Drive only at that origin. Local development uses the existing `VITE_` settings. See [dual-host deployment](dual-hosting.md).

Loading and publishing share the Google connection; there is no separate publication flag. Google Identity Services uses a token popup and the public client ID. No client secret, refresh-token store or application server callback is needed. Dataset transfers go directly between the browser and Google.

Declare `https://www.googleapis.com/auth/drive.file` and the optional installation scope `https://www.googleapis.com/auth/drive.install` in **Data Access**. Ordinary loading and publishing request only `drive.file`. An existing tab connection is reused. Only **Add to Google Drive** also requests `drive.install` to enable the Open with menu. File access covers app-created, user-selected or Drive-opened files. Both Drive scopes are non-sensitive. See [Drive app setup](google-drive-open-with.md).

**Live setup, 2026-10-06 UTC, baseline `c517`:** the separate production project is External / Production; Google confirms scope verification is not required and branding is verified and shown to users. Real production consent and private ZIP publication passed, with receipt verification of size, MD5, operation ownership and `shared=false`. A fresh page reopened the private viewer link through sign-in and native Picker, loading one camera, two images and one point with both 4 × 3 JPEG gallery images decoded; Picker frames were disposed. The release gate is now enabled. Use real decodable photo originals for this rehearsal; mock mask PNG/hash fixtures are unsuitable. See the [dated handoff and optional live checklist](dual-hosting.md#optional-live-provider-checklist). The separate development project remains Testing.

Add eligible accounts as test users while the OAuth app is in testing mode. Google requires authorization to grant per-file access. Access tokens stay in tab memory and never enter exports, shared links or our Worker. Sign out clears that connection and cancels active publication. Never add a client secret to Vite.

Test accounts can see Google's **Google hasn't verified this app** warning with a **Continue** button before the permission screen. This indicates a development app; it does not mean a Drive file was uploaded. The app's production status and required verification must be configured before offering sign-in to everyone. See [Google's OAuth app states](https://developers.google.com/identity/protocols/oauth2/production-readiness/overview).

Configure the production repository secret `CUSTOM_GOOGLE_DRIVE_API_KEY` as described in the loading guide so shared viewer links can open anonymously on the custom host. The key is public browser configuration and must be restricted to Drive API, Picker API, the custom host's referrers and `https://docs.google.com/*` for Picker. The old Testing repository settings are not inherited by production profiles.

References: [Drive authorization scopes](https://developers.google.com/workspace/drive/api/guides/api-specific-auth), [browser token model](https://developers.google.com/identity/oauth2/web/guides/use-token-model), [resumable uploads](https://developers.google.com/workspace/drive/api/guides/manage-uploads).
