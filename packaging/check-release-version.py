"""Reject release metadata drift before any platform package is published."""
import json
import os
from pathlib import Path
import plistlib
import re
import struct
import xml.etree.ElementTree as ET

root = Path(__file__).resolve().parents[1]
version = re.search(r'^const Version = "([0-9.]+)"', (root / 'main.go').read_text(encoding="utf-8"), re.M)[1]
tag = os.environ.get('RELEASE_TAG', 'v' + version)
assert tag == 'v' + version, f'Tag {tag} differs from application {version}'
guide = (root / 'packaging/PACKAGING.md').read_text(encoding="utf-8")
for entry in (f'Release target: {tag}', f'markpad_{version}_amd64.deb', f'quillpane_{version}_amd64.snap'):
    assert entry in guide, f'Update packaging/PACKAGING.md: {entry}'
assert json.loads((root / 'frontend/package.json').read_text(encoding="utf-8"))['version'] == version
assert f'VERSION = "{version}"' in (root / 'frontend/src/brand.ts').read_text(encoding="utf-8")
with (root / 'packaging/macos/Info.plist').open('rb') as file:
    plist = plistlib.load(file)
assert plist['CFBundleShortVersionString'] == version
assert plist['CFBundleVersion'] == version
manifest = ET.parse(root / 'packaging/windows/store/AppxManifest.xml')
identity = manifest.getroot().find('{http://schemas.microsoft.com/appx/manifest/foundation/windows10}Identity')
assert identity.attrib['Version'] == version + '.0'
# The checked-in COFF objects also supply the version for plain `go build`.
# VS_FIXEDFILEINFO stores each version as two DWORDs (major.minor, patch.0).
major, minor, patch = map(int, version.split('.'))
version_words = (major << 16 | minor, patch << 16)
fixed_info = struct.pack('<6I', 0xFEEF04BD, 0x10000, *version_words, *version_words)
for arch in ('amd64', 'arm64'):
    resource = root / f'rsrc_windows_{arch}.syso'
    assert fixed_info in resource.read_bytes(), f'Regenerate {resource.name} using docs/releasing.md'
website = (root / 'docs/index.html').read_text(encoding="utf-8")
windows_guide = (root / 'docs/markdown-editor-windows/index.html').read_text(encoding="utf-8")
assert f'"softwareVersion": "{version}"' in website
asset_path = '/releases/download/'
for asset in (
    'markpad-setup.exe', 'markpad.exe', 'Markpad.dmg', 'Markpad-macOS.zip',
    'Markpad.AppImage', f'markpad_{version}_amd64.deb', f'quillpane_{version}_amd64.snap', 'markpad',
):
    assert f'{asset_path}{tag}/{asset}"' in website, f'Missing website download: {asset}'
assert f'{asset_path}{tag}/markpad-setup.exe"' in windows_guide, 'Missing installer in the Windows guide'
download_tags = set(re.findall(r'/releases/download/([^/"]+)/', website + windows_guide))
assert download_tags == {tag}, f'Stale website download tags: {download_tags - {tag}}'
assert f'Website downloads: {tag}' in (root / 'docs/llms.txt').read_text(encoding="utf-8")
assert json.loads((root / 'docs/openapi.json').read_text(encoding="utf-8"))['info']['version'] == version, 'Public documentation catalog version differs from application'
discovery = root / 'docs/.well-known'
assert json.loads((discovery / 'status.json').read_text(encoding="utf-8"))['version'] == version, 'Public status version differs from application'
assert json.loads((discovery / 'mcp/server-card.json').read_text(encoding="utf-8"))['serverInfo']['version'] == version, 'Public MCP card version differs from application'
linux_metainfo = root / 'packaging/linux/io.github.markpad.metainfo.xml'
assert ET.parse(linux_metainfo).find('releases/release').attrib['version'] == version, linux_metainfo
flatpak = root / 'packaging/flatpak'
flatpak_manifest = (flatpak / 'io.github.shreyam1008.markpad.yml').read_text(encoding="utf-8")
flatpak_version = re.search(r'^\s+tag: v([0-9.]+)$', flatpak_manifest, re.M)[1]
flatpak_metainfo = flatpak / 'io.github.shreyam1008.markpad.metainfo.xml'
assert ET.parse(flatpak_metainfo).find('releases/release').attrib['version'] == flatpak_version, flatpak_metainfo
assert 'craftctl set version="$version"' in (root / 'snap/snapcraft.yaml').read_text(encoding="utf-8")
print(f'Release metadata agrees on {version}; Snap adopts it and Flatpak matches its {flatpak_version} source pin.')
