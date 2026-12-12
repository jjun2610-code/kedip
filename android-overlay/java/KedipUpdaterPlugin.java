package id.sch.sdntanjungbaru.kedip;

import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;

/**
 * Plugin pembaruan APK KEDIP: unduh (HTTPS) -> verifikasi SHA-256 -> verifikasi paket -> buka penginstal Android.
 * Pemasangan tetap melalui persetujuan pengguna dan pemeriksaan tanda tangan oleh Android.
 */
@CapacitorPlugin(name = "KedipUpdater")
public class KedipUpdaterPlugin extends Plugin {
    private volatile boolean busy = false;

    private boolean canInstall(Context c) {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.O || c.getPackageManager().canRequestPackageInstalls();
    }

    @SuppressWarnings("deprecation")
    private long codeOf(PackageInfo pi) {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.P ? pi.getLongVersionCode() : pi.versionCode;
    }

    @PluginMethod
    public void getInfo(PluginCall call) {
        try {
            Context c = getContext();
            PackageInfo pi = c.getPackageManager().getPackageInfo(c.getPackageName(), 0);
            JSObject o = new JSObject();
            o.put("versionName", pi.versionName);
            o.put("versionCode", codeOf(pi));
            o.put("packageName", c.getPackageName());
            o.put("canInstall", canInstall(c));
            call.resolve(o);
        } catch (Exception e) {
            call.reject("Gagal membaca info aplikasi: " + e.getMessage());
        }
    }

    @PluginMethod
    public void openInstallSettings(PluginCall call) {
        try {
            Intent i = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getContext().getPackageName()));
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
            call.resolve();
        } catch (Exception e) {
            call.reject("Tidak dapat membuka pengaturan: " + e.getMessage());
        }
    }

    @PluginMethod
    public void downloadAndInstall(final PluginCall call) {
        final String url = call.getString("url");
        final String sha = call.getString("sha256");
        if (url == null || !url.startsWith("https://")) {
            call.reject("Alamat unduhan harus HTTPS", "BAD_URL");
            return;
        }
        if (sha == null || !sha.matches("(?i)[0-9a-f]{64}")) {
            call.reject("Manifest tidak memuat SHA-256 yang valid; pembaruan dibatalkan", "NO_HASH");
            return;
        }
        if (!canInstall(getContext())) {
            call.reject("Izinkan KEDIP memasang aplikasi pada pengaturan Android, lalu coba lagi", "NEED_PERMISSION");
            return;
        }
        if (busy) {
            call.reject("Pengunduhan sedang berjalan", "BUSY");
            return;
        }
        busy = true;
        new Thread(() -> {
            File out = null;
            try {
                Context c = getContext();
                File dir = new File(c.getCacheDir(), "updates");
                if (!dir.exists() && !dir.mkdirs()) throw new Exception("Tidak dapat membuat folder unduhan");
                out = new File(dir, "kedip-update.apk");
                if (out.exists()) out.delete();

                String current = url;
                HttpURLConnection conn = null;
                for (int hop = 0; hop < 6; hop++) {
                    conn = (HttpURLConnection) new URL(current).openConnection();
                    conn.setInstanceFollowRedirects(false);
                    conn.setConnectTimeout(20000);
                    conn.setReadTimeout(30000);
                    conn.setRequestProperty("User-Agent", "KEDIP-Updater");
                    int code = conn.getResponseCode();
                    if (code >= 300 && code < 400) {
                        String loc = conn.getHeaderField("Location");
                        conn.disconnect();
                        if (loc == null || !loc.startsWith("https://")) throw new Exception("Pengalihan tidak aman ditolak");
                        current = loc;
                        conn = null;
                        continue;
                    }
                    if (code != 200) throw new Exception("Server mengembalikan HTTP " + code);
                    break;
                }
                if (conn == null) throw new Exception("Terlalu banyak pengalihan");

                long total = conn.getContentLengthLong();
                MessageDigest md = MessageDigest.getInstance("SHA-256");
                try (InputStream in = conn.getInputStream(); FileOutputStream fos = new FileOutputStream(out)) {
                    byte[] buf = new byte[32768];
                    long read = 0;
                    int lastPct = -1;
                    int n;
                    while ((n = in.read(buf)) > 0) {
                        fos.write(buf, 0, n);
                        md.update(buf, 0, n);
                        read += n;
                        if (total > 0) {
                            int pct = (int) (read * 100 / total);
                            if (pct != lastPct) {
                                lastPct = pct;
                                JSObject p = new JSObject();
                                p.put("percent", pct);
                                notifyListeners("progress", p);
                            }
                        }
                    }
                }
                conn.disconnect();

                StringBuilder hex = new StringBuilder();
                for (byte b : md.digest()) hex.append(String.format("%02x", b));
                if (!hex.toString().equalsIgnoreCase(sha)) {
                    out.delete();
                    throw new Exception("Verifikasi integritas gagal (SHA-256 tidak cocok). Berkas dihapus.");
                }

                PackageManager pm = c.getPackageManager();
                PackageInfo apk = pm.getPackageArchiveInfo(out.getAbsolutePath(), 0);
                if (apk == null || !c.getPackageName().equals(apk.packageName)) {
                    out.delete();
                    throw new Exception("Berkas bukan APK KEDIP yang sah");
                }
                PackageInfo cur = pm.getPackageInfo(c.getPackageName(), 0);
                if (codeOf(apk) <= codeOf(cur)) {
                    out.delete();
                    throw new Exception("Versi APK tidak lebih baru dari yang terpasang");
                }

                Uri uri = FileProvider.getUriForFile(c, c.getPackageName() + ".fileprovider", out);
                Intent i = new Intent(Intent.ACTION_VIEW);
                i.setDataAndType(uri, "application/vnd.android.package-archive");
                i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                c.startActivity(i);

                JSObject r = new JSObject();
                r.put("status", "installer_opened");
                call.resolve(r);
            } catch (Exception e) {
                if (out != null && out.exists()) out.delete();
                call.reject(e.getMessage() == null ? "Gagal memperbarui aplikasi" : e.getMessage(), "UPDATE_FAILED");
            } finally {
                busy = false;
            }
        }).start();
    }
}
