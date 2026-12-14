package com.vishal.vagent;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.DialogInterface;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.AlarmClock;
import android.provider.CalendarContract;
import android.speech.RecognizerIntent;
import android.speech.tts.TextToSpeech;
import android.text.InputType;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.JavascriptInterface;
import android.webkit.JsPromptResult;
import android.webkit.JsResult;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import java.util.Locale;

public class MainActivity extends Activity {

    private static final int REQ_VOICE = 4242;
    private WebView web;
    private TextToSpeech tts;
    private boolean ttsReady = false;
    private final Handler ui = new Handler(Looper.getMainLooper());

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        try {
            getWindow().setStatusBarColor(0xFF0A0D13);
            getWindow().setNavigationBarColor(0xFF0A0D13);
        } catch (Throwable ignored) {}

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(0xFF0A0D13);

        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(true);
        s.setAllowContentAccess(true);
        s.setLoadWithOverviewMode(false);
        s.setUseWideViewPort(false);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setTextZoom(100);
        s.setMediaPlaybackRequiresUserGesture(false);
        web.setBackgroundColor(0xFF0A0D13);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);

        web.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, String url) {
                if (url == null) return false;
                if (url.startsWith("file://")) return false;
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
                } catch (Throwable t) {
                    toast("Koi app nahi mila is link ke liye");
                }
                return true;
            }
        });

        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onJsAlert(WebView v, String url, String message, final JsResult result) {
                new AlertDialog.Builder(MainActivity.this)
                        .setMessage(message)
                        .setPositiveButton("OK", new DialogInterface.OnClickListener() {
                            public void onClick(DialogInterface d, int w) { result.confirm(); }
                        })
                        .setCancelable(false)
                        .show();
                return true;
            }

            @Override
            public boolean onJsConfirm(WebView v, String url, String message, final JsResult result) {
                new AlertDialog.Builder(MainActivity.this)
                        .setMessage(message)
                        .setPositiveButton("Haan", new DialogInterface.OnClickListener() {
                            public void onClick(DialogInterface d, int w) { result.confirm(); }
                        })
                        .setNegativeButton("Nahi", new DialogInterface.OnClickListener() {
                            public void onClick(DialogInterface d, int w) { result.cancel(); }
                        })
                        .setCancelable(false)
                        .show();
                return true;
            }

            @Override
            public boolean onJsPrompt(WebView v, String url, String message, String defaultValue, final JsPromptResult result) {
                final EditText input = new EditText(MainActivity.this);
                input.setInputType(InputType.TYPE_CLASS_TEXT);
                input.setText(defaultValue == null ? "" : defaultValue);
                input.setSelection(input.getText().length());
                new AlertDialog.Builder(MainActivity.this)
                        .setMessage(message)
                        .setView(input)
                        .setPositiveButton("OK", new DialogInterface.OnClickListener() {
                            public void onClick(DialogInterface d, int w) { result.confirm(input.getText().toString()); }
                        })
                        .setNegativeButton("Cancel", new DialogInterface.OnClickListener() {
                            public void onClick(DialogInterface d, int w) { result.cancel(); }
                        })
                        .setCancelable(false)
                        .show();
                return true;
            }
        });

        web.addJavascriptInterface(new Bridge(), "VAgent");

        root.addView(web, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(root);

        web.loadUrl("file:///android_asset/index.html");

        tts = new TextToSpeech(this, new TextToSpeech.OnInitListener() {
            public void onInit(int status) {
                if (status == TextToSpeech.SUCCESS) {
                    ttsReady = true;
                    try { tts.setLanguage(new Locale("hi", "IN")); }
                    catch (Throwable t) {
                        try { tts.setLanguage(Locale.ENGLISH); } catch (Throwable ignored) {}
                    }
                }
            }
        });
    }

    private void toast(final String msg) {
        ui.post(new Runnable() {
            public void run() {
                Toast.makeText(MainActivity.this, msg, Toast.LENGTH_SHORT).show();
            }
        });
    }

    private boolean safeStart(Intent i) {
        try {
            startActivity(i);
            return true;
        } catch (Throwable t) {
            return false;
        }
    }

    private void onUi(Runnable r) {
        ui.post(r);
    }

    @Override
    protected void onActivityResult(int req, int res, Intent data) {
        if (req == REQ_VOICE) {
            String text = "";
            try {
                if (res == RESULT_OK && data != null) {
                    ArrayList<String> r = data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);
                    if (r != null && r.size() > 0) text = r.get(0);
                }
            } catch (Throwable ignored) {}
            final String out = text == null ? "" : text;
            onUi(new Runnable() {
                public void run() {
                    try {
                        web.evaluateJavascript("window.__vgVoice(" + JSONObject.quote(out) + ")", null);
                    } catch (Throwable ignored) {}
                }
            });
            return;
        }
        super.onActivityResult(req, res, data);
    }

    @Override
    public boolean onKeyDown(int keyCode, KeyEvent event) {
        if (keyCode == KeyEvent.KEYCODE_BACK && web != null && web.canGoBack()) {
            web.goBack();
            return true;
        }
        return super.onKeyDown(keyCode, event);
    }

    @Override
    protected void onDestroy() {
        try { if (tts != null) { tts.stop(); tts.shutdown(); } } catch (Throwable ignored) {}
        try { if (web != null) web.destroy(); } catch (Throwable ignored) {}
        super.onDestroy();
    }

    /* ------------------------------------------------------------------ */
    /* JS bridge                                                           */
    /* ------------------------------------------------------------------ */
    private class Bridge {

        @JavascriptInterface
        public String platform() { return "android"; }

        @JavascriptInterface
        public String version() { return "1.0"; }

        @JavascriptInterface
        public void toastMsg(final String m) { toast(m); }

        @JavascriptInterface
        public void openUrl(final String url) {
            onUi(new Runnable() {
                public void run() {
                    if (!safeStart(new Intent(Intent.ACTION_VIEW, Uri.parse(url)))) toast("Browser nahi khula");
                }
            });
        }

        @JavascriptInterface
        public void email(final String to, final String subject, final String body) {
            onUi(new Runnable() {
                public void run() {
                    try {
                        Intent i = new Intent(Intent.ACTION_SENDTO, Uri.parse("mailto:" + Uri.encode(to == null ? "" : to)));
                        i.putExtra(Intent.EXTRA_SUBJECT, subject == null ? "" : subject);
                        i.putExtra(Intent.EXTRA_TEXT, body == null ? "" : body);
                        if (!safeStart(i)) {
                            String u = "https://mail.google.com/mail/?view=cm&fs=1&to=" + Uri.encode(to == null ? "" : to)
                                    + "&su=" + Uri.encode(subject == null ? "" : subject)
                                    + "&body=" + Uri.encode(body == null ? "" : body);
                            if (!safeStart(new Intent(Intent.ACTION_VIEW, Uri.parse(u)))) toast("Gmail nahi mila");
                        }
                    } catch (Throwable t) { toast("Email app nahi khula"); }
                }
            });
        }

        @JavascriptInterface
        public void whatsapp(final String phone, final String text) {
            onUi(new Runnable() {
                public void run() {
                    String digits = (phone == null ? "" : phone).replaceAll("[^0-9]", "");
                    if (digits.length() == 10) digits = "91" + digits;
                    if (digits.length() == 0) { toast("Number nahi mila"); return; }
                    String url = "https://wa.me/" + digits + "?text=" + Uri.encode(text == null ? "" : text);
                    Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                    i.setPackage("com.whatsapp");
                    if (safeStart(i)) return;
                    i.setPackage(null);
                    if (safeStart(i)) return;
                    Intent w4b = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                    w4b.setPackage("com.whatsapp.w4b");
                    if (safeStart(w4b)) return;
                    if (!safeStart(new Intent(Intent.ACTION_VIEW, Uri.parse(url)))) toast("WhatsApp nahi mila");
                }
            });
        }

        @JavascriptInterface
        public void maps(final String place) {
            onUi(new Runnable() {
                public void run() {
                    String q = place == null ? "" : place;
                    Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse("google.navigation:q=" + Uri.encode(q) + "&mode=d"));
                    i.setPackage("com.google.android.apps.maps");
                    if (safeStart(i)) return;
                    i.setPackage(null);
                    if (safeStart(i)) return;
                    String u = "https://www.google.com/maps/dir/?api=1&destination=" + Uri.encode(q) + "&travelmode=driving";
                    if (!safeStart(new Intent(Intent.ACTION_VIEW, Uri.parse(u)))) toast("Maps nahi mila");
                }
            });
        }

        @JavascriptInterface
        public void dial(final String number) {
            onUi(new Runnable() {
                public void run() {
                    String n = (number == null ? "" : number).replaceAll("[^0-9+]", "");
                    if (!safeStart(new Intent(Intent.ACTION_DIAL, Uri.parse("tel:" + n)))) toast("Dialer nahi khula");
                }
            });
        }

        @JavascriptInterface
        public void sms(final String number, final String body) {
            onUi(new Runnable() {
                public void run() {
                    String n = (number == null ? "" : number).replaceAll("[^0-9+]", "");
                    Intent i = new Intent(Intent.ACTION_SENDTO, Uri.parse("smsto:" + n));
                    i.putExtra("sms_body", body == null ? "" : body);
                    if (!safeStart(i)) toast("Messages app nahi khula");
                }
            });
        }

        @JavascriptInterface
        public void reminder(final String title, final long whenMs) {
            onUi(new Runnable() {
                public void run() {
                    String t = title == null || title.length() == 0 ? "Reminder" : title;
                    try {
                        Intent i = new Intent(Intent.ACTION_INSERT);
                        i.setData(CalendarContract.Events.CONTENT_URI);
                        i.putExtra(CalendarContract.Events.TITLE, t);
                        i.putExtra(CalendarContract.EXTRA_EVENT_BEGIN_TIME, whenMs);
                        i.putExtra(CalendarContract.EXTRA_EVENT_END_TIME, whenMs + 30L * 60L * 1000L);
                        i.putExtra(CalendarContract.Events.HAS_ALARM, 1);
                        i.putExtra(CalendarContract.Events.DESCRIPTION, "VAgent reminder");
                        if (safeStart(i)) return;
                    } catch (Throwable ignored) {}
                    try {
                        Intent a = new Intent(AlarmClock.ACTION_SET_ALARM);
                        a.putExtra(AlarmClock.EXTRA_MESSAGE, t);
                        a.putExtra(AlarmClock.EXTRA_SKIP_UI, false);
                        if (!safeStart(a)) toast("Calendar aur alarm dono nahi khule");
                    } catch (Throwable t2) { toast("Reminder app nahi mila"); }
                }
            });
        }

        @JavascriptInterface
        public void speak(final String text) {
            if (!ttsReady || text == null || text.length() == 0) return;
            try { tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, "vagent"); } catch (Throwable ignored) {}
        }

        @JavascriptInterface
        public void startVoice() {
            onUi(new Runnable() {
                public void run() {
                    try {
                        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
                        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
                        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, "hi-IN");
                        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, "hi-IN");
                        i.putExtra(RecognizerIntent.EXTRA_PROMPT, "Bolo — kya karna hai?");
                        startActivityForResult(i, REQ_VOICE);
                    } catch (Throwable t) {
                        toast("Phone me voice input nahi mila");
                    }
                }
            });
        }

        @JavascriptInterface
        public String getPref(String key) {
            try {
                return getSharedPreferences("vagent", MODE_PRIVATE).getString(key, "");
            } catch (Throwable t) { return ""; }
        }

        @JavascriptInterface
        public void setPref(String key, String value) {
            try {
                getSharedPreferences("vagent", MODE_PRIVATE).edit().putString(key, value).apply();
            } catch (Throwable ignored) {}
        }

        @JavascriptInterface
        public void copyText(final String t) {
            try {
                ClipboardManager cm = (ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                cm.setPrimaryClip(ClipData.newPlainText("VAgent", t == null ? "" : t));
                toast("Copy ho gaya");
            } catch (Throwable ignored) {}
        }

        @JavascriptInterface
        public String postJson(String url, String body, String header, String value) {
            HttpURLConnection c = null;
            try {
                c = (HttpURLConnection) new URL(url).openConnection();
                c.setRequestMethod("POST");
                c.setConnectTimeout(20000);
                c.setReadTimeout(60000);
                c.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                if (header != null && value != null && value.length() > 0) c.setRequestProperty(header, value);
                c.setDoOutput(true);
                OutputStream os = c.getOutputStream();
                os.write(body.getBytes("UTF-8"));
                os.flush();
                os.close();
                int status = c.getResponseCode();
                InputStream is = status >= 400 ? c.getErrorStream() : c.getInputStream();
                String resp = readAll(is);
                JSONObject out = new JSONObject();
                out.put("status", status);
                out.put("body", resp);
                return out.toString();
            } catch (Throwable t) {
                try {
                    JSONObject out = new JSONObject();
                    out.put("status", 0);
                    out.put("body", String.valueOf(t.getMessage()));
                    return out.toString();
                } catch (Throwable e) { return "{\"status\":0,\"body\":\"network error\"}"; }
            } finally {
                if (c != null) c.disconnect();
            }
        }

        private String readAll(InputStream is) throws Exception {
            if (is == null) return "";
            ByteArrayOutputStream bo = new ByteArrayOutputStream();
            byte[] buf = new byte[8192];
            int n;
            while ((n = is.read(buf)) > 0) bo.write(buf, 0, n);
            is.close();
            return new String(bo.toByteArray(), "UTF-8");
        }
    }
}
