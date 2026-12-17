const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn, execFileSync } = require('child_process');

const ANDROID_HOME = process.env.ANDROID_HOME || '/opt/android-sdk';
const BUILD_TOOLS_DIR = findLatestBuildTools(ANDROID_HOME);
const ANDROID_JAR = findLatestAndroidJar(ANDROID_HOME);

const AAPT2 = path.join(BUILD_TOOLS_DIR, 'aapt2');
const D8 = path.join(BUILD_TOOLS_DIR, 'd8');
const ZIPALIGN = path.join(BUILD_TOOLS_DIR, 'zipalign');
const APKSIGNER = path.join(BUILD_TOOLS_DIR, 'apksigner');
const ICON_SCRIPT = path.resolve(__dirname, '..', 'scripts', 'generate_icons.py');
const KEYSTORE_DIR = path.resolve(__dirname, '..', 'keystore');
const KEYSTORE_PATH = path.join(KEYSTORE_DIR, 'aistudio-release.jks');
const KEYSTORE_PASS = 'aistudio2026apk';
const KEY_ALIAS = 'aistudio';

function findLatestBuildTools(sdkRoot) {
  const dir = path.join(sdkRoot, 'build-tools');
  const versions = fs.readdirSync(dir).filter((v) => !v.startsWith('.')).sort();
  if (!versions.length) throw new Error('Android SDK build-tools tidak ditemukan.');
  return path.join(dir, versions[versions.length - 1]);
}

function findLatestAndroidJar(sdkRoot) {
  const dir = path.join(sdkRoot, 'platforms');
  const versions = fs.readdirSync(dir).filter((v) => v.startsWith('android-')).sort((a, b) => {
    const na = parseInt(a.replace('android-', ''), 10) || 0;
    const nb = parseInt(b.replace('android-', ''), 10) || 0;
    return na - nb;
  });
  for (let i = versions.length - 1; i >= 0; i--) {
    const jar = path.join(dir, versions[i], 'android.jar');
    if (fs.existsSync(jar)) return jar;
  }
  throw new Error('android.jar tidak ditemukan di Android SDK.');
}

function ensureKeystore() {
  fs.mkdirSync(KEYSTORE_DIR, { recursive: true });
  if (!fs.existsSync(KEYSTORE_PATH)) {
    execFileSync('keytool', [
      '-genkeypair',
      '-v',
      '-keystore', KEYSTORE_PATH,
      '-alias', KEY_ALIAS,
      '-keyalg', 'RSA',
      '-keysize', '2048',
      '-validity', '10000',
      '-storepass', KEYSTORE_PASS,
      '-keypass', KEYSTORE_PASS,
      '-dname', 'CN=AI Studio APK Builder, OU=Mobile, O=AI Studio Builder, L=Jakarta, S=DKI, C=ID',
    ], { stdio: 'pipe' });
  }
}

function runProcess(cmd, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      cwd: options.cwd,
      env: { ...process.env, ...(options.env || {}) },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk.toString(); });
    child.stderr.on('data', (chunk) => { stderr += chunk.toString(); });
    child.on('error', (err) => reject(err));
    child.on('close', (code) => {
      if (code === 0) {
        resolve({ stdout, stderr });
      } else {
        const msg = (stderr || stdout || `Exit code ${code}`).trim();
        reject(new Error(`${path.basename(cmd)} gagal (kode ${code}): ${msg.slice(0, 1200)}`));
      }
    });
  });
}

function xmlEscape(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, "\\'");
}

function javaStringEscape(str) {
  return String(str)
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n');
}

function sanitizePackageName(raw, fallbackAppName) {
  let pkg = (raw || '').trim().toLowerCase();
  if (!pkg) {
    const slug = (fallbackAppName || 'aistudioapp')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '')
      .replace(/^[0-9]+/, '') || 'myapp';
    pkg = `com.aistudio.${slug.slice(0, 28)}`;
  }
  const parts = pkg
    .split('.')
    .map((p) => p.replace(/[^a-z0-9_]/g, '').replace(/^[0-9]+/, ''))
    .filter(Boolean);
  while (parts.length < 2) {
    parts.unshift('com');
    if (parts.length < 2) parts.push('aistudioapp');
  }
  // Avoid Java reserved keywords as package segments
  const reserved = new Set([
    'abstract', 'assert', 'boolean', 'break', 'byte', 'case', 'catch', 'char', 'class',
    'const', 'continue', 'default', 'do', 'double', 'else', 'enum', 'extends', 'final',
    'finally', 'float', 'for', 'goto', 'if', 'implements', 'import', 'instanceof', 'int',
    'interface', 'long', 'native', 'new', 'package', 'private', 'protected', 'public',
    'return', 'short', 'static', 'strictfp', 'super', 'switch', 'synchronized', 'this',
    'throw', 'throws', 'transient', 'try', 'void', 'volatile', 'while',
  ]);
  const safeParts = parts.map((p) => (reserved.has(p) ? `${p}_app` : p));
  return safeParts.join('.');
}

function sanitizeColor(color) {
  const c = String(color || '#0F766E').trim();
  if (/^#[0-9a-fA-F]{6}$/.test(c)) return c.toUpperCase();
  if (/^#[0-9a-fA-F]{3}$/.test(c)) {
    return ('#' + c[1] + c[1] + c[2] + c[2] + c[3] + c[3]).toUpperCase();
  }
  return '#0F766E';
}

function copyWebAssetsFiltered(srcDir, destDir) {
  const skip = new Set(['node_modules', '.git', '__MACOSX', '.DS_Store', '.vscode', '.idea', '.env.local']);
  fs.mkdirSync(destDir, { recursive: true });
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    if (skip.has(entry.name)) continue;
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      copyWebAssetsFiltered(srcPath, destPath);
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

function findEffectiveRoot(dir) {
  const entries = fs.readdirSync(dir).filter((name) => name !== '__MACOSX' && name !== '.DS_Store');
  if (entries.length === 1) {
    const single = path.join(dir, entries[0]);
    if (fs.statSync(single).isDirectory()) {
      return findEffectiveRoot(single);
    }
  }
  return dir;
}

function listAllFiles(dir, result = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) listAllFiles(full, result);
    else result.push(full);
  }
  return result;
}

function generateAndroidManifest({
  packageName,
  versionCode,
  versionName,
  orientation,
  enableCamera,
  enableMic,
  enableLocation,
}) {
  const orientAttr =
    orientation === 'portrait'
      ? 'android:screenOrientation="portrait"'
      : orientation === 'landscape'
      ? 'android:screenOrientation="landscape"'
      : 'android:screenOrientation="unspecified"';

  const extraPerms = [];
  if (enableCamera) {
    extraPerms.push('    <uses-permission android:name="android.permission.CAMERA" />');
    extraPerms.push('    <uses-feature android:name="android.hardware.camera" android:required="false" />');
  }
  if (enableMic) {
    extraPerms.push('    <uses-permission android:name="android.permission.RECORD_AUDIO" />');
    extraPerms.push('    <uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />');
  }
  if (enableLocation) {
    extraPerms.push('    <uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />');
    extraPerms.push('    <uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />');
  }

  return `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android"
    package="${packageName}"
    android:versionCode="${versionCode}"
    android:versionName="${xmlEscape(versionName)}">

    <uses-sdk android:minSdkVersion="24" android:targetSdkVersion="35" />

    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />
${extraPerms.join('\n')}

    <application
        android:allowBackup="true"
        android:icon="@mipmap/ic_launcher"
        android:roundIcon="@mipmap/ic_launcher_round"
        android:label="@string/app_name"
        android:usesCleartextTraffic="true"
        android:hardwareAccelerated="true"
        android:theme="@style/AppTheme">

        <activity
            android:name=".MainActivity"
            android:exported="true"
            ${orientAttr}
            android:configChanges="orientation|screenSize|screenLayout|keyboardHidden|smallestScreenSize|uiMode"
            android:windowSoftInputMode="adjustResize">
            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>
        </activity>
    </application>
</manifest>
`;
}

function generateStylesXml(themeColor, fullscreen) {
  const fullscreenItem = fullscreen
    ? '        <item name="android:windowFullscreen">true</item>\n'
    : '';
  return `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <style name="AppTheme" parent="@android:style/Theme.DeviceDefault.Light.NoActionBar">
        <item name="android:statusBarColor">${themeColor}</item>
        <item name="android:navigationBarColor">#111827</item>
        <item name="android:windowBackground">${themeColor}</item>
${fullscreenItem}    </style>
</resources>
`;
}

function generateStringsXml(appName) {
  return `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="app_name">${xmlEscape(appName)}</string>
</resources>
`;
}

function generateMainActivityJava({
  packageName,
  mode,
  targetUrl,
  themeColor,
  fullscreen,
  enableZoom,
  appName,
  geminiApiKey,
}) {
  const isOffline = mode !== 'url';
  const entryUrl = isOffline ? 'https://app.aistudio.local/index.html' : targetUrl;
  const injectedApiKey = javaStringEscape(geminiApiKey || '');

  return `package ${packageName};

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.DownloadManager;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.AssetManager;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.DownloadListener;
import android.webkit.GeolocationPermissions;
import android.webkit.PermissionRequest;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.ProgressBar;
import android.widget.Toast;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

public class MainActivity extends Activity {

    private static final String ENTRY_URL = "${javaStringEscape(entryUrl)}";
    private static final String LOCAL_HOST = "app.aistudio.local";
    private static final boolean IS_LOCAL_BUNDLE = ${isOffline ? 'true' : 'false'};
    private static final boolean FULLSCREEN = ${fullscreen ? 'true' : 'false'};
    private static final boolean ENABLE_ZOOM = ${enableZoom ? 'true' : 'false'};
    private static final String THEME_COLOR = "${javaStringEscape(themeColor)}";
    private static final String APP_NAME = "${javaStringEscape(appName)}";
    private static final String INJECTED_API_KEY = "${injectedApiKey}";
    private static final int FILE_CHOOSER_REQ = 1001;
    private static final int RUNTIME_PERM_REQ = 1002;

    private WebView webView;
    private ProgressBar progressBar;
    private ValueCallback<Uri[]> filePathCallback;
    private PermissionRequest pendingWebPermission;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        Window window = getWindow();
        if (FULLSCREEN) {
            window.setFlags(
                WindowManager.LayoutParams.FLAG_FULLSCREEN,
                WindowManager.LayoutParams.FLAG_FULLSCREEN
            );
        } else {
            window.addFlags(WindowManager.LayoutParams.FLAG_DRAWS_SYSTEM_BAR_BACKGROUNDS);
            try {
                window.setStatusBarColor(Color.parseColor(THEME_COLOR));
            } catch (Exception ignored) {}
        }

        FrameLayout root = new FrameLayout(this);
        root.setLayoutParams(new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT
        ));
        root.setBackgroundColor(Color.WHITE);

        webView = new WebView(this);
        webView.setLayoutParams(new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT
        ));

        progressBar = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        FrameLayout.LayoutParams pbParams = new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            10,
            Gravity.TOP
        );
        progressBar.setLayoutParams(pbParams);
        progressBar.setMax(100);
        progressBar.setVisibility(View.VISIBLE);

        root.addView(webView);
        root.addView(progressBar);
        setContentView(root);

        configureWebView();

        if (savedInstanceState != null) {
            webView.restoreState(savedInstanceState);
        } else {
            webView.loadUrl(ENTRY_URL);
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void configureWebView() {
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setAllowFileAccess(true);
        settings.setAllowContentAccess(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        settings.setSupportZoom(ENABLE_ZOOM);
        settings.setBuiltInZoomControls(ENABLE_ZOOM);
        settings.setDisplayZoomControls(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);

        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.setAcceptCookie(true);
        cookieManager.setAcceptThirdPartyCookies(webView, true);

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                if (IS_LOCAL_BUNDLE && request != null && request.getUrl() != null) {
                    Uri uri = request.getUrl();
                    if (LOCAL_HOST.equalsIgnoreCase(uri.getHost())) {
                        return serveLocalAsset(uri.getPath());
                    }
                }
                return super.shouldInterceptRequest(view, request);
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (uri == null) return false;
                String scheme = uri.getScheme() != null ? uri.getScheme().toLowerCase(Locale.US) : "";
                if ("http".equals(scheme) || "https".equals(scheme)) {
                    return false;
                }
                try {
                    Intent intent = new Intent(Intent.ACTION_VIEW, uri);
                    startActivity(intent);
                    return true;
                } catch (ActivityNotFoundException e) {
                    return true;
                }
            }

            @Override
            public void onPageStarted(WebView view, String url, Bitmap favicon) {
                super.onPageStarted(view, url, favicon);
                progressBar.setVisibility(View.VISIBLE);
                if (INJECTED_API_KEY.length() > 0) {
                    String script = "window.__GEMINI_API_KEY__ = window.__GEMINI_API_KEY__ || '" + INJECTED_API_KEY + "';"
                        + "window.process = window.process || { env: {} };"
                        + "window.process.env = window.process.env || {};"
                        + "window.process.env.API_KEY = window.process.env.API_KEY || '" + INJECTED_API_KEY + "';"
                        + "window.process.env.GEMINI_API_KEY = window.process.env.GEMINI_API_KEY || '" + INJECTED_API_KEY + "';";
                    view.evaluateJavascript(script, null);
                }
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                super.onPageFinished(view, url);
                progressBar.setVisibility(View.GONE);
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                super.onReceivedError(view, request, error);
                if (!IS_LOCAL_BUNDLE && request != null && request.isForMainFrame()) {
                    String errHtml = "<!DOCTYPE html><html><head><meta charset='utf-8'>"
                        + "<meta name='viewport' content='width=device-width,initial-scale=1'>"
                        + "<style>body{font-family:sans-serif;display:flex;align-items:center;justify-content:center;"
                        + "min-height:100vh;margin:0;background:#f8fafc;color:#0f172a;padding:24px;box-sizing:border-box;text-align:center}"
                        + ".card{max-width:340px;background:#fff;padding:28px;border-radius:16px;box-shadow:0 8px 24px rgba(15,23,42,.08)}"
                        + "h2{margin:0 0 8px;font-size:20px}p{margin:0 0 20px;color:#475569;font-size:14px;line-height:1.5}"
                        + "button{background:" + THEME_COLOR + ";color:#fff;border:none;padding:12px 24px;border-radius:10px;font-size:15px;font-weight:600}"
                        + "</style></head><body><div class='card'><h2>Tidak Terhubung</h2>"
                        + "<p>Gagal memuat " + APP_NAME + ". Periksa koneksi internet Anda lalu coba lagi.</p>"
                        + "<button onclick=\\"location.href='" + ENTRY_URL + "'\\">Coba Lagi</button></div></body></html>";
                    view.loadDataWithBaseURL(null, errHtml, "text/html", "UTF-8", null);
                }
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view, int newProgress) {
                progressBar.setProgress(newProgress);
                if (newProgress >= 100) {
                    progressBar.setVisibility(View.GONE);
                }
            }

            @Override
            public boolean onShowFileChooser(
                WebView webView,
                ValueCallback<Uri[]> callback,
                FileChooserParams fileChooserParams
            ) {
                if (filePathCallback != null) {
                    filePathCallback.onReceiveValue(null);
                }
                filePathCallback = callback;
                try {
                    Intent intent = fileChooserParams.createIntent();
                    startActivityForResult(intent, FILE_CHOOSER_REQ);
                    return true;
                } catch (Exception e) {
                    filePathCallback = null;
                    return false;
                }
            }

            @Override
            public void onPermissionRequest(final PermissionRequest request) {
                runOnUiThread(() -> {
                    List<String> needed = new ArrayList<>();
                    for (String res : request.getResources()) {
                        if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(res)) {
                            if (checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
                                needed.add(Manifest.permission.CAMERA);
                            }
                        } else if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(res)) {
                            if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                                needed.add(Manifest.permission.RECORD_AUDIO);
                            }
                        }
                    }
                    if (!needed.isEmpty()) {
                        pendingWebPermission = request;
                        requestPermissions(needed.toArray(new String[0]), RUNTIME_PERM_REQ);
                    } else {
                        request.grant(request.getResources());
                    }
                });
            }

            @Override
            public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) {
                callback.invoke(origin, true, false);
            }
        });

        webView.setDownloadListener(new DownloadListener() {
            @Override
            public void onDownloadStart(String url, String userAgent, String contentDisposition, String mimetype, long contentLength) {
                try {
                    if (url.startsWith("http://") || url.startsWith("https://")) {
                        DownloadManager.Request req = new DownloadManager.Request(Uri.parse(url));
                        req.setMimeType(mimetype);
                        String filename = URLUtil.guessFileName(url, contentDisposition, mimetype);
                        req.setTitle(filename);
                        req.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                        req.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, filename);
                        DownloadManager dm = (DownloadManager) getSystemService(DOWNLOAD_SERVICE);
                        if (dm != null) {
                            dm.enqueue(req);
                            Toast.makeText(MainActivity.this, "Mengunduh " + filename, Toast.LENGTH_SHORT).show();
                        }
                    }
                } catch (Exception e) {
                    Toast.makeText(MainActivity.this, "Unduhan gagal dimulai", Toast.LENGTH_SHORT).show();
                }
            }
        });
    }

    private WebResourceResponse serveLocalAsset(String rawPath) {
        String cleanPath = rawPath == null ? "" : rawPath;
        while (cleanPath.startsWith("/")) {
            cleanPath = cleanPath.substring(1);
        }
        if (cleanPath.isEmpty()) {
            cleanPath = "index.html";
        }
        AssetManager assets = getAssets();
        String assetPath = "www/" + cleanPath;
        InputStream stream = null;
        try {
            stream = assets.open(assetPath);
        } catch (IOException e) {
            // SPA client-side route fallback to index.html if path has no file extension
            if (!cleanPath.contains(".")) {
                assetPath = "www/index.html";
                try {
                    stream = assets.open(assetPath);
                } catch (IOException ignored) {}
            }
        }
        if (stream == null) {
            byte[] notFound = "Not Found".getBytes(StandardCharsets.UTF_8);
            return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", null, new ByteArrayInputStream(notFound));
        }

        String mime = guessMimeType(assetPath);
        String encoding = isTextMime(mime) ? "UTF-8" : null;
        Map<String, String> headers = new HashMap<>();
        headers.put("Access-Control-Allow-Origin", "*");
        headers.put("Cache-Control", "no-cache");
        return new WebResourceResponse(mime, encoding, 200, "OK", headers, stream);
    }

    private String guessMimeType(String path) {
        String lower = path.toLowerCase(Locale.US);
        if (lower.endsWith(".html") || lower.endsWith(".htm")) return "text/html";
        if (lower.endsWith(".js") || lower.endsWith(".mjs") || lower.endsWith(".cjs")) return "application/javascript";
        if (lower.endsWith(".css")) return "text/css";
        if (lower.endsWith(".json") || lower.endsWith(".map")) return "application/json";
        if (lower.endsWith(".svg")) return "image/svg+xml";
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
        if (lower.endsWith(".webp")) return "image/webp";
        if (lower.endsWith(".gif")) return "image/gif";
        if (lower.endsWith(".ico")) return "image/x-icon";
        if (lower.endsWith(".woff2")) return "font/woff2";
        if (lower.endsWith(".woff")) return "font/woff";
        if (lower.endsWith(".ttf")) return "font/ttf";
        if (lower.endsWith(".otf")) return "font/otf";
        if (lower.endsWith(".wasm")) return "application/wasm";
        if (lower.endsWith(".mp3")) return "audio/mpeg";
        if (lower.endsWith(".wav")) return "audio/wav";
        if (lower.endsWith(".mp4")) return "video/mp4";
        if (lower.endsWith(".webm")) return "video/webm";
        if (lower.endsWith(".xml")) return "application/xml";
        if (lower.endsWith(".txt")) return "text/plain";
        return "application/octet-stream";
    }

    private boolean isTextMime(String mime) {
        return mime.startsWith("text/")
            || mime.equals("application/javascript")
            || mime.equals("application/json")
            || mime.equals("image/svg+xml")
            || mime.equals("application/xml");
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == FILE_CHOOSER_REQ && filePathCallback != null) {
            Uri[] results = WebChromeClient.FileChooserParams.parseResult(resultCode, data);
            filePathCallback.onReceiveValue(results);
            filePathCallback = null;
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == RUNTIME_PERM_REQ && pendingWebPermission != null) {
            pendingWebPermission.grant(pendingWebPermission.getResources());
            pendingWebPermission = null;
        }
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        if (webView != null) {
            webView.saveState(outState);
        }
    }
}
`;
}

async function prepareWebBundleFromZip(zipFilePath, workDir, geminiApiKey, onLog) {
  const extractDir = path.join(workDir, 'zip_extracted');
  fs.mkdirSync(extractDir, { recursive: true });
  onLog('Mengekstrak arsip ZIP dari Google AI Studio...');
  await runProcess('unzip', ['-qo', zipFilePath, '-d', extractDir]);

  const rootDir = findEffectiveRoot(extractDir);
  const wwwDir = path.join(workDir, 'assets', 'www');

  // Case 1: Pre-built dist/ or build/ folder already present
  for (const prebuilt of ['dist', 'build', 'out']) {
    const candidate = path.join(rootDir, prebuilt);
    if (fs.existsSync(path.join(candidate, 'index.html'))) {
      onLog(`Folder hasil build (${prebuilt}/) ditemukan, menyalin aset web...`);
      copyWebAssetsFiltered(candidate, wwwDir);
      return wwwDir;
    }
  }

  // Case 2: Package.json with build script (React/Vite/TS project exported from AI Studio)
  const pkgJsonPath = path.join(rootDir, 'package.json');
  if (fs.existsSync(pkgJsonPath)) {
    let pkg = null;
    try {
      pkg = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf8'));
    } catch {
      pkg = null;
    }
    if (pkg && pkg.scripts && pkg.scripts.build) {
      onLog('Proyek Node/Vite Google AI Studio terdeteksi. Menginstal dependensi (npm install)...');
      try {
        const buildEnv = {};
        if (geminiApiKey) {
          buildEnv.GEMINI_API_KEY = geminiApiKey;
          buildEnv.VITE_GEMINI_API_KEY = geminiApiKey;
          buildEnv.API_KEY = geminiApiKey;
        }
        if (!fs.existsSync(path.join(rootDir, 'node_modules'))) {
          await runProcess('npm', ['install', '--no-audit', '--no-fund', '--prefer-offline'], {
            cwd: rootDir,
            env: buildEnv,
          });
        }
        onLog('Menjalankan npm run build untuk mengompilasi aplikasi AI Studio...');
        await runProcess('npm', ['run', 'build'], { cwd: rootDir, env: buildEnv });

        for (const outName of ['dist', 'build', 'out']) {
          const outPath = path.join(rootDir, outName);
          if (fs.existsSync(path.join(outPath, 'index.html'))) {
            onLog(`Kompilasi selesai! Mengemas folder ${outName}/ ke dalam APK...`);
            copyWebAssetsFiltered(outPath, wwwDir);
            return wwwDir;
          }
        }
      } catch (err) {
        throw new Error(
          `Gagal menjalankan build proyek Vite/React (${err.message}). ` +
          `Tip: Anda juga bisa menjalankan 'npm run build' terlebih dahulu lalu upload ZIP folder dist/, atau gunakan mode URL / HTML Tunggal.`
        );
      }
    }
  }

  // Case 3: Static HTML project
  if (fs.existsSync(path.join(rootDir, 'index.html'))) {
    onLog('Proyek HTML statis terdeteksi, menyalin ke aset APK...');
    copyWebAssetsFiltered(rootDir, wwwDir);
    return wwwDir;
  }

  // Case 4: Single HTML file with another name
  const htmlFiles = fs.readdirSync(rootDir).filter((f) => /\.html?$/i.test(f));
  if (htmlFiles.length > 0) {
    onLog(`File ${htmlFiles[0]} ditemukan, menyalin sebagai index.html...`);
    copyWebAssetsFiltered(rootDir, wwwDir);
    fs.copyFileSync(path.join(wwwDir, htmlFiles[0]), path.join(wwwDir, 'index.html'));
    return wwwDir;
  }

  throw new Error('Tidak ditemukan index.html atau proyek Vite/HTML valid di dalam file ZIP.');
}

async function buildApk(options, onProgress = () => {}) {
  ensureKeystore();

  const buildId = crypto.randomBytes(6).toString('hex');
  const appName = (options.appName || 'AI Studio App').trim().slice(0, 50) || 'AI Studio App';
  const packageName = sanitizePackageName(options.packageName, appName);
  const versionName = (options.versionName || '1.0.0').trim().replace(/[^0-9a-zA-Z._-]/g, '') || '1.0.0';
  const versionCode = Math.max(1, parseInt(options.versionCode, 10) || 1);
  const themeColor = sanitizeColor(options.themeColor);
  const mode = options.mode; // 'url' | 'zip' | 'html'
  const orientation = options.orientation || 'auto';
  const fullscreen = Boolean(options.fullscreen);
  const enableZoom = Boolean(options.enableZoom);
  const enableCamera = Boolean(options.enableCamera);
  const enableMic = Boolean(options.enableMic);
  const enableLocation = Boolean(options.enableLocation);
  const geminiApiKey = (options.geminiApiKey || '').trim();

  if (mode === 'url') {
    const rawUrl = (options.targetUrl || '').trim();
    if (!/^https?:\/\/.+/i.test(rawUrl)) {
      throw new Error('URL aplikasi harus dimulai dengan http:// atau https://');
    }
  }

  const buildsRoot = path.resolve(__dirname, '..', 'builds');
  const workDir = path.join(buildsRoot, `work_${buildId}`);
  const outputDir = path.join(buildsRoot, 'apks');
  fs.mkdirSync(workDir, { recursive: true });
  fs.mkdirSync(outputDir, { recursive: true });

  const startTime = Date.now();
  const log = (step, percent, message) => {
    onProgress({ step, percent, message });
  };

  try {
    const resDir = path.join(workDir, 'res');
    const valuesDir = path.join(resDir, 'values');
    const srcPkgPath = path.join(workDir, 'src', ...packageName.split('.'));
    const genSrcDir = path.join(workDir, 'gen_src');
    const classesDir = path.join(workDir, 'classes');
    const dexDir = path.join(workDir, 'dex');

    fs.mkdirSync(valuesDir, { recursive: true });
    fs.mkdirSync(srcPkgPath, { recursive: true });
    fs.mkdirSync(genSrcDir, { recursive: true });
    fs.mkdirSync(classesDir, { recursive: true });
    fs.mkdirSync(dexDir, { recursive: true });

    // Step 1: Prepare web bundle (if zip or html)
    let hasAssets = false;
    if (mode === 'zip') {
      if (!options.zipPath || !fs.existsSync(options.zipPath)) {
        throw new Error('File ZIP belum diunggah.');
      }
      log('assets', 15, 'Memproses paket aplikasi ZIP Google AI Studio...');
      await prepareWebBundleFromZip(options.zipPath, workDir, geminiApiKey, (m) => log('assets', 25, m));
      hasAssets = true;
    } else if (mode === 'html') {
      const htmlContent = (options.htmlContent || '').trim();
      if (!htmlContent) {
        throw new Error('Kode HTML tidak boleh kosong.');
      }
      log('assets', 20, 'Menyiapkan kode HTML Google AI Studio ke dalam aset lokal APK...');
      const wwwDir = path.join(workDir, 'assets', 'www');
      fs.mkdirSync(wwwDir, { recursive: true });
      fs.writeFileSync(path.join(wwwDir, 'index.html'), htmlContent, 'utf8');
      hasAssets = true;
    } else {
      log('assets', 20, `Menyiapkan wrapper WebView untuk ${options.targetUrl}...`);
    }

    // Step 2: Generate icons
    log('icons', 35, 'Membuat ikon launcher Android (mdpi hingga xxxhdpi)...');
    const iconArgs = [ICON_SCRIPT, resDir, appName, themeColor];
    if (options.iconPath && fs.existsSync(options.iconPath)) {
      iconArgs.push(options.iconPath);
    }
    await runProcess('python3', iconArgs);

    // Step 3: Write Manifest, XML resources, and MainActivity.java
    log('sources', 45, 'Menghasilkan AndroidManifest.xml dan kode sumber Android...');
    const manifestPath = path.join(workDir, 'AndroidManifest.xml');
    fs.writeFileSync(
      manifestPath,
      generateAndroidManifest({
        packageName,
        versionCode,
        versionName,
        orientation,
        enableCamera,
        enableMic,
        enableLocation,
      }),
      'utf8'
    );
    fs.writeFileSync(path.join(valuesDir, 'strings.xml'), generateStringsXml(appName), 'utf8');
    fs.writeFileSync(path.join(valuesDir, 'styles.xml'), generateStylesXml(themeColor, fullscreen), 'utf8');

    const mainActivityPath = path.join(srcPkgPath, 'MainActivity.java');
    fs.writeFileSync(
      mainActivityPath,
      generateMainActivityJava({
        packageName,
        mode,
        targetUrl: options.targetUrl || '',
        themeColor,
        fullscreen,
        enableZoom,
        appName,
        geminiApiKey,
      }),
      'utf8'
    );

    // Step 4: Compile resources with aapt2
    log('aapt2', 58, 'Mengompilasi sumber daya Android (aapt2)...');
    const compiledResZip = path.join(workDir, 'compiled_res.zip');
    await runProcess(AAPT2, ['compile', '--dir', resDir, '-o', compiledResZip]);

    const unsignedApk = path.join(workDir, 'unsigned.apk');
    const linkArgs = [
      'link',
      '-o', unsignedApk,
      '-I', ANDROID_JAR,
      '--manifest', manifestPath,
      '--java', genSrcDir,
      '--auto-add-overlay',
      compiledResZip,
    ];
    if (hasAssets) {
      linkArgs.push('-A', path.join(workDir, 'assets'));
    }
    await runProcess(AAPT2, linkArgs);

    // Step 5: Compile Java sources
    log('javac', 72, 'Mengompilasi kode Java (javac)...');
    const javaFiles = [...listAllFiles(genSrcDir), mainActivityPath].filter((f) => f.endsWith('.java'));
    await runProcess('javac', ['--release', '11', '-cp', ANDROID_JAR, '-d', classesDir, ...javaFiles]);

    // Step 6: Convert bytecode to Dalvik DEX with d8
    log('d8', 82, 'Mengonversi bytecode ke Android DEX (d8)...');
    const classFiles = listAllFiles(classesDir).filter((f) => f.endsWith('.class'));
    await runProcess(D8, ['--min-api', '24', '--lib', ANDROID_JAR, '--output', dexDir, ...classFiles]);

    // Step 7: Package classes.dex into APK
    log('package', 88, 'Mengemas classes.dex dan menyelaraskan APK (zipalign)...');
    await runProcess('zip', ['-qj', unsignedApk, path.join(dexDir, 'classes.dex')]);

    const alignedApk = path.join(workDir, 'aligned.apk');
    await runProcess(ZIPALIGN, ['-f', '-p', '4', unsignedApk, alignedApk]);

    // Step 8: Sign APK with apksigner (v1 + v2 + v3)
    log('sign', 94, 'Menandatangani APK dengan sertifikat digital (apksigner)...');
    const safeFileSlug = appName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'aistudio-app';
    const fileName = `${safeFileSlug}-v${versionName}-${buildId}.apk`;
    const finalApkPath = path.join(outputDir, fileName);

    await runProcess(APKSIGNER, [
      'sign',
      '--ks', KEYSTORE_PATH,
      '--ks-pass', `pass:${KEYSTORE_PASS}`,
      '--key-pass', `pass:${KEYSTORE_PASS}`,
      '--ks-key-alias', KEY_ALIAS,
      '--out', finalApkPath,
      alignedApk,
    ]);

    // Step 9: Verify APK signature
    await runProcess(APKSIGNER, ['verify', finalApkPath]);

    const stats = fs.statSync(finalApkPath);
    const durationMs = Date.now() - startTime;
    log('done', 100, `APK siap diunduh! (${(stats.size / 1024).toFixed(1)} KB dalam ${(durationMs / 1000).toFixed(1)} dtk)`);

    return {
      buildId,
      fileName,
      filePath: finalApkPath,
      sizeBytes: stats.size,
      appName,
      packageName,
      versionName,
      versionCode,
      mode,
      themeColor,
      durationMs,
      createdAt: new Date().toISOString(),
    };
  } finally {
    // Clean up temporary work directory
    try {
      fs.rmSync(workDir, { recursive: true, force: true });
    } catch {}
  }
}

module.exports = {
  buildApk,
  sanitizePackageName,
  ANDROID_HOME,
  BUILD_TOOLS_DIR,
  ANDROID_JAR,
};
