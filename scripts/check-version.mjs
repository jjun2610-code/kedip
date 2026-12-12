// Memastikan sumber versi konsisten: package.json, public/version.json, dan (jika ada) android/app/build.gradle.
import { readFileSync, existsSync } from 'node:fs'
const pkg = JSON.parse(readFileSync('package.json', 'utf8'))
const m = JSON.parse(readFileSync('public/version.json', 'utf8'))
const errs = []
const semver = /^\d+\.\d+\.\d+$/
for (const k of ['latestVersion', 'apkVersion', 'minimumSupportedVersion']) if (!semver.test(m[k])) errs.push(`${k} bukan format x.y.z: ${m[k]}`)
if (pkg.version !== m.latestVersion) errs.push(`package.json (${pkg.version}) != version.json latestVersion (${m.latestVersion})`)
if (!Number.isInteger(m.apkVersionCode) || m.apkVersionCode < 1) errs.push('apkVersionCode harus bilangan bulat >= 1')
if (m.apkUrl && !m.apkUrl.startsWith('https://')) errs.push('apkUrl harus HTTPS')
if (m.apkUrl && !/^[0-9a-f]{64}$/.test(m.apkSha256)) errs.push('apkSha256 wajib ada jika apkUrl terisi')
if (m.apkUrl && m.apkUrl.includes('URL_APK')) errs.push('apkUrl masih contoh')
if (existsSync('android/app/build.gradle')) {
  const g = readFileSync('android/app/build.gradle', 'utf8')
  if (!g.includes(`versionCode ${m.apkVersionCode}`) || !g.includes(`versionName "${m.apkVersion}"`)) errs.push('build.gradle tidak sesuai version.json (jalankan android-overlay)')
}
if (errs.length) { console.error('Pemeriksaan versi GAGAL:\n- ' + errs.join('\n- ')); process.exit(1) }
console.log(`Versi OK: web ${m.latestVersion}, APK ${m.apkVersion} (kode ${m.apkVersionCode})`)
