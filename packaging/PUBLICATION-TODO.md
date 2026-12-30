# Publication execution checklist

Updated: 2026-12-30. Existing logo and compatibility identifiers stay unchanged.

## Current release: 0.15.8

Source: [`6d008b1`](https://github.com/shreyam1008/markpad/commit/6d008b1928627358c7573d42d508a219513ec634).
[Main CI](https://github.com/shreyam1008/markpad/actions/runs/52721923928)
and all eight [release jobs](https://github.com/shreyam1008/markpad/actions/runs/52721924680)
passed. All ten download URLs returned HTTP 200. The downloaded files matched
their published sizes, SHA-256 digests and workflow artifacts. See
[package sizes and memory measurements](../BUNDLE_BUDGET.md#quillpane-0158-2026-12-30).

| Channel | State on 30 December 2026 |
|---|---|
| GitHub | [**0.15.8 published**](https://github.com/shreyam1008/markpad/releases/tag/v0.15.8) as the latest stable release |
| Website / signed APT | [**0.15.8 live**](https://quillpane.shreyam1008.com.np/#downloads). The homepage and Windows guide link to the release. Both indexes matched the signed `InRelease` and the `.deb` matched GitHub byte for byte. The [public HTTPS install and removal](https://github.com/shreyam1008/markpad/actions/runs/52721924680/job/163173747384) passed |
| Scoop | [**0.15.8 live**](https://github.com/shreyam1008/scoop-bucket/pull/24), merge `fbb1656`. Verified the public Setup URL and SHA-256. Windows install, version, uninstall and autoupdate checks passed [before](https://github.com/shreyam1008/scoop-bucket/actions/runs/52723592990) and [after merge](https://github.com/shreyam1008/scoop-bucket/actions/runs/52723946230) |
| WinGet | [**0.15.8 submitted**](https://github.com/microsoft/winget-pkgs/pull/521832) for `ShreyamAdhikari.Markpad`. The three uploaded files match the manifests validated against schema 1.28 on Linux. The installer URL and SHA-256 match Windows Setup. Upstream validation and merge are pending |
| Microsoft Store | **0.15.8.0 in certification**. Submission 7 includes the validated x64 MSIX and updated English release notes. Publication starts after approval. The [public catalogs](https://apps.microsoft.com/detail/9MZDJLQ6V8L3) for India, Nepal and the US still reported **0.15.7.0** after submission |
| Snap Store | **0.13.4 candidate, revision 1** is the only public amd64 channel. The 0.15.8 Snap and checksum are on GitHub. Once the publisher configures `SNAPCRAFT_STORE_CREDENTIALS`, run [Publish verified Snap artifact](https://github.com/shreyam1008/markpad/actions/workflows/snap-publish.yml) for `v0.15.8` and test the candidate before promotion |
| Flathub | **Unpublished**. The [portal PR](https://github.com/shreyam1008/markpad/pull/12) remains a draft. Flatpak validation, portal testing and human submission are still required |

In a disposable Linux profile, Help in the published 0.15.7 executable
downloaded and installed 0.15.8. The new process reopened the same note,
whose bytes were unchanged, and a second check reported 0.15.8 as current.
The public install script also upgraded 0.15.7 and detected the current
version on a second run. A separate upgrade test preserved a dirty draft,
Editor mode, theme, interface scale, text size and reduced motion. Both
new sidebar preferences defaulted to visible.

The Linux executable matched the copies in the `.deb` and AppImage.
Offline checks covered the file menu at 130% scale, keyboard and pointer
copy actions, Settings and Help search, navigation, Find and reopening.
TXT and JSON edits preserved CRLF through Save, Undo and Redo. Copying
the original JSON returned all 5,320,897 bytes.

Windows Setup and MSIX contained the standalone x64 executable. The macOS
arm64 DMG and ZIP matched in executable, icon and version. The Snap passed
checksum, strict confinement metadata and version checks. Windows and
macOS GUI upgrades and a confined Snap launch remain unverified.

Windows Setup SHA-256: `6ff0bcedcfced85245bc7413f26e1506e1508bb74b4829a987879de16c311123`.
MSIX SHA-256: `46e4e8ab929ff7c1d8e8e189754967ce7d60d41a31e2898239749cafd267ac87`.
Snap SHA-256: `ef139011a966b91e01d793faec8e6df9bf69e110283eb89f6b3d5aead8652225`.

## Previous release: 0.15.7

Source: [`b4fd92e`](https://github.com/shreyam1008/markpad/commit/b4fd92ec05115037dc5c33dc75bbe8f0b4db38df).
[Main CI](https://github.com/shreyam1008/markpad/actions/runs/52706659154)
and the [release workflow](https://github.com/shreyam1008/markpad/actions/runs/52706658555)
passed. All ten downloads returned HTTP 200 and matched both the published
SHA-256 digests and the workflow artifacts byte for byte. The
[release notes](https://github.com/shreyam1008/markpad/releases/tag/v0.15.7)
compare sizes and timings across 0.15.4–0.15.7, including memory increases
and slower log opening. [Methods and measurements](../BUNDLE_BUDGET.md#quillpane-0157-2026-12-30).

| Channel | State on 30 December 2026 |
|---|---|
| GitHub | [**0.15.7 published**](https://github.com/shreyam1008/markpad/releases/tag/v0.15.7) as the latest stable release |
| Website / signed APT | [**0.15.7 live**](https://quillpane.shreyam1008.com.np/#downloads). The homepage and Windows guide point to the release. Both package indexes match the signed `InRelease`, and the `.deb` matches GitHub. The [public HTTPS installation and removal](https://github.com/shreyam1008/markpad/actions/runs/52706658555/job/163124371374) passed on retry |
| Scoop | [**0.15.7 live**](https://github.com/shreyam1008/scoop-bucket/pull/23), merge `68c6a9c`. The public manifest matches the Setup URL and SHA-256. Windows install, version, uninstall and autoupdate checks passed [before](https://github.com/shreyam1008/scoop-bucket/actions/runs/52708370997) and [after merge](https://github.com/shreyam1008/scoop-bucket/actions/runs/52708620648) |
| WinGet | [**0.15.7 merged**](https://github.com/microsoft/winget-pkgs/pull/521734) as `3e905ba` for `ShreyamAdhikari.Markpad`. All three public manifests match the files validated against schema 1.28. The installer URL and SHA-256 match Windows Setup |
| Microsoft Store | [**0.15.7.0 live**](https://apps.microsoft.com/detail/9MZDJLQ6V8L3) following submission 6. The public catalogs for India, Nepal and the US returned `shreyam1008.Quillpane_0.15.7.0_x64__ax0kgekbzfne6` |
| Snap Store | **0.13.4 candidate, revision 1**, stable empty. The 0.15.7 Snap and checksum are on GitHub. Once the publisher configures `SNAPCRAFT_STORE_CREDENTIALS`, run [Publish verified Snap artifact](https://github.com/shreyam1008/markpad/actions/workflows/snap-publish.yml) for `v0.15.7` and test the candidate before promotion |
| Flathub | **Unpublished**. The [portal PR](https://github.com/shreyam1008/markpad/pull/12) remains a draft. Flatpak validation, portal testing and human submission remain outstanding |

The first public APT check saw the new signed index while the package URL
still returned 404. Retrying the deployment verified the install. The
workflow now retries the authenticated download before running installation
once. The initial failure skipped the two page notifications. After
confirming both deployed pages and the ownership key, IndexNow returned
HTTP 200 for the homepage and Windows guide.

Help on 0.15.6 installed the public 0.15.7 binary in an isolated Linux
profile and reopened the original note. The install script also upgraded
0.15.6 and recognized a second invocation as current. The Linux standalone,
Debian package and AppImage contain identical executables. The standalone
and extracted AppImage passed offline line and column navigation, copying,
reopening and Find without Bun or Node.js on `PATH`. The standalone copied
all 5,320,897 bytes of a JSON file. TXT and JSON edits at the selected
position preserved CRLF bytes through Save, Undo, Redo and reopening.

Windows Setup and MSIX contain the standalone x64 executable. The macOS
arm64 DMG and ZIP match in executable, icon and version metadata. The
Snap checksum, strict confinement declaration and executable version passed.
Windows and macOS GUI upgrades and a confined Snap launch remain unverified.

Windows Setup SHA-256: `ed323aaa1ae6cb1d492fe35f104219170ff5069287f15723a4ade80d5e6e3fcd`.
MSIX SHA-256: `7e646f51dccfe2f543c3f9604dbcbbde4a91fe5ae4563561441d49da90869bf9`.
Snap SHA-256: `13a910a40e79e989175871f8518e736ddb8de4e07d69399ad0d9f4bb5b59458a`.

## Previous release: 0.15.6

Source: [`4651c33`](https://github.com/shreyam1008/markpad/commit/4651c3314356bb3df81efba721fbb18ba83f9c5d).
[Main CI](https://github.com/shreyam1008/markpad/actions/runs/52688250641)
and the [release workflow](https://github.com/shreyam1008/markpad/actions/runs/52688250615)
passed. All ten downloads returned HTTP 200 and matched their published sizes
and SHA-256 digests. The Linux standalone, `.deb` and AppImage contain the
same executable. Windows Setup and MSIX contain the standalone Windows
executable. The macOS arm64 DMG and ZIP match in executable and version
metadata. The Snap checksum, metadata and executable version passed.

| Channel | State on 30 December 2026 |
|---|---|
| GitHub | [**0.15.6 published**](https://github.com/shreyam1008/markpad/releases/tag/v0.15.6) as the latest stable release |
| Website / signed APT | [**0.15.6 live**](https://quillpane.shreyam1008.com.np/#downloads). The homepage and Windows guide link to the new downloads. Both package indexes match the signed `InRelease`, and the `.deb` matches GitHub byte for byte. The [public HTTPS install and removal](https://github.com/shreyam1008/markpad/actions/runs/52688250615/job/163062178488) passed |
| Scoop | [**0.15.6 live**](https://github.com/shreyam1008/scoop-bucket/pull/22), merge `f029903`. The public manifest matches the Setup URL and SHA-256. Windows install, version, uninstall and autoupdate checks passed [before](https://github.com/shreyam1008/scoop-bucket/actions/runs/52689606983) and [after merge](https://github.com/shreyam1008/scoop-bucket/actions/runs/52689823126) |
| WinGet | [**0.15.6 merged**](https://github.com/microsoft/winget-pkgs/pull/521602) as `1053484` for `ShreyamAdhikari.Markpad`. After merge, [all three manifests](https://github.com/microsoft/winget-pkgs/tree/1053484fbf719fbd0f7ce16d374a4d88c2fbb417/manifests/s/ShreyamAdhikari/Markpad/0.15.6) matched the validated files byte for byte. The installer URL and SHA-256 match the release |
| Microsoft Store | [**0.15.6.0 live**](https://apps.microsoft.com/detail/9MZDJLQ6V8L3) following submission 5. The public catalogs for [India](https://displaycatalog.mp.microsoft.com/v7.0/products/9MZDJLQ6V8L3?market=IN&languages=en-us), [Nepal](https://displaycatalog.mp.microsoft.com/v7.0/products/9MZDJLQ6V8L3?market=NP&languages=en-us) and the [US](https://displaycatalog.mp.microsoft.com/v7.0/products/9MZDJLQ6V8L3?market=US&languages=en-us) all returned `shreyam1008.Quillpane_0.15.6.0_x64__ax0kgekbzfne6` |
| Snap Store | **0.13.4 candidate, revision 1**. The 0.15.6 Snap and checksum are on GitHub. Once the publisher configures `SNAPCRAFT_STORE_CREDENTIALS`, run [Publish verified Snap artifact](https://github.com/shreyam1008/markpad/actions/workflows/snap-publish.yml) for `v0.15.6` and test the candidate before promotion |
| Flathub | **Unpublished**. The [portal PR](https://github.com/shreyam1008/markpad/pull/12) remains a draft. Flatpak validation, portal testing and human submission are outstanding |

In an isolated Linux profile, Help on 0.15.5 downloaded the public 0.15.6
binary, installed it and reopened the same note. The installed bytes matched
GitHub. The downloaded app copied a complete 5,320,897-byte JSON file offline.
On TXT and JSON, a Viewer click at line 27, column 20 placed the next typed
character there in Editor. Multiline copy, Save, Undo, Redo and Select All
after reopening preserved CRLF bytes.

In WebKitGTK at 1180 × 680, the numbered viewport grew from 506 to 574 px.
Markdown Editor, Split, Preview and Source now all start at y=78. The
document area, mode buttons and status bar held their positions across
1,731 sampled frames at 720 and 1180 px in ten text formats. Separate
Markdown, TXT and JSON checks covered six widths and 80–150% interface
scale. The Windows and macOS GUIs were not exercised in this run.
[Timings and package sizes](../BUNDLE_BUDGET.md#quillpane-0156-2026-12-30).

Windows Setup SHA-256: `73ad02477ffc933089b38ff47cf071bf39a287e93ff175c852ebac42a3d5bd7f`.
MSIX SHA-256: `16f0547b9954f89f635bfcda8a26037e2827b36c31e6b73c0e9a2af3e0947dee`.
Snap SHA-256: `f470027cc5eaa1eb9a1ae721cbe1facfd9fd8236fb84e4c3b2f1ae9a0eea6f79`.

## Previous release: 0.15.5

Source: [`d7e504c`](https://github.com/shreyam1008/markpad/commit/d7e504ce742214dad45979a915c7ed53c783ff6e).
[Main CI](https://github.com/shreyam1008/markpad/actions/runs/49715888286)
and the [release workflow](https://github.com/shreyam1008/markpad/actions/runs/49715888967)
passed. All ten public downloads returned HTTP 200 and matched their GitHub
SHA-256 digests. Linux standalone, `.deb` and AppImage contain identical
executables, as do Windows standalone, Setup and MSIX. The macOS arm64 DMG
and ZIP share the same executable and version metadata. The Snap checksum,
package metadata and executable version also passed.

| Channel | State on 16 December 2026 |
|---|---|
| GitHub | [**0.15.5 published**](https://github.com/shreyam1008/markpad/releases/tag/v0.15.5) as the latest stable release |
| Website / signed APT | [**0.15.5 live**](https://quillpane.shreyam1008.com.np/#downloads). The homepage and Windows guide point to the new downloads. Both package indexes authenticate against `InRelease`, the `.deb` matches GitHub byte for byte and the [anonymous HTTPS install and removal](https://github.com/shreyam1008/markpad/actions/runs/49715888967/job/153151503903) passed |
| Scoop | [**0.15.5 live**](https://github.com/shreyam1008/scoop-bucket/pull/17), merge `27d197d`. The public manifest matches the verified Setup URL and SHA-256. [Windows install, version, uninstall and autoupdate checks](https://github.com/shreyam1008/scoop-bucket/actions/runs/49717626042) passed |
| WinGet | [**0.15.5 submitted**](https://github.com/microsoft/winget-pkgs/pull/507903) for `ShreyamAdhikari.Markpad`. All three schema 1.28 manifests and the installer digest were verified. The CLA, upstream PR and manifest checks passed. Further validation and review are pending; [0.15.4](https://github.com/microsoft/winget-pkgs/pull/501640) is merged |
| Microsoft Store | **0.14.2.0** is in the public India catalog. The signed-in Partner Center session redirected the [existing product](https://partner.microsoft.com/en-us/dashboard/products/9MZDJLQ6V8L3/overview) to Home without Apps and games access. A publisher with that access needs to submit the verified **0.15.5.0** x64 MSIX |
| Snap Store | **0.13.4 candidate, revision 1** only. The verified **0.15.5** Snap is on GitHub. Configure `SNAPCRAFT_STORE_CREDENTIALS` to run the candidate publishing workflow |
| Flathub | **Unpublished**. The [portal PR](https://github.com/shreyam1008/markpad/pull/12) remains a draft. Complete Flatpak validation, portal testing and human submission |

In an isolated Linux profile, Help on 0.15.4 found and installed the public
0.15.5 update. The new process reopened the original note and the installed
binary matched the download. The downloaded Linux app copied a complete
5.06 MiB JSON file offline. On both TXT and JSON, a Viewer click at line 27,
column 20 placed the first typed character there in Editor. Multiline copy,
Save, Undo, Redo and Select All after reopening preserved exact CRLF bytes.
An instrumented Windows 11 WebView2 run verified a backward selection,
copy feedback, edit promotion, focus and safe cancellation of Delete. The
Windows test captured the clipboard call; the OS clipboard was tested on
Linux. No macOS GUI test was performed.
[Paired timings and package sizes](../BUNDLE_BUDGET.md#quillpane-0155-2026-12-16).

Windows Setup SHA-256: `c5971d2eb6c0338557175a10187827965f5d224b4fbf5892321afa0059374243`.
MSIX SHA-256: `0b013c897e3beb3a05535785c7d97c6a474309a59cb1f4face9957134c379a05`.
Snap SHA-256: `b2e6745971c8c71f005e72a6056f57d8268215c807167df67efb2b5c038f57a6`.

## Previous release: 0.15.4

Source: [`d54936b`](https://github.com/shreyam1008/markpad/commit/d54936b21250fff95d8c582e01c6aebc11ecc1d8).
[Main CI](https://github.com/shreyam1008/markpad/actions/runs/48330420079) and
the [tag workflow](https://github.com/shreyam1008/markpad/actions/runs/48330420861)
passed. The macOS job needed a retry after GitHub could not assign its first
runner. All ten public downloads returned HTTP 200 and matched their published
SHA-256 digests. Linux standalone, `.deb`, and AppImage contain the same
executable; Windows standalone, NSIS, and MSIX match, as do the macOS arm64
DMG and ZIP bundles.

| Channel | State on 9 December 2026 |
|---|---|
| GitHub | [**0.15.4 published**](https://github.com/shreyam1008/markpad/releases/tag/v0.15.4), with all ten files verified |
| Website / signed APT | [**0.15.4 live**](https://quillpane.shreyam1008.com.np/#downloads). The homepage and Windows guide point to this release. The [public APT install/removal job](https://github.com/shreyam1008/markpad/actions/runs/48330420861/job/148420027063) passed; both indexes authenticate against `InRelease`, and the `.deb` matches GitHub byte for byte |
| Scoop | [**0.15.4 live**](https://github.com/shreyam1008/scoop-bucket/pull/13), merge `65a8891`. The [Windows install, version, uninstall, and autoupdate checks](https://github.com/shreyam1008/scoop-bucket/actions/runs/48337253023) passed, and the public manifest matches the release installer |
| WinGet | [**0.15.4 merged**](https://github.com/microsoft/winget-pkgs/pull/501640) on 9 December 2026 for `ShreyamAdhikari.Markpad`. All three schema 1.28 manifests are in the upstream catalog |
| Microsoft Store | **0.14.2.0** remains in the public India catalog. The verified **0.15.4.0** x64 MSIX awaits sign-in to the publisher account that can access the existing [Partner Center listing](https://partner.microsoft.com/en-us/dashboard/products/9MZDJLQ6V8L3/overview) |
| Snap Store | **0.13.4 candidate, revision 1**; stable is empty. The verified **0.15.4** Snap is available from GitHub. Store upload requires `SNAPCRAFT_STORE_CREDENTIALS` |
| Flathub | **Unpublished**. The [portal PR](https://github.com/shreyam1008/markpad/pull/12) remains a draft |

In an isolated native Linux session, Help detected **0.15.4** from **0.15.3**,
downloaded and installed the public standalone executable, and restarted on the
original note. The installed bytes match the published binary. The production
Linux binary also copied the entire 5.06 MiB JSON regression file offline.
Native Linux checks exercised the numbered modes, folding, clipboard, recovery,
and 720 px layout. An isolated Windows 11 WebView2 run verified the raw large-file
response, 16 px scrollbar, navigation, zoom, and switching a promoted JSON file
between Editor and read-only Viewer. [Paired Linux measurements and bundle sizes](../BUNDLE_BUDGET.md#quillpane-0154-2026-12-09).

Windows Setup SHA-256: `7727881848ac3857f148a144a650eb890f692f0b446f40d0529f489927344917`.
MSIX SHA-256: `0f0449405b0ded90ffbae9a35634b1d4c44a7eb29b222c4bcc81880c230e3b52`.
Snap SHA-256: `12709b6da29edb67d613afe1d531aa3a8a43a0916ade87b9ac470e57bc5f03e9`.

## Previous release: 0.15.3

Source: [`ccd8fa1`](https://github.com/shreyam1008/markpad/commit/ccd8fa1f3046ac41c2da1d1c18cb8fd1be0dad40).
[Main CI](https://github.com/shreyam1008/markpad/actions/runs/48286837588) and
the [tag workflow](https://github.com/shreyam1008/markpad/actions/runs/48286838065)
passed, including the native Linux smoke, all four package builds, and the
public APT installation/removal. All ten downloads returned HTTP 200 and
matched GitHub's SHA-256 digests. Linux standalone, `.deb`, and AppImage
contain identical executables; the Windows standalone, NSIS installer, and
MSIX match, as do the macOS arm64 DMG and ZIP bundles.

| Channel | State on 9 December 2026 |
|---|---|
| GitHub | [**0.15.3 published**](https://github.com/shreyam1008/markpad/releases/tag/v0.15.3), with all ten verified files |
| Website / signed APT | [**0.15.3 live**](https://quillpane.shreyam1008.com.np/#downloads). The [public APT job](https://github.com/shreyam1008/markpad/actions/runs/48286838065/job/148250062835) passed; both package indexes authenticate against `InRelease`, and the `.deb` is byte-identical to GitHub |
| Scoop | [**0.15.3 live**](https://github.com/shreyam1008/scoop-bucket/pull/12), merge `7ac23f0`. The [Windows install, version, uninstall, and autoupdate checks](https://github.com/shreyam1008/scoop-bucket/actions/runs/48288758582) passed, and the public manifest matches the release installer |
| WinGet | [**0.15.3 merged**](https://github.com/microsoft/winget-pkgs/pull/501447) for `ShreyamAdhikari.Markpad`. The three manifests are in the upstream catalog |
| Microsoft Store | **0.14.2.0** remains in the public India catalog. The verified **0.15.3.0** x64 MSIX requires access to the Quillpane listing in [Partner Center](https://partner.microsoft.com/en-us/dashboard/products/9MZDJLQ6V8L3/overview); the connected session could not open the listing |
| Snap Store | **0.13.4 candidate, revision 1**; stable is empty. The verified 0.15.3 Snap is on GitHub. Store upload requires `SNAPCRAFT_STORE_CREDENTIALS` |
| Flathub | **Unpublished**. The [portal PR](https://github.com/shreyam1008/markpad/pull/12) remains a draft |

The public Linux executable copied the complete original JSON regression
file offline. A fresh-profile replay of that one **5.06 MiB, 8,701-line**
file took **905 → 924 ms** from launch to first content and used
**189.7 → 190.2 MiB** settled process-tree PSS (three paired runs,
v0.15.2 → v0.15.3). Warm tab and disk-indexing numbers are in the
[release benchmarks](../docs/performance-source-editor-2026-12.md#release-verification-runs).
An isolated Windows 11 WebView2 build verified the raw buffered response for
a 2,765,046-byte JSON file, the 16 px scrollbar, page/start/end controls,
text zoom, and edit promotion. A visible Windows GUI pass and a macOS GUI
pass were not part of this verification.

Windows Setup SHA-256: `2b644a578c036f867ffe4aada78510be9679b4541e48bc303ebb0e17de9028f8`.
MSIX SHA-256: `aeb124af70e77f14c34a15f33f217b858775c93962a655a35e2c147faa1dcbfb`.
Snap SHA-256: `ba289f404b38382e4e6a170db06a6d2414c9957bfa35f9f9c28715058282e4df`.

## Previous release: 0.15.2

Source: [`fd5cac0`](https://github.com/shreyam1008/markpad/commit/fd5cac07aefa5d6110b1b3330027ebbcae329aef).
[Main CI](https://github.com/shreyam1008/markpad/actions/runs/48232723291)
and all four [release packaging jobs](https://github.com/shreyam1008/markpad/actions/runs/48232724112)
passed. All ten public downloads returned HTTP 200 and matched GitHub's
SHA-256 digests. The standalone, `.deb`, and AppImage binaries match;
NSIS and MSIX contain identical Windows executables, and the DMG and ZIP
contain the same arm64 application. The published Linux binary opened and
copied the full original JSON regression file in an offline session.

| Channel | State on 9 December 2026 |
|---|---|
| GitHub | [**0.15.2 published**](https://github.com/shreyam1008/markpad/releases/tag/v0.15.2), with release notes and all ten verified files |
| Website / signed APT | [**0.15.2 live**](https://quillpane.shreyam1008.com.np/#downloads). The homepage and Windows guide link to this release, both package indexes verify against `InRelease`, and the `.deb` matches GitHub byte for byte |
| Scoop | [**0.15.2 live**](https://github.com/shreyam1008/scoop-bucket/pull/11), merge `8a6bd18`; [Windows install, version, uninstall, and autoupdate passed](https://github.com/shreyam1008/scoop-bucket/actions/runs/48234022144), and the public manifest matches the published installer |
| WinGet | [**0.15.2 merged**](https://github.com/microsoft/winget-pkgs/pull/501224) for `ShreyamAdhikari.Markpad`. All three manifests validated against schema 1.28; installer digest and CLA passed |
| Microsoft Store | The public India catalog lists **0.14.2.0**. The verified **0.15.2.0** x64 MSIX awaits access to the Quillpane publisher account in [Partner Center](https://partner.microsoft.com/en-us/dashboard/products/9MZDJLQ6V8L3/overview) |
| Snap Store | **0.13.4 candidate, revision 1**; stable is empty. The verified 0.15.2 Snap is on GitHub. Store upload requires `SNAPCRAFT_STORE_CREDENTIALS` |
| Flathub | **Unpublished**. The [separate portal PR](https://github.com/shreyam1008/markpad/pull/12) remains a draft |

The first automated public APT check received a stale compressed index during
Cloudflare propagation. Follow-up `9bea792` makes gzip output reproducible and
waits for APT to authenticate its indexes and see the expected version.
[The follow-up deployment](https://github.com/shreyam1008/markpad/actions/runs/48234375431)
passed installation and removal of 0.15.2 from the anonymous signed HTTPS
repository. The deployed indexes and package were rechecked separately.

Windows Setup SHA-256: `8e14f5982a9d18aa4fcc8c9c8290934eb70b3bca48c4c891d09138ce9833c1c0`.
MSIX SHA-256: `42c6f58fc004f4a0aeb37ba01dc7483c3aa9c91505098cdd585814331d2474d2`.
Snap SHA-256: `f1180b996e40604edb55f666d88552f17c985d337802e75c59d70f0b963248e4`.

## Previous release: 0.15.1

Source: [`90e9354`](https://github.com/shreyam1008/markpad/commit/90e9354df15eb91ba4630c29dec2b36646eee1fa).
[Release run 48009581659](https://github.com/shreyam1008/markpad/actions/runs/48009581659)
passed all platform builds and deployment. All ten published assets matched their
SHA-256 digests. The published Linux binary opened and copied an exact preview
page from the large JSON regression file in an isolated session.

| Channel | State on 8 December 2026 |
|---|---|
| GitHub | [**0.15.1 published**](https://github.com/shreyam1008/markpad/releases/tag/v0.15.1), with a short changelog and all platform downloads |
| Website / signed APT | [**0.15.1 live**](https://quillpane.shreyam1008.com.np/#downloads). The homepage and Windows guide link to the release; verified signed APT metadata and the exact GitHub `.deb` |
| Scoop | [**0.15.1 live**](https://github.com/shreyam1008/scoop-bucket/pull/10), merge `97092cf`; [Windows install, version, uninstall and autoupdate checks passed](https://github.com/shreyam1008/scoop-bucket/actions/runs/48012658495) |
| WinGet | [**0.15.1 published**](https://github.com/microsoft/winget-pkgs/pull/499896) for `ShreyamAdhikari.Markpad`; manifest schema, installer digest and CLA verified |
| Microsoft Store | Last verified public version **0.14.2.0**. The **0.15.1.0** x64 MSIX matches the published executable. Submission requires signing in to [Partner Center](https://partner.microsoft.com/en-us/dashboard/products/9MZDJLQ6V8L3/overview) with the Quillpane publisher account |
| Snap Store | **0.13.4 candidate, revision 1**; stable is empty. The verified 0.15.1 Snap is available on GitHub. Store upload requires `SNAPCRAFT_STORE_CREDENTIALS` |
| Flathub | **Unpublished**; [the separate portal PR](https://github.com/shreyam1008/markpad/pull/12) is still a draft |

Windows Setup SHA-256: `6434c4969239cbe0dcc769e9dd2005750643db0afc5952e8511c1f7f31554d1b`.
MSIX SHA-256: `1150720152f3f624614915d5e29641c07c846a43c50bd8254efd9e4dff187015`.
Snap SHA-256: `822c3559a1f7d2c426acaa98c8a6faa793bdd01e5ce52af9dabda7797e10c8e7`.

## Previous full release: 0.15.0

Source: `c7d81d81458e024f22c07217eae75fe204454b88`, [PR #20](https://github.com/shreyam1008/markpad/pull/20).
[Release run 47674035061](https://github.com/shreyam1008/markpad/actions/runs/47674035061)
passed the platform builds and signed APT/site deployment. All ten published
assets matched GitHub's SHA-256 digests and the workflow artifacts.

| Channel | Verified state on 6 December 2026 |
|---|---|
| GitHub | [**0.15.0 published**](https://github.com/shreyam1008/markpad/releases/tag/v0.15.0), Linux x64, Windows x64, Apple silicon macOS, and Snap assets |
| Website / signed APT | [**0.15.0 live**](https://quillpane.shreyam1008.com.np/); the Windows guide, task-board guide, and sample files are live. Anonymous HTTPS install/removal passed, and the authenticated `.deb` matches GitHub |
| Scoop | [**0.15.0 live**](https://github.com/shreyam1008/scoop-bucket/pull/8), merge `622e20c`; [Windows install, uninstall, version, and autoupdate checks passed](https://github.com/shreyam1008/scoop-bucket/actions/runs/47675317855) |
| WinGet | [**0.15.0 accepted**](https://github.com/microsoft/winget-pkgs/pull/498606) and verified in the default catalog on 7 December with the matching NSIS hash and package ID `ShreyamAdhikari.Markpad` |
| Microsoft Store | [**0.14.2.0 live**](https://apps.microsoft.com/detail/9MZDJLQ6V8L3) for x64 in the public India catalog. The verified 0.15.0.0 MSIX awaits [Partner Center sign-in](https://partner.microsoft.com/en-us/dashboard/products/9MZDJLQ6V8L3/overview) and submission |
| Snap Store | **0.13.4 candidate, revision 1**; stable is empty. The 0.15.0 Snap is downloadable from GitHub. Store upload awaits the owner's `SNAPCRAFT_STORE_CREDENTIALS` setup |
| Flathub | **Unpublished**. Platform acceptance and a human-authored submission remain separate from the 0.15.0 release |
| AlternativeTo | [**Listing live**](https://alternativeto.net/software/quillpane/about/) with the notes and task-board description and links to the canonical site, GitHub, and Microsoft Store |

The published AppImage passed normal FUSE mounting and relative Markdown
opening as a non-root user on Debian 13. The published 0.14.4 image reproduced
the missing-launcher error. The Debian package upgraded from 0.14.4 and removed
cleanly. The published Snap upgraded from 0.14.4 to 0.15.0 in an offline Ubuntu
guest. It preserved a saved note and its unsaved draft, ran under strict
confinement, received a relative file from a second launch, and removed cleanly.
The released Windows executable passed profile restore, rollback,
native menus, file dialog, and mixed-version file handoff in Windows 11.
NSIS and MSIX contain the same executable. The macOS DMG and ZIP contain the
same arm64 bundle. Windows installer upgrades, installed MSIX behavior, and
macOS Finder launch and GUI upgrades remain unverified.

Native Linux testing on the released binary confirmed smart typing, default-off
behavior, verbatim Markdown code and paste, save, and preference persistence.
Both reporters are credited in commit trailers, PR #20, and the release notes.

Release executable sizes: Linux 18,965,544 B, Windows 19,386,880 B, macOS
17,717,074 B. The Windows Setup SHA-256 is
`52683c25b2043f0605caa1fc9eb54945aaf9959b8c4edac2fa75717c06bb01cc`;
the Store MSIX is `e072d7b1c5da1378751fb98e54017750c47d9ff669e184e07b93960aaf6a977c`;
the Snap is `0d8ebc3058a153146e5546f9cfb07d05ed21033e6226e83f804fc27bc4dff78f`.

## GitHub-only patch: 0.14.4

The owner requested the GitHub commit and release first; store and other
distribution submissions are intentionally deferred. `github-only-releases.txt`
records the exception, so the website/APT workflow will not publish this tag.
The release workflow may build matching platform artifacts, but no Store, Snap,
Scoop, WinGet, Flathub, website, or APT submission is claimed here.

Changes: external-file change warnings with draft-preserving reload History,
verified Windows/Linux update handoff after a clean save, and the associated
performance and recovery checks. Release validation is recorded by the GitHub
tag workflow; do not report publication before its publish job completes.

## GitHub-only patch: 0.14.3

The owner explicitly requested this patch on GitHub only. Microsoft Store and all
other distribution updates are held for a larger change. This overrides the normal
all-store follow-through for this version. `github-only-releases.txt` records the
exception; the website/APT workflow checks it before deployment. Building platform
artifacts does not submit them to stores. Do not update Scoop/WinGet manifests,
create another Store submission, or change the existing 0.14.2 submission.

Changes: inline task filtering with highlighted card matches, compact All/Open/Done
pills and no search sidebar. Browser UI checks, 93 frontend tests, both frontend
builds and Go checks passed for the feature. Manual Windows keyboard/native checks
remain unverified as documented in PR #14. Release validation is recorded in the
GitHub tag workflow; do not report publication before its publish job completes.

## Previous full distribution release: 0.14.2

Source `28334ce5a04b5ee86e257e7e7aae1adfc3be094e`, immutable tag `v0.14.2`.
The owner resumed publication on 14 September after the remote Windows drag test
remained inconclusive. Native collapsed headings and keyboard column reordering
passed; manual Windows card/column dragging and save/reopen remain unverified.
See [patch verification](../docs/task-hotfix-0.14.2.md).

| Channel | Verified state on 14 September 2026 |
|---|---|
| GitHub | **0.14.2 published**, all ten assets; [release](https://github.com/shreyam1008/markpad/releases/tag/v0.14.2) |
| Website / signed APT | **0.14.2 published**; public schema and package hash match; anonymous HTTPS APT install/removal passed |
| Microsoft Store | **0.14.2.0 submitted**, Submission 4 `1152921505701883603`, Partner Center shows **In certification**; auto-publish enabled. Public version remains 0.14.1.0 until approval |
| Scoop personal bucket | **0.14.2 published**, verified installer hash; commit `7ee86486a719146a6843c07283d415f82ef2e796` |
| WinGet | Existing [PR #430348](https://github.com/microsoft/winget-pkgs/pull/430348) updated to **0.14.2**, head `1ed743602b003764ce89776fc2221ce45fa73291`; upstream checks/review tracked on that head; not in default source yet |
| Snap Store | **0.13.4 candidate, revision 1**; 0.14.2 artifact built, publishing blocked on owner credentials |
| Flathub | **Not published**; portal file-open acceptance and human audit/submission remain required |
| AlternativeTo | Existing notes-first/task feature/screenshots suggestions and Go + TypeScript correction remain under moderation; no duplicate submission |

[Release workflow 34804710420](https://github.com/shreyam1008/markpad/actions/runs/34804710420)
passed every platform, publication and signed APT/site job after resuming the
cancelled jobs. Windows/MSIX/Debian downloads match GitHub asset digests; the Snap
checksum receipt matches its published asset digest. MSIX identity, architecture,
version and publisher were checked before upload; Partner Center validated it.
Updated release notes were saved, and the existing screenshots and listing retained.

Verified 0.14.2 SHA256 values:
- Windows installer: `9e9a036a83249704edb818b1b20044db519945884363649e0bb2605a0f27f0a9`
- MSIX: `adec603267b8df3f673ac70ce6b2e40ecef676f4f863d85341b09bf6bc21a7e0`
- Debian: `dbce8102bfb252d34badc4324f1d25d1cdec005d4db372eecf40b25a908aa3ac`
- Snap: `f9e119c375b6955b2d4dad3d4517c1fe84230847393757aa09b661e6ce807f40`

Next actions: await Microsoft certification and WinGet moderation; configure
`SNAPCRAFT_STORE_CREDENTIALS` through the owner's separate setup, then dispatch
`Publish verified Snap artifact` for **v0.14.2**, test candidate install/upgrade
before promoting stable. Reconcile the separate Flatpak portal branch and refresh
its source pins only after acceptance passes. Never use the historical versions below
as the next publication target.

## Previous release: 0.14.1

The 0.14.0 tag was not published: Snap could not install the unavailable Go 1.27
Snap channel. 0.14.1 pins the official Go 1.27.1 archive and its published SHA256;
application behavior is unchanged from the 120-check visual candidate.

| Channel | Verified state on 14 September 2026 |
|---|---|
| GitHub | **0.14.1 published**, source `a00635d42d6292829df9d528ffa5221173f56da3`; all ten assets present |
| Website / signed APT | **0.14.1 published**; anonymous website schema and APT version/hash verified; signed HTTPS installation/removal passed |
| Microsoft Store | **0.14.1.0 live**, Submission 3 `1152921505701880695`; Partner Center confirms the latest product is available |
| Scoop personal bucket | **0.14.1 published** with the verified installer URL/hash; commit `34fa290b4b33aafd5fcaf13e615c94b12fddcf75` |
| WinGet | Existing **PR #430348 updated to 0.14.1**, all ten upstream package validations and CLA pass; moderator review/merge pending; not in the default source yet |
| Snap Store | **0.13.4 candidate, revision 1** confirmed through the public Snap API; 0.14.1 update blocked on owner publishing credentials |
| Flathub | **Not published**; separate portal acceptance and human-authored submission gates remain |
| AlternativeTo | Public listing; corrected 0.14.1 copy, Microsoft Store link, task features and four current screenshots submitted for moderation on 14 September |
| Portfolio distribution tracker | Reconciled in the [14 September checkpoint](https://github.com/shreyam1008/buggy/blob/master/docs/projects/quillpane-publication-2026-09-14.md) |

Evidence:
- [GitHub release](https://github.com/shreyam1008/markpad/releases/tag/v0.14.1)
- [Complete release workflow](https://github.com/shreyam1008/markpad/actions/runs/34766846468)
- [Passing CI](https://github.com/shreyam1008/markpad/actions/runs/34766846558)
- [Partner Center](https://partner.microsoft.com/en-us/dashboard/products/9MZDJLQ6V8L3/overview)
- [Scoop manifest](https://github.com/shreyam1008/scoop-bucket/blob/main/bucket/quillpane.json)
- [WinGet PR](https://github.com/microsoft/winget-pkgs/pull/430348), head `56eea7aa358aeddf7fb570f3c57f00f4a5c22b61`
- [Portfolio tracker](https://shreyam1008.com.np/projects/#distribution-markpad)

Verified SHA256 values:
- Windows installer: `5b4dbf396a2af7a7ed1e42b138a685f45a76e2085e31619a399a95e4500108c0`
- MSIX: `13ac7c787e9aef2ef104bf24badc0141a2db212a4749ab4db49374de3fb378c3`
- Debian: `6f694598e00deb2bcb34209db5a6882a278e8bf35298226d5bbe14a9a73bd779`
- Snap: `4615005fa606c98dea278bd5535a69ede0c44a4cf7c7669d8315ff7aa572f96a`

The MSIX embedded version, architecture and publisher were checked before upload;
Partner Center validated the package. Description, features, release notes and
reviewer instructions now cover tasks and individual files. Four fresh Windows
screenshots show notes and Split first, followed by the optional board and calendar.
The logo, pricing, ratings and availability are preserved. Publishing after certification
is enabled. Installed-MSIX functional testing remains separate.

Scoop's first CI run failed because its autoupdate check forced the obsolete 0.13.3
version. Commit `a6e3e6a` reads Quillpane's manifest version for that check; see
[passing verification run](https://github.com/shreyam1008/scoop-bucket/actions/runs/34767431699), including install, update, uninstall and autoupdate checks.
No ProtoPeek application or package manifest was changed.

Snap's `SNAPCRAFT_STORE_CREDENTIALS` remains absent from GitHub secrets. The signed-in
dashboard's upload page only supplies CLI instructions; there is no browser artifact
uploader. Public API still reports only 0.13.4 candidate revision 1 on 14 September. Once the
owner's separate setup is ready, dispatch `Publish verified Snap artifact` with
`v0.14.1`, test candidate install/upgrade on Linux and promote the tested revision.
Do not publish superseded versions from historical instructions below. The separate
`publication/flatpak-portal-20260912` branch must be reconciled and its source pins
refreshed before Flathub submission; it is not a live release channel.

Local checks: 120 native Windows task checks, 93 frontend tests, Go tests/vet and
both frontend builds. Release jobs also passed native Linux smoke and all platform
package checks. See [feature and visual verification](../docs/tasks-release-design-2026-09.md).

The September 13 presentation refresh keeps notes as the main product: new native
screenshots, a keyboard-accessible [screenshot tour](https://quillpane.shreyam1008.com.np/#screenshots),
a [two-minute demo](../docs/demo.md), public sample files, README/release copy and
discovery metadata. Portfolio commit `059834f` carries the same notes-first image
and roadmap. [Infinite canvas board #13](https://github.com/shreyam1008/markpad/issues/13)
is the next planned feature, not part of 0.14.1. This documentation/listing refresh
does not change the release artifacts or require an application version bump.

## Previous release: 0.13.8

The 0.13.7 candidate was not published: native screenshot OCR misread the tour button. Its release run was cancelled. 0.13.8 corrects test targeting without changing tour behavior.

- **GitHub: published.** [v0.13.8](https://github.com/shreyam1008/markpad/releases/tag/v0.13.8), source `1b448bd`, contains matching Linux binary/deb/AppImage, Windows EXE/setup/MSIX, macOS DMG/ZIP, and Snap. All package jobs and publication passed in [release run 34687765480](https://github.com/shreyam1008/markpad/actions/runs/34687765480). [CI 34687765674](https://github.com/shreyam1008/markpad/actions/runs/34687765674) passed, including native Linux Help, tour, and clipboard smoke checks. Help now places version/update information first, followed by tour/shortcuts and local data/project/creator links.
- **Website and signed APT: published 0.13.8.** Anonymous public website schema and APT Packages metadata verified on 12 September. The release workflow passed its anonymous HTTPS signed APT installation check. Debian SHA256 matches the GitHub release: `f4d66716fef2dd881d7519a41b7168dad3ea21a65c70c0ed167ef09d2f2ba7b3`.
- **Microsoft Store: 0.13.8.0 submitted, awaiting certification.** Inspected and replaced the pending 0.13.6 submission, validated the new package, updated release notes, and submitted Submission 2 (`1152921505701875897`). Partner Center shows **In certification**, pre-processing, and automatic publishing after approval. Previously live 0.13.3.0 remains until approval. Uploaded MSIX version and SHA256 match the GitHub release asset: `15c52001aede195f14578530ad9d8f8467ed649828a93f19338619a481d44582`. Installed-MSIX functional testing remains pending. [Dashboard](https://partner.microsoft.com/en-us/dashboard/products/9MZDJLQ6V8L3/overview).
- **Snap Store: blocked on owner credential setup.** GitHub still has only `APT_SIGNING_PRIVATE_KEY`; no Snap publishing credential. Matching 0.13.8 package is published on GitHub, SHA256 `ab8e80cb0782f2d60278657bce9ef563c5e7e0e66ff33eb0556f4f53d9e653ae`. After the owner's separate setup is ready, dispatch `Publish verified Snap artifact` with `v0.13.8`, smoke-test candidate install/upgrade, and promote to stable. Do not publish superseded versions from historical instructions below.
- **Flathub: not published.** Separate preparation and human-authored submission remain pending. No all-stores-live claim.

The original Markpad icon remains unchanged. Existing unsaved notes were not closed to force a local Windows upgrade. Standalone installations can use the 0.13.8 Windows setup; Microsoft Store installations wait for approval and Store delivery.

## Previous release: 0.13.6 (historical status; superseded above)

- **GitHub: published.** [v0.13.6](https://github.com/shreyam1008/markpad/releases/tag/v0.13.6), source `0f7b3df43106ffa53b34d3566af1b2481964e012`, contains matching Linux binary/deb/AppImage, Windows EXE/setup/MSIX, macOS DMG/ZIP, and Snap. [Release run 34686714762](https://github.com/shreyam1008/markpad/actions/runs/34686714762) and [CI 34686714940](https://github.com/shreyam1008/markpad/actions/runs/34686714940) passed. Native Linux clipboard, Help, and Driver.js tour smoke passed; browser QA covered all 16 steps, restart/exit, narrow layout, bidirectional Split sync, and sync-off behavior.
- **Website and signed APT: published 0.13.6.** Anonymous public website schema/download version and Packages metadata verified on 12 September. Public signed APT installation passed in the release workflow. Debian SHA256: `74abbc84f901f029df8f153f34003a21f06ed3b9e920e7f2ae81ac25fe7cec6b`.
- **Microsoft Store: 0.13.6.0 submitted, awaiting certification.** Inspected and cancelled our pending 0.13.5 certification, replaced its package in Submission 2 (`1152921505701875897`), updated the description/features/release notes to remove folder-workspace claims, and submitted again. Partner Center shows **In certification**, pre-processing, with automatic publishing after approval. Previously live 0.13.3.0 remains until approval. Package validation passed. Its embedded version and SHA256 match the published GitHub asset: `30422e550a1bfc50a4d03bca181a4a04ad33c4226ff40e738686d88342417666`. Existing screenshots, original icon, pricing, ratings and availability preserved. Installed-MSIX functional testing remains pending. [Dashboard](https://partner.microsoft.com/en-us/dashboard/products/9MZDJLQ6V8L3/overview).
- **Snap Store: blocked on owner credential setup.** Only `APT_SIGNING_PRIVATE_KEY` is configured in GitHub; no Snap publishing credential as of this release. The owner is configuring Snap on Ubuntu separately. Matching package is available with SHA256 `1ac79fd8d63e6f35fbf539f0342a4462e2d9b9a34e7a1a5c7200fd8f0e79e7df`. Once credentials are ready, dispatch `Publish verified Snap artifact` with `v0.13.6`, smoke-test candidate install/upgrade, then promote to stable. Do not publish the superseded 0.13.5 package.
- **Flathub: not published.** Separate preparation and human-authored submission remain pending. No all-stores-live claim.

The original Markpad icon is preserved. Update the standalone Windows installation with the 0.13.6 setup, then reopen after saving notes. A Linux update does not replace a separate Windows installation.

## Previous release: 0.13.5 (historical status; superseded by the record above)

- **GitHub: published.** [v0.13.5](https://github.com/shreyam1008/markpad/releases/tag/v0.13.5)
  contains matching Linux binary, Debian package, AppImage, Windows EXE/setup,
  MSIX 0.13.5.0, macOS DMG/ZIP, and Snap 0.13.5 plus its checksum.
  [Release run 34684856423](https://github.com/shreyam1008/markpad/actions/runs/34684856423)
  passed all platform checks and signed APT installation verification.
- **Website and signed APT: published 0.13.5.** Anonymous public Packages metadata
  and website download links verified on 12 September. The initial public APT
  check ran before Cloudflare propagation; its rerun passed. Future workflows
  now wait for the requested version before testing installation.
- **Microsoft Store: 0.13.5.0 submitted, awaiting certification.** Used the
  signed-in Partner Center browser because submission API access is not configured.
  Submission `1152921505701875897` (Submission 2) showed **In certification**,
  pre-processing in progress, on 12 September. Automatic publishing after approval
  is enabled. The previously published version remains 0.13.3.0 until approval.
  Release notes were updated; existing screenshots, original package icon, pricing,
  availability, and ratings were preserved. [Dashboard](https://partner.microsoft.com/en-us/dashboard/products/9MZDJLQ6V8L3/overview).
  Verified uploaded MSIX manifest version and GitHub SHA256:
  `7b36cf2a40fd640e430aff01fc9a492db32633022d29d4c43451bd6684e197e3`.
  Installed-MSIX functional testing remains pending.
- **Snap Store: blocked on owner credential setup, not published.** The owner is
  configuring this on Ubuntu separately; do not interfere. Once configured, run
  `Publish verified Snap artifact` with tag `v0.13.5`, test candidate installation
  and upgrade, then promote the tested revision to stable. The manual workflow no
  longer defaults to an obsolete release tag. GitHub Snap SHA256:
  `448aac9c7b02cb4c51c0d877073da97dd357d754bd59049f356871ff3b121a63`.
- **Flathub: not published.** Separate preparation is in progress; retain the
  human-submission requirement below. No claim of a public Flathub release.

The local standalone Windows installation was verified as 0.13.3 during this
release work. A Linux machine reporting 0.13.4 does not update that separate
Windows installation. Install the 0.13.5 Windows setup to receive visible Help,
About/version, and updates. Do not close unsaved user notes to force an upgrade.

## Snap: registered; build and publish workflow prepared

- [x] Register `quillpane` in the owner's global Snap Store account.
- [x] Run the tag workflow for v0.13.4 and verify the snap plus checksum on the
  [GitHub release](https://github.com/shreyam1008/markpad/releases/tag/v0.13.4)
  ([workflow 34676727667](https://github.com/shreyam1008/markpad/actions/runs/34676727667)).
- [x] Prepare `Publish verified Snap artifact` workflow with release checksum verification.
- [ ] Owner authenticates Snapcraft on a trusted Linux machine and configures a
  snap-scoped `SNAPCRAFT_STORE_CREDENTIALS` GitHub Actions secret. Do not paste
  credentials into a chat or commit them.
- [ ] Run the publish workflow; it uploads to **candidate**, never automatically
  stable. Local Linux is unnecessary for the workflow itself.
- [ ] Install candidate on Linux, verify launch, desktop entry, open/save,
  permissions, upgrade, and uninstall. Check the `quillpane` command against the
  legacy `Exec=markpad` desktop integration before promoting.
- [ ] Promote the tested revision to stable and verify anonymous store listing.

The authenticated dashboard showed zero published snaps on 2026-09-06. The
hosted-build landing page did not expose a repository connection for this
registered-but-unpublished name. Registration is not publication.

## APT: signed repository live

The Pages workflow assembles signed APT metadata from the checksum-pinned
stable Debian release on every deployment, so docs updates preserve the lane.
Package name remains `markpad`; only the public brand is Quillpane.

Signing fingerprint: `35B80DDD8D3781FD3781FE188EEFA506FAF81409`.
Key created 2026-09-06, expires in two years. Actions uses the private-key secret
`APT_SIGNING_PRIVATE_KEY` and fingerprint variable `APT_SIGNING_KEY_ID`.
Owner recovery material is outside Git at
`C:\Users\shreyam\.codex\distribution-signing\quillpane` with restricted ACLs.
Back up securely and rotate before expiry; never publish that directory.

- [x] Pages workflow authenticated APT install/removal test passes.
- [x] Public key and signed repository verified through anonymous HTTPS APT.
- [x] Anonymous HTTPS install/removal passed in [run 34028740165](https://github.com/shreyam1008/markpad/actions/runs/34028740165).
- [ ] Complete desktop GUI launch and upgrade smoke tests.
- [x] Signed APT marked live in the portfolio control plane; no GUI smoke-test claim.

## Flathub: not ready for a submission yet

- [x] Resolve the unpublished Flatpak ID: `io.github.markpad` lacked the required
  GitHub owner component. Candidate: `io.github.shreyam1008.markpad`, matching
  the repository. Keep existing non-Flatpak compatibility IDs unchanged.
- [x] Align desktop filename, icon reference, and metainfo with that Flatpak ID.
- [x] Select a supported GNOME runtime and add a WebKitGTK ABI verification step.
- [x] Supply source-pinned offline Bun/npm and Go dependencies; build frontend
  before Go embeds it. Verify with networking disabled during compilation.
- [x] Reduce filesystem permissions to what actual open/save behavior needs.
- [ ] Run flatpak-builder, AppStream validation, lints, and desktop smoke tests.
- [ ] Human reviews included AI-generated material and its approximate extent.
- [ ] **Human authors and opens the Flathub PR, including its commit message,
  description and replies. Do not ask an AI agent to write those interactions.**

Policy: https://docs.flathub.org/docs/for-app-authors/requirements#generative-ai-policy

## Microsoft Store

- [x] Sign in and reach individual developer onboarding.
- [x] Owner completes live government-ID photo/selfie verification.
- [x] Owner supplies accurate profile details and completes enrollment.
- [x] Reserve Quillpane: product `9MZDJLQ6V8L3`, submission `1152921505701821886`.
- [x] Build MSIX `0.13.3.0` for Windows 11 x64; MakeAppx and Microsoft upload validation passed.
- [x] Save free worldwide public availability and Productivity properties.
- [x] Publish and verify HTTPS privacy notice: https://quillpane.shreyam1008.com.np/privacy
- [x] Owner saves IARC declaration; dashboard age ratings Complete (Everyone / 3+).
- [x] Save English description, four features, short description and developer name.
- [x] Enter runFullTrust justification and reviewer functional-test instructions.
- [x] Save runFullTrust justification; Microsoft enabled and accepted certification submission.
- [x] Capture and upload two genuine Windows screenshots with captions, preserving the logo; Store listings Complete.
- [x] Upgrade standalone Windows app to v0.13.3; verify saved demo note, preview and split view. This is not an installed-MSIX test.
- [ ] Test the installed MSIX: launch, open/save, history, recovery, upgrade/removal.
- [x] Submit for certification on 2026-09-06: dashboard shows In certification, pre-processing in progress; automatic publishing after approval.
- [x] Verify anonymous Microsoft Store listing: 9 September 2026, India market, Quillpane by shreyam1008 with Download button, 3+ rating and two screenshots. Public availability verified; installed-MSIX smoke test remains pending.

Dashboard: https://partner.microsoft.com/en-us/dashboard/products/9MZDJLQ6V8L3/overview
Verified public URL (9 September 2026): https://apps.microsoft.com/detail/9MZDJLQ6V8L3
Uploaded screenshots: `dist/store-screenshots/quillpane-preview-store.png` and
`dist/store-screenshots/quillpane-split-store.png` (verified PNG encoding).
Optional trailer, promotional artwork and logo overrides are not uploaded;
the Store uses the existing package logo. Xbox assets are not applicable.

Package source and reproducible build script: `windows/store/`. SHA256 of the uploaded MSIX:
`7f40e2f7097e4b344efee16d05f5df748e67c989657fc27ba1a54e8f5e23f17d`.
Store package validation is not functional testing or certification approval.

Account login is not completed Store enrollment or app publication.
