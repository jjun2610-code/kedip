// Menerapkan kustomisasi KEDIP ke proyek Android hasil `npx cap add android`.
// Idempoten dan gagal keras jika pola yang diharapkan tidak ditemukan.
import { readFileSync, writeFileSync, copyFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import sharp from 'sharp'

const root = process.cwd()
const manifest = JSON.parse(readFileSync(join(root, 'public/version.json'), 'utf8'))
const cfgPath = join(root, 'capacitor.config.json')
const cfg = JSON.parse(readFileSync(cfgPath, 'utf8'))
const webUrl = process.env.KEDIP_WEB_URL || cfg.server.url
if (!/^https:\/\/[^/]+/.test(webUrl) || webUrl.includes('REPLACE_')) throw new Error(`KEDIP_WEB_URL tidak valid: ${webUrl}`)
cfg.server.url = webUrl
cfg.server.errorPath = 'offline.html'
writeFileSync(cfgPath, JSON.stringify(cfg, null, 2))

const app = join(root, 'android/app')
const main = join(app, 'src/main')
const pkgDir = join(main, 'java', ...cfg.appId.split('.'))
const must = (cond, msg) => { if (!cond) throw new Error('Overlay gagal: ' + msg) }

// 1. Java
mkdirSync(pkgDir, { recursive: true })
// nama paket pada file Java selalu mengikuti appId di capacitor.config.json
for (const f of readdirSync(join(root, 'android-overlay/java'))) {
  const src = readFileSync(join(root, 'android-overlay/java', f), 'utf8').replace(/^package\s+[\w.]+;/m, `package ${cfg.appId};`)
  writeFileSync(join(pkgDir, f), src)
}

// 2. build.gradle: versi + penandatanganan
const gradlePath = join(app, 'build.gradle')
let g = readFileSync(gradlePath, 'utf8')
must(/versionCode \d+/.test(g) && /versionName "[^"]*"/.test(g), 'versionCode/versionName tidak ditemukan')
g = g.replace(/versionCode \d+/, `versionCode ${manifest.apkVersionCode}`).replace(/versionName "[^"]*"/, `versionName "${manifest.apkVersion}"`)
if (!g.includes('signingConfigs')) {
  must(g.includes('    buildTypes {'), 'blok buildTypes tidak ditemukan')
  g = g.replace('    buildTypes {', `    signingConfigs {
        release {
            def ksFile = System.getenv("KEDIP_KEYSTORE_FILE")
            if (ksFile) {
                storeFile file(ksFile)
                storePassword System.getenv("KEDIP_KEYSTORE_PASSWORD")
                keyAlias System.getenv("KEDIP_KEY_ALIAS")
                keyPassword System.getenv("KEDIP_KEY_PASSWORD")
            }
        }
    }
    buildTypes {`)
  must(g.includes('        release {\n            minifyEnabled false'), 'blok release tidak ditemukan')
  g = g.replace('        release {\n            minifyEnabled false', '        release {\n            if (System.getenv("KEDIP_KEYSTORE_FILE")) { signingConfig signingConfigs.release }\n            minifyEnabled false')
}
writeFileSync(gradlePath, g)

// 3. Manifest
const mfPath = join(main, 'AndroidManifest.xml')
let mf = readFileSync(mfPath, 'utf8')
if (!mf.includes('android.permission.CAMERA')) {
  must(mf.includes('<uses-permission android:name="android.permission.INTERNET" />'), 'izin INTERNET tidak ditemukan')
  mf = mf.replace('<uses-permission android:name="android.permission.INTERNET" />', `<uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />
    <uses-permission android:name="android.permission.CAMERA" />
    <uses-permission android:name="android.permission.REQUEST_INSTALL_PACKAGES" />
    <uses-feature android:name="android.hardware.camera" android:required="false" />
    <uses-feature android:name="android.hardware.camera.autofocus" android:required="false" />`)
  mf = mf.replace('android:supportsRtl="true"', 'android:supportsRtl="true"\n        android:usesCleartextTraffic="false"')
}
writeFileSync(mfPath, mf)

// 4. Warna latar ikon adaptif
writeFileSync(join(main, 'res/values/ic_launcher_background.xml'), '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#FFFFFF</color>\n</resources>\n')

// 5. Ikon & splash dari logo K (public/icon-512.png, icon-maskable-512.png, logo-k.png)
const iconPng = readFileSync(join(root, 'public/icon-512.png'))
const fgPng = readFileSync(join(root, 'public/icon-maskable-512.png'))
const kPng = readFileSync(join(root, 'public/logo-k.png'))
const sizes = { mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 }
for (const [d, s] of Object.entries(sizes)) {
  const dir = join(main, `res/mipmap-${d}`)
  const icon = await sharp(iconPng).resize(s, s).png().toBuffer()
  writeFileSync(join(dir, 'ic_launcher.png'), icon)
  const mask = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${s}" height="${s}"><circle cx="${s / 2}" cy="${s / 2}" r="${s / 2}"/></svg>`)
  writeFileSync(join(dir, 'ic_launcher_round.png'), await sharp(icon).composite([{ input: mask, blend: 'dest-in' }]).png().toBuffer())
  const fs = Math.round(s * 2.25) // lapisan depan 108dp
  // lapisan depan: K pada kanvas putih dengan zona aman (maskable), selaras dengan latar adaptif putih
  writeFileSync(join(dir, 'ic_launcher_foreground.png'), await sharp(fgPng).resize(fs, fs).png().toBuffer())
}
const splashDirs = readdirSync(join(main, 'res')).filter((d) => d.startsWith('drawable') && existsSync(join(main, 'res', d, 'splash.png')))
for (const d of splashDirs) {
  const p = join(main, 'res', d, 'splash.png')
  const { width, height } = await sharp(p).metadata()
  const logo = Math.round(Math.min(width, height) * 0.28)
  const glyph = await sharp(kPng).resize(logo, logo).png().toBuffer()
  const buf = await sharp({ create: { width, height, channels: 4, background: '#ffffff' } }).composite([{ input: glyph, gravity: 'center' }]).png().toBuffer()
  writeFileSync(p, buf)
}

// 6. Halaman offline
const off = join(root, 'dist/offline.html')
must(existsSync(off), 'dist/offline.html tidak ada (jalankan npm run build dulu)')
writeFileSync(off, readFileSync(off, 'utf8').replaceAll('__KEDIP_URL__', webUrl))
console.log(`Overlay Android OK: versi ${manifest.apkVersion} (kode ${manifest.apkVersionCode}), web ${webUrl}`)
