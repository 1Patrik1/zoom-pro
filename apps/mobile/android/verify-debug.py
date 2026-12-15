#!/usr/bin/env python3
"""Check the debug APK against the current Capacitor config and fresh Vite output."""

import json
import os
import re
import subprocess
import xml.etree.ElementTree as ET
from hashlib import sha256
from pathlib import Path
from zipfile import ZipFile


def check(condition, message):
    if not condition:
        raise SystemExit(message)


android = Path(__file__).resolve().parent
mobile = android.parent
sdk = Path(os.environ.get('ANDROID_HOME') or os.environ.get('ANDROID_SDK_ROOT')
           or mobile.parents[2] / 'android-sdk')
tools = sdk / 'build-tools/35.0.0'
apk = android / 'app/build/outputs/apk/debug/app-debug.apk'
config = json.loads((mobile / 'capacitor.config.json').read_text())
version = json.loads((mobile / 'package.json').read_text())['version']
package = config['appId']


def run(tool, *args):
    return subprocess.check_output([str(tools / tool), *args], text=True)


signature = run('apksigner', 'verify', '--verbose', '--print-certs', str(apk))
check('Verifies' in signature and 'APK Signature Scheme v2): true' in signature,
      'APK Signature Scheme v2 was not verified')
check('CN=Zoom Pro Sandbox Debug' in signature, 'Unexpected signing certificate')
run('zipalign', '-c', '4', str(apk))
badging = run('aapt', 'dump', 'badging', str(apk))
manifest = run('aapt', 'dump', 'xmltree', str(apk), 'AndroidManifest.xml')
check(f"name='{package}' versionCode='1' versionName='{version}'" in badging, 'Unexpected package/version')
check('application-debuggable' in badging, 'Expected a debug APK')
check(f"launchable-activity: name='{package}.MainActivity'" in badging, 'Launcher activity missing')
original = ET.parse(android / 'AndroidManifest.xml').getroot()
android_name = '{http://schemas.android.com/apk/res/android}name'
for entry in original.findall('uses-permission'):
    permission = entry.attrib[android_name]
    check(f"uses-permission: name='{permission}'" in badging, f'Missing permission: {permission}')
for value in (f'{package}.MainApplication', f'{package}.fileprovider',
              'android:networkSecurityConfig', 'android:allowBackup',
              'android.permission.FOREGROUND_SERVICE_LOCATION'):
    check(value in manifest, f'Missing manifest entry: {value}')
check(re.search(r'android:allowBackup[^\n]*\)0x0\b', manifest), 'Backup must be disabled')

dist = android / '.gradle/zoom-pro-web'
files = sorted(path for path in dist.rglob('*') if path.is_file())
check(bool(files) and (dist / 'index.html').is_file(), 'Vite output missing')
with ZipFile(apk) as archive:
    check(archive.testzip() is None, 'APK archive integrity check failed')
    for path in files:
        entry = 'assets/public/' + path.relative_to(dist).as_posix()
        check(entry in archive.namelist() and archive.read(entry) == path.read_bytes(),
              f'Bundled file differs from Vite output: {entry}')
    plugins = json.loads(archive.read('assets/capacitor.plugins.json'))
    check(any(plugin.get('pkg') == '@transistorsoft/capacitor-background-geolocation'
              for plugin in plugins), 'Background GPS plugin missing from Capacitor registry')
    bundled_config = json.loads(archive.read('assets/capacitor.config.json'))
    check(bundled_config.get('appId') == package and not bundled_config.get('server', {}).get('url'),
          'Unexpected Capacitor app ID or remote WebView URL')

print(f'{package} {version} (versionCode 1); signature v2 and ZIP alignment verified')
print(f'{len(files)} Vite files compared byte-for-byte; {len(plugins)} Capacitor plugins in APK')
print(f'APK SHA-256: {sha256(apk.read_bytes()).hexdigest()}')
