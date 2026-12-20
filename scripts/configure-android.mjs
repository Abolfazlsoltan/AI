import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const root = process.cwd();
const pkg = JSON.parse(await readFile(resolve(root, "package.json"), "utf8"));
const gradlePath = resolve(root, "android/app/build.gradle");
let gradle = await readFile(gradlePath, "utf8");

const [major, minor, patch] = String(pkg.version).split(".").map((part) => Number.parseInt(part, 10));
if ([major, minor, patch].some((part) => !Number.isInteger(part) || part < 0)) {
  throw new Error("package.json must contain a numeric MAJOR.MINOR.PATCH version.");
}
const versionCode = major * 10000 + minor * 100 + patch;
if (!/versionCode\s+\d+/.test(gradle) || !/versionName\s+["'][^"']+["']/.test(gradle)) {
  throw new Error("Could not locate Android versionCode/versionName in app/build.gradle.");
}
gradle = gradle
  .replace(/versionCode\s+\d+/, `versionCode ${versionCode}`)
  .replace(/versionName\s+["'][^"']+["']/, `versionName "${pkg.version}"`);

if (!gradle.includes("navaPersonalDebugSigning")) {
  gradle = gradle.replace(
    /android\s*\{/,
    `android {
    signingConfigs {
        debug {
            def navaPersonalDebugSigning = rootProject.file("../.ci-signing/debug.keystore")
            if (navaPersonalDebugSigning.exists()) {
                storeFile navaPersonalDebugSigning
                storePassword "nava-debug-store"
                keyAlias "nava-debug"
                keyPassword "nava-debug-store"
            }
        }
    }`
  );

  if (/buildTypes\s*\{/.test(gradle)) {
    gradle = gradle.replace(/buildTypes\s*\{/, `buildTypes {
        debug {
            signingConfig signingConfigs.debug
        }`);
  } else {
    const closing = gradle.lastIndexOf("}");
    if (closing < 0) throw new Error("Could not locate closing android block.");
    gradle = gradle.slice(0, closing) + `
    buildTypes {
        debug {
            signingConfig signingConfigs.debug
        }
    }
` + gradle.slice(closing);
  }
}

await writeFile(gradlePath, gradle, "utf8");

const capConfig = JSON.parse(await readFile(resolve(root, "capacitor.config.json"), "utf8"));
const javaPackage = String(capConfig.appId || "").trim();
if (!/^[A-Za-z_$][\w$]*(\.[A-Za-z_$][\w$]*)+$/.test(javaPackage)) {
  throw new Error("capacitor.config.json must contain a valid appId.");
}
const activityPath = resolve(root, "android/app/src/main/java", ...javaPackage.split("."), "MainActivity.java");
let activity = await readFile(activityPath, "utf8");
if (!activity.includes("// Nava AI: support JavaScript auth popups inside the Android WebView.")) {
  const packageLine = activity.match(/^package\s+[\w.]+\s*;/m);
  if (!packageLine) throw new Error("Could not locate MainActivity package declaration.");
  const imports = [
    "import android.app.Dialog;",
    "import android.content.Intent;",
    "import android.net.Uri;",
    "import android.webkit.JavascriptInterface;",
    "import org.json.JSONObject;",
    "import android.content.Intent;",
    "import android.net.Uri;",
    "import android.webkit.JavascriptInterface;",
    "import org.json.JSONObject;",
    "import android.os.Message;",
    "import android.view.WindowManager;",
    "import android.webkit.CookieManager;",
    "import android.webkit.WebChromeClient;",
    "import android.webkit.WebSettings;",
    "import android.webkit.WebView;",
    "import android.webkit.WebViewClient;",
    "import com.getcapacitor.BridgeWebChromeClient;"
  ].join("\n");
  activity = activity.replace(packageLine[0], packageLine[0] + "\n\n" + imports);
  const close = activity.lastIndexOf("}");
  if (close < 0) throw new Error("Could not locate MainActivity class end.");
  activity = activity.slice(0, close) + "    // Nava AI: support JavaScript auth popups inside the Android WebView.\n    @Override\n    protected void load() {\n        super.load();\n        if (bridge == null || bridge.getWebView() == null) return;\n        WebView mainWebView = bridge.getWebView();\n        mainWebView.getSettings().setJavaScriptCanOpenWindowsAutomatically(true);\n        mainWebView.getSettings().setSupportMultipleWindows(true);\n        CookieManager cookies = CookieManager.getInstance();\n        cookies.setAcceptCookie(true);\n        cookies.setAcceptThirdPartyCookies(mainWebView, true);\n        mainWebView.setWebChromeClient(new BridgeWebChromeClient(bridge) {\n            @Override\n            public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture, Message resultMsg) {\n                if (!isUserGesture || isFinishing()) return false;\n                return showAuthPopup(resultMsg);\n            }\n        });\n    }\n\n    private boolean showAuthPopup(Message resultMsg) {\n        if (isFinishing()) return false;\n        final Dialog popupDialog = new Dialog(this);\n        final WebView popup = new WebView(this);\n        WebSettings settings = popup.getSettings();\n        settings.setJavaScriptEnabled(true);\n        settings.setDomStorageEnabled(true);\n        settings.setJavaScriptCanOpenWindowsAutomatically(true);\n        settings.setSupportMultipleWindows(true);\n        CookieManager cookies = CookieManager.getInstance();\n        cookies.setAcceptCookie(true);\n        cookies.setAcceptThirdPartyCookies(popup, true);\n        popup.setWebViewClient(new WebViewClient());\n        popup.setWebChromeClient(new WebChromeClient() {\n            @Override\n            public boolean onCreateWindow(WebView view, boolean isDialog, boolean isUserGesture, Message nestedResult) {\n                if (!isUserGesture || isFinishing()) return false;\n                return showAuthPopup(nestedResult);\n            }\n            @Override\n            public void onCloseWindow(WebView window) {\n                if (popupDialog.isShowing()) popupDialog.dismiss();\n            }\n        });\n        popupDialog.setContentView(popup);\n        popupDialog.setCancelable(true);\n        popupDialog.setOnDismissListener(dialog -> {\n            popup.stopLoading();\n            popup.destroy();\n        });\n        popupDialog.show();\n        if (popupDialog.getWindow() != null) {\n            popupDialog.getWindow().setLayout(WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.MATCH_PARENT);\n            popupDialog.getWindow().setBackgroundDrawableResource(android.R.color.white);\n        }\n        WebView.WebViewTransport transport = (WebView.WebViewTransport) resultMsg.obj;\n        transport.setWebView(popup);\n        resultMsg.sendToTarget();\n        return true;\n    }" + "\n" + activity.slice(close);
  const webViewMarker = "WebView mainWebView = bridge.getWebView();";
  const webViewAt = activity.indexOf(webViewMarker);
  if (webViewAt < 0) throw new Error("Could not locate main WebView in MainActivity.");
  const webViewEnd = webViewAt + webViewMarker.length;
  activity = activity.slice(0, webViewEnd) + `
        mainWebView.addJavascriptInterface(new NavaAuthBridge(), "NavaNative");
        Uri launchUri = getIntent() == null ? null : getIntent().getData();
        if (isNavaAuthUri(launchUri)) navaPendingAuthUrl = launchUri.toString();
` + activity.slice(webViewEnd);
  const nativeMethods = `
    // Nava AI: hand off browser authentication to the native app through a single-use URI.
    private volatile String navaPendingAuthUrl = "";

    private boolean isNavaAuthUri(Uri uri) {
        return uri != null && "navaai".equals(uri.getScheme()) &&
            "auth".equals(uri.getHost()) && "/callback".equals(uri.getPath());
    }

    private final class NavaAuthBridge {
        @JavascriptInterface
        public void openAuthUrl(String rawUrl) {
            try {
                Uri uri = Uri.parse(rawUrl);
                if (!"https".equals(uri.getScheme()) ||
                    !"abolfazlsoltan.github.io".equals(uri.getHost()) ||
                    !"/AI/website/login.html".equals(uri.getPath())) return;
                runOnUiThread(() -> startActivity(new Intent(Intent.ACTION_VIEW, uri)));
            } catch (Exception ignored) { }
        }

        @JavascriptInterface
        public String getPendingAuthUrl() {
            synchronized (MainActivity.this) {
                String value = navaPendingAuthUrl;
                navaPendingAuthUrl = "";
                return value;
            }
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        Uri uri = intent == null ? null : intent.getData();
        if (!isNavaAuthUri(uri)) return;
        final String url = uri.toString();
        synchronized (this) { navaPendingAuthUrl = url; }
        if (bridge != null && bridge.getWebView() != null) {
            final String encoded = JSONObject.quote(url);
            WebView webView = bridge.getWebView();
            webView.post(() -> webView.evaluateJavascript(
                "window.dispatchEvent(new CustomEvent('nava-auth-url',{detail:" + encoded + "}))", null
            ));
        }
    }
`;
  const finalClose = activity.lastIndexOf("}");
  if (finalClose < 0) throw new Error("Could not locate MainActivity class end.");
  activity = activity.slice(0, finalClose) + nativeMethods + "\n" + activity.slice(finalClose);
  const webViewMarker = "WebView mainWebView = bridge.getWebView();";
  const webViewAt = activity.indexOf(webViewMarker);
  if (webViewAt < 0) throw new Error("Could not locate main WebView in MainActivity.");
  const webViewEnd = webViewAt + webViewMarker.length;
  activity = activity.slice(0, webViewEnd) + `
        mainWebView.addJavascriptInterface(new NavaAuthBridge(), "NavaNative");
        Uri launchUri = getIntent() == null ? null : getIntent().getData();
        if (isNavaAuthUri(launchUri)) navaPendingAuthUrl = launchUri.toString();
` + activity.slice(webViewEnd);
  const nativeMethods = `
    // Nava AI: hand off browser authentication to the native app through a single-use URI.
    private volatile String navaPendingAuthUrl = "";

    private boolean isNavaAuthUri(Uri uri) {
        return uri != null && "navaai".equals(uri.getScheme()) &&
            "auth".equals(uri.getHost()) && "/callback".equals(uri.getPath());
    }

    private final class NavaAuthBridge {
        @JavascriptInterface
        public void openAuthUrl(String rawUrl) {
            try {
                Uri uri = Uri.parse(rawUrl);
                if (!"https".equals(uri.getScheme()) ||
                    !"abolfazlsoltan.github.io".equals(uri.getHost()) ||
                    !"/AI/website/login.html".equals(uri.getPath())) return;
                runOnUiThread(() -> startActivity(new Intent(Intent.ACTION_VIEW, uri)));
            } catch (Exception ignored) { }
        }

        @JavascriptInterface
        public String getPendingAuthUrl() {
            synchronized (MainActivity.this) {
                String value = navaPendingAuthUrl;
                navaPendingAuthUrl = "";
                return value;
            }
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        Uri uri = intent == null ? null : intent.getData();
        if (!isNavaAuthUri(uri)) return;
        final String url = uri.toString();
        synchronized (this) { navaPendingAuthUrl = url; }
        if (bridge != null && bridge.getWebView() != null) {
            final String encoded = JSONObject.quote(url);
            WebView webView = bridge.getWebView();
            webView.post(() -> webView.evaluateJavascript(
                "window.dispatchEvent(new CustomEvent('nava-auth-url',{detail:" + encoded + "}))", null
            ));
        }
    }
`;
  const finalClose = activity.lastIndexOf("}");
  if (finalClose < 0) throw new Error("Could not locate MainActivity class end.");
  activity = activity.slice(0, finalClose) + nativeMethods + "\n" + activity.slice(finalClose);
  await writeFile(activityPath, activity, "utf8");
}

const manifestPath = resolve(root, 'android/app/src/main/AndroidManifest.xml');
let manifest = await readFile(manifestPath, "utf8");
if (!manifest.includes('android:scheme="navaai"')) {
  const marker = 'android:name=".MainActivity"';
  const markerAt = manifest.indexOf(marker);
  if (markerAt < 0) throw new Error("Could not locate MainActivity in AndroidManifest.xml.");
  const activityStart = manifest.lastIndexOf("<activity", markerAt);
  const activityTagEnd = manifest.indexOf(">", markerAt);
  if (activityStart < 0 || activityTagEnd < 0) throw new Error("Could not locate MainActivity tag.");
  let activityTag = manifest.slice(activityStart, activityTagEnd + 1);
  if (!activityTag.includes("android:exported=")) activityTag = activityTag.slice(0, -1) + ' android:exported="true">';
  if (!activityTag.includes("android:launchMode=")) activityTag = activityTag.slice(0, -1) + ' android:launchMode="singleTask">';
  manifest = manifest.slice(0, activityStart) + activityTag + manifest.slice(activityTagEnd + 1);
  const closeAt = manifest.indexOf("</activity>", activityStart);
  if (closeAt < 0) throw new Error("Could not locate MainActivity closing tag.");
  const filter = `
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="navaai" android:host="auth" android:path="/callback" />
            </intent-filter>
  `;
  manifest = manifest.slice(0, closeAt) + filter + manifest.slice(closeAt);
  await writeFile(manifestPath, manifest, "utf8");
}
const manifestPath = resolve(root, 'android/app/src/main/AndroidManifest.xml');
let manifest = await readFile(manifestPath, "utf8");
if (!manifest.includes('android:scheme="navaai"')) {
  const marker = 'android:name=".MainActivity"';
  const markerAt = manifest.indexOf(marker);
  if (markerAt < 0) throw new Error("Could not locate MainActivity in AndroidManifest.xml.");
  const activityStart = manifest.lastIndexOf("<activity", markerAt);
  const activityTagEnd = manifest.indexOf(">", markerAt);
  if (activityStart < 0 || activityTagEnd < 0) throw new Error("Could not locate MainActivity tag.");
  let activityTag = manifest.slice(activityStart, activityTagEnd + 1);
  if (!activityTag.includes("android:exported=")) activityTag = activityTag.slice(0, -1) + ' android:exported="true">';
  if (!activityTag.includes("android:launchMode=")) activityTag = activityTag.slice(0, -1) + ' android:launchMode="singleTask">';
  manifest = manifest.slice(0, activityStart) + activityTag + manifest.slice(activityTagEnd + 1);
  const closeAt = manifest.indexOf("</activity>", activityStart);
  if (closeAt < 0) throw new Error("Could not locate MainActivity closing tag.");
  const filter = `
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="navaai" android:host="auth" android:path="/callback" />
            </intent-filter>
  `;
  manifest = manifest.slice(0, closeAt) + filter + manifest.slice(closeAt);
  await writeFile(manifestPath, manifest, "utf8");
}
console.log(`Configured Nava AI Android version ${pkg.version} (versionCode ${versionCode}).`);
