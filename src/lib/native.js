import { Capacitor, registerPlugin } from '@capacitor/core'

export const isNative = Capacitor.isNativePlatform()
// Plugin native buatan sendiri (lihat android-overlay/KedipUpdaterPlugin.java)
export const KedipUpdater = registerPlugin('KedipUpdater')

export async function getInstalledInfo() {
  if (isNative) {
    try {
      const i = await KedipUpdater.getInfo()
      return { native: true, versionName: i.versionName, versionCode: Number(i.versionCode), packageName: i.packageName, canInstall: !!i.canInstall }
    } catch { /* jatuh ke info web */ }
  }
  return { native: false, versionName: __APP_VERSION__, versionCode: __APP_VERSION_CODE__, packageName: 'web', canInstall: false }
}
