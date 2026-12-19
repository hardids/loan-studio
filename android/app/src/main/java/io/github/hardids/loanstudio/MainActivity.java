package io.github.hardids.loanstudio;

import android.annotation.SuppressLint;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.net.Uri;
import android.os.Bundle;
import android.view.ViewGroup;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import androidx.activity.ComponentActivity;
import androidx.activity.OnBackPressedCallback;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.webkit.WebViewAssetLoader;

import java.util.Arrays;
import java.util.List;

public final class MainActivity extends ComponentActivity {
    private static final String ORIGIN = "https://" + WebViewAssetLoader.DEFAULT_DOMAIN;
    private static final String START = ORIGIN + "/app/index.html";
    private static final List<String> SOURCES = Arrays.asList(
            "www.code.go.kr", "rt.molit.go.kr", "www.molit.go.kr", "www.fsc.go.kr",
            "better.fsc.go.kr", "www.law.go.kr", "portal.kfb.or.kr");
    private FrameLayout content;
    private WebView browser;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        WindowCompat.enableEdgeToEdge(getWindow());
        WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView())
                .setAppearanceLightStatusBars(true);
        WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView())
                .setAppearanceLightNavigationBars(true);
        content = new FrameLayout(this);
        ViewCompat.setOnApplyWindowInsetsListener(content, (view, insets) -> {
            Insets safe = insets.getInsets(WindowInsetsCompat.Type.systemBars()
                    | WindowInsetsCompat.Type.displayCutout() | WindowInsetsCompat.Type.ime());
            view.setPadding(safe.left, safe.top, safe.right, safe.bottom);
            return WindowInsetsCompat.CONSUMED;
        });
        setContentView(content);
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override public void handleOnBackPressed() {
                WebView current = browser;
                if (current == null) {
                    finish();
                    return;
                }
                // The UI closes its dialog or returns to the loan tab first.
                current.evaluateJavascript(
                        "window.dispatchEvent(new Event('android-back',{cancelable:true}))",
                        unhandled -> {
                            if (current == browser && !"false".equals(unhandled)) {
                                moveTaskToBack(true);
                            }
                        });
            }
        });
        openCalculator();
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void openCalculator() {
        content.removeAllViews();
        if (WebView.getCurrentWebViewPackage() == null) {
            showError();
            return;
        }
        WebViewAssetLoader assets = new WebViewAssetLoader.Builder()
                .addPathHandler("/app/", new WebViewAssetLoader.AssetsPathHandler(this))
                .build();
        browser = new WebView(this);
        WebView.setWebContentsDebuggingEnabled(
                (getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0);
        WebSettings settings = browser.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setSupportMultipleWindows(false);
        browser.setWebChromeClient(new WebChromeClient());
        browser.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(
                    WebView view, WebResourceRequest request) {
                return assets.shouldInterceptRequest(request.getUrl());
            }

            @Override public boolean shouldOverrideUrlLoading(
                    WebView view, WebResourceRequest request) {
                Uri url = request.getUrl();
                if (!request.isForMainFrame()) return !"https".equals(url.getScheme());
                if (START.equals(url.buildUpon().fragment(null).build().toString())) return false;
                // Never replace the local calculator with a third-party top-level page.
                if (request.hasGesture() && "https".equals(url.getScheme())
                        && SOURCES.contains(url.getEncodedAuthority())) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, url)
                                .addCategory(Intent.CATEGORY_BROWSABLE));
                    } catch (ActivityNotFoundException error) {
                        Toast.makeText(MainActivity.this, R.string.browser_missing,
                                Toast.LENGTH_LONG).show();
                    }
                }
                return true;
            }

            @Override public void onReceivedError(WebView view, WebResourceRequest request,
                                                   WebResourceError error) {
                if (request.isForMainFrame() && browser == view) showError();
            }

            @Override public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                if (browser == view) showError();
                return true;
            }
        });
        content.addView(browser, ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT);
        browser.loadUrl(START);
    }

    private void showError() {
        releaseBrowser();
        getLayoutInflater().inflate(R.layout.error, content, true);
        content.findViewById(R.id.retry).setOnClickListener(v -> openCalculator());
    }

    private void releaseBrowser() {
        if (browser == null) return;
        content.removeView(browser);
        browser.destroy();
        browser = null;
    }

    @Override protected void onDestroy() {
        releaseBrowser();
        super.onDestroy();
    }
}
