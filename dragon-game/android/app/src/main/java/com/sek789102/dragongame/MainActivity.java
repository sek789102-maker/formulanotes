package com.sek789102.dragongame;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.os.Build;
import android.os.Bundle;
import android.util.Log;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Collections;

/** เปลือกแอป: เปิดเกม (ไฟล์ใน assets) เต็มจอแนวนอน โดยไม่ต่อเน็ต */
public class MainActivity extends Activity {
    // โดเมนที่ Google กันไว้ให้ใช้กับไฟล์ในแอปโดยเฉพาะ จึงไม่ชนเว็บจริง
    private static final String HOST = "appassets.androidplatform.net";
    private WebView web;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        WindowManager.LayoutParams a = getWindow().getAttributes();
        a.preferredRefreshRate = 60f; // กันเครื่องร้อนบนจอ 120 Hz
        if (Build.VERSION.SDK_INT >= 30) a.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS;
        getWindow().setAttributes(a);
        openGame("");
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void openGame(String query) {
        web = new WebView(this);
        web.setBackgroundColor(0xFF07060A);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.setHapticFeedbackEnabled(false);
        web.setOnLongClickListener(v -> true);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setSupportZoom(false);
        s.setTextZoom(100);
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onConsoleMessage(ConsoleMessage m) {
                Log.println(m.messageLevel() == ConsoleMessage.MessageLevel.ERROR ? Log.ERROR : Log.INFO, "DragonGame", m.message() + " (" + m.sourceId() + ":" + m.lineNumber() + ")");
                return true;
            }
        });
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                String path = r.getUrl().getPath();
                if (!HOST.equals(r.getUrl().getHost()) || path == null) return fail(403, "Forbidden");
                path = path.equals("/") ? "index.html" : path.substring(1);
                try {
                    String mime = mime(path);
                    return new WebResourceResponse(mime, mime.startsWith("text/") ? "utf-8" : null, 200, "OK", Collections.singletonMap("Cache-Control", "no-cache"), getAssets().open(path));
                } catch (IOException e) {
                    return fail(404, "Not Found");
                }
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                return !HOST.equals(r.getUrl().getHost());
            }

            @Override
            public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) {
                // ระบบปิดตัวเรนเดอร์เพราะแรมไม่พอ: เปิดเกมใหม่ด้วยกราฟิกระดับลื่น แทนที่จะเด้งออก
                if (v == web) { ((ViewGroup) v.getParent()).removeView(v); v.destroy(); openGame("?q=0"); }
                return true;
            }
        });
        setContentView(web, new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        immersive();
        web.loadUrl("https://" + HOST + "/index.html" + query);
    }

    private static WebResourceResponse fail(int code, String why) {
        return new WebResourceResponse("text/plain", "utf-8", code, why, Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
    }

    private static String mime(String p) {
        switch (p.substring(p.lastIndexOf('.') + 1)) {
            case "html": return "text/html";
            case "js": return "text/javascript";
            case "webp": return "image/webp";
            case "ogg": return "audio/ogg";
            case "woff2": return "font/woff2";
            case "txt": return "text/plain";
            default: return "application/octet-stream";
        }
    }

    private void immersive() {
        if (Build.VERSION.SDK_INT >= 30) {
            getWindow().setDecorFitsSystemWindows(false);
            WindowInsetsController c = getWindow().getDecorView().getWindowInsetsController();
            if (c != null) {
                c.hide(WindowInsets.Type.systemBars());
                c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            }
        } else {
            getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
        }
    }

    @Override
    public void onWindowFocusChanged(boolean focus) {
        super.onWindowFocusChanged(focus);
        if (focus) immersive();
    }

    @Override
    protected void onPause() {
        web.evaluateJavascript("window.onAppPause&&onAppPause()", null);
        web.onPause();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
        web.evaluateJavascript("window.onAppResume&&onAppResume()", null);
    }

    @Override
    protected void onDestroy() {
        ((ViewGroup) web.getParent()).removeView(web);
        web.destroy();
        super.onDestroy();
    }

    @SuppressWarnings("deprecation")
    @Override
    public void onBackPressed() {
        // ในเกม = หยุดชั่วคราว, หน้าแรก = ออก
        web.evaluateJavascript("window.onAppBack?onAppBack():false", r -> { if (!"true".equals(r)) finish(); });
    }
}
