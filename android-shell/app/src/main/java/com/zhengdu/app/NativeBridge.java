package com.zhengdu.app;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ShortcutInfo;
import android.content.pm.ShortcutManager;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.drawable.Icon;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.widget.Toast;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

import org.json.JSONObject;

public class NativeBridge {
    private static final String MESSAGE_CHANNEL_ID = "zhengdu_messages";
    private static final String MESSAGE_CHANNEL_NAME = "争渡消息通知";

    private final MainActivity activity;
    private final WebView webView;
    private File pendingTextTempFile = null;
    private OutputStream pendingTextFile = null;
    private String pendingTextFileName = "zhengdu-backup.json";
    private String pendingTextFileMime = "application/json";
    private boolean pendingTextFileActive = false;

    NativeBridge(MainActivity activity, WebView webView) {
        this.activity = activity;
        this.webView = webView;
    }

    @JavascriptInterface
    public boolean isNativeApp() {
        return true;
    }

    @JavascriptInterface
    public String getAppVersion() {
        return "Zhengdu3.0.2";
    }

    @JavascriptInterface
    public boolean hasNotificationPermission() {
        if (Build.VERSION.SDK_INT < 33) return true;
        return activity.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
                == PackageManager.PERMISSION_GRANTED;
    }

    @JavascriptInterface
    public void requestAppPermissions() {
        activity.runOnUiThread(activity::requestAppPermissions);
    }

    @JavascriptInterface
    public void requestIgnoreBatteryOptimizations() {
        activity.runOnUiThread(activity::requestIgnoreBatteryOptimizations);
    }

    @JavascriptInterface
    public void setKeepAlive(boolean enabled) {
        Intent intent = new Intent(activity, KeepAliveService.class);
        if (enabled) {
            if (Build.VERSION.SDK_INT >= 26) activity.startForegroundService(intent);
            else activity.startService(intent);
        } else {
            activity.stopService(intent);
        }
    }

    @JavascriptInterface
    public void requestJson(String requestId, String url, String headersJson, String body) {
        new Thread(() -> {
            int status = -1;
            String responseText = "";
            HttpURLConnection connection = null;
            try {
                connection = (HttpURLConnection) new URL(url).openConnection();
                connection.setConnectTimeout(30000);
                connection.setReadTimeout(45000);
                boolean hasBody = body != null && !body.isEmpty() && !"null".equals(body);
                connection.setRequestMethod(hasBody ? "POST" : "GET");
                connection.setDoInput(true);
                connection.setRequestProperty("Accept", "application/json");
                JSONObject headers = new JSONObject(headersJson == null ? "{}" : headersJson);
                java.util.Iterator<String> keys = headers.keys();
                while (keys.hasNext()) {
                    String key = keys.next();
                    connection.setRequestProperty(key, headers.optString(key));
                }
                if (hasBody) {
                    connection.setDoOutput(true);
                    try (OutputStream output = connection.getOutputStream()) {
                        output.write(String.valueOf(body).getBytes(StandardCharsets.UTF_8));
                        output.flush();
                    }
                }
                status = connection.getResponseCode();
                InputStream input = status >= 400 ? connection.getErrorStream() : connection.getInputStream();
                if (input != null) {
                    try (InputStream stream = input; ByteArrayOutputStream output = new ByteArrayOutputStream()) {
                        byte[] buffer = new byte[8192];
                        int read;
                        while ((read = stream.read(buffer)) != -1) {
                            output.write(buffer, 0, read);
                            if (output.size() > 2 * 1024 * 1024) break;
                        }
                        responseText = output.toString(StandardCharsets.UTF_8.name());
                    }
                }
            } catch (Exception error) {
                try {
                    responseText = new JSONObject().put("error", new JSONObject().put("message", error.getMessage())).toString();
                } catch (Exception ignored) {
                    responseText = "{\"error\":{\"message\":\"AI 网络请求失败\"}}";
                }
            } finally {
                if (connection != null) connection.disconnect();
            }
            final int responseStatus = status;
            final String responseBody = responseText;
            String callback = "window.__zhengduNativeJsonResponse&&window.__zhengduNativeJsonResponse("
                    + JSONObject.quote(requestId) + "," + responseStatus + "," + JSONObject.quote(responseBody) + ")";
            webView.post(() -> webView.evaluateJavascript(callback, null));
        }, "ZhengduAIRequest").start();
    }
    @JavascriptInterface
    public void showNotification(String title, String body) {
        showMessageNotification(title, body);
    }

    @JavascriptInterface
    public synchronized boolean beginTextFile(String filename, String mimeType) {
        closeTextFile();
        try {
            pendingTextTempFile = File.createTempFile("zhengdu-export-", ".json", activity.getCacheDir());
            pendingTextFile = new FileOutputStream(pendingTextTempFile);
            pendingTextFileName = sanitizeFilename(filename);
            pendingTextFileMime = mimeType == null || mimeType.trim().isEmpty() ? "application/json" : mimeType.trim();
            pendingTextFileActive = true;
            return true;
        } catch (Exception error) {
            closeTextFile();
            return false;
        }
    }

    @JavascriptInterface
    public synchronized boolean appendTextFileChunk(String chunk) {
        if (!pendingTextFileActive) return false;
        try {
            pendingTextFile.write(Base64.decode(chunk == null ? "" : chunk, Base64.DEFAULT));
            return true;
        } catch (Exception error) {
            closeTextFile();
            return false;
        }
    }

    @JavascriptInterface
    public synchronized boolean finishTextFile() {
        if (!pendingTextFileActive) return false;
        pendingTextFileActive = false;
        String filename = pendingTextFileName;
        String mimeType = pendingTextFileMime;
        File tempFile = pendingTextTempFile;
        try {
            if (pendingTextFile != null) pendingTextFile.close();
        } catch (Exception ignored) {
        }
        pendingTextFile = null;
        pendingTextTempFile = null;
        if (tempFile == null || !tempFile.exists()) return false;
        activity.runOnUiThread(() -> activity.openExportFileDialog(filename, mimeType, tempFile));
        return true;
    }

    @JavascriptInterface
    public synchronized void cancelTextFile() {
        closeTextFile();
    }

    private synchronized void closeTextFile() {
        pendingTextFileActive = false;
        if (pendingTextFile != null) {
            try {
                pendingTextFile.close();
            } catch (Exception ignored) {
            }
        }
        pendingTextFile = null;
        if (pendingTextTempFile != null) pendingTextTempFile.delete();
        pendingTextTempFile = null;
    }

    @JavascriptInterface
    public boolean saveTextFile(String filename, String mimeType, String content) {
        String safeName = sanitizeFilename(filename);
        activity.runOnUiThread(() -> activity.openExportFileDialog(safeName, mimeType, content));
        return true;
    }

    @JavascriptInterface
    public boolean createLauncherShortcut(String dataUrl, String label) {
        if (Build.VERSION.SDK_INT < 26 || dataUrl == null) return false;
        try {
            String base64 = dataUrl;
            int comma = base64.indexOf(',');
            if (comma >= 0) base64 = base64.substring(comma + 1);
            byte[] bytes = Base64.decode(base64, Base64.DEFAULT);
            Bitmap source = BitmapFactory.decodeByteArray(bytes, 0, bytes.length);
            if (source == null) return false;
            int maxSide = 256;
            float scale = Math.min(1f, maxSide / (float) Math.max(source.getWidth(), source.getHeight()));
            int width = Math.max(1, Math.round(source.getWidth() * scale));
            int height = Math.max(1, Math.round(source.getHeight() * scale));
            Bitmap bitmap = scale == 1f ? source : Bitmap.createScaledBitmap(source, width, height, true);

            ShortcutManager manager = (ShortcutManager) activity.getSystemService(Context.SHORTCUT_SERVICE);
            if (manager == null || !manager.isRequestPinShortcutSupported()) return false;
            String safeLabel = label == null || label.trim().isEmpty() ? "争渡" : label.trim();
            String id = "zhengdu-custom-icon-" + System.currentTimeMillis();
            Intent launchIntent = new Intent(activity, MainActivity.class);
            launchIntent.setAction(Intent.ACTION_VIEW);
            launchIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            ShortcutInfo shortcut = new ShortcutInfo.Builder(activity, id)
                    .setShortLabel(safeLabel)
                    .setLongLabel(safeLabel)
                    .setIcon(Icon.createWithBitmap(bitmap))
                    .setIntent(launchIntent)
                    .build();
            activity.runOnUiThread(() -> {
                boolean requested = manager.requestPinShortcut(shortcut, null);
                toast(requested ? "请按桌面提示添加自定义图标" : "桌面快捷方式请求失败");
            });
            return true;
        } catch (Exception error) {
            toast("创建自定义桌面图标失败");
            return false;
        }
    }

    private void showMessageNotification(String title, String body) {
        try {
            NotificationManager manager = (NotificationManager) activity.getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager == null) return;
            if (Build.VERSION.SDK_INT >= 26) {
                NotificationChannel channel = new NotificationChannel(
                        MESSAGE_CHANNEL_ID,
                        MESSAGE_CHANNEL_NAME,
                        NotificationManager.IMPORTANCE_DEFAULT
                );
                channel.setDescription("聊天、信箱、朋友圈与番茄钟提醒");
                manager.createNotificationChannel(channel);
            }
            Intent openIntent = new Intent(activity, MainActivity.class);
            openIntent.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            int pendingFlags = PendingIntent.FLAG_UPDATE_CURRENT;
            if (Build.VERSION.SDK_INT >= 23) pendingFlags |= PendingIntent.FLAG_IMMUTABLE;
            PendingIntent pendingIntent = PendingIntent.getActivity(activity, 9001, openIntent, pendingFlags);
            Notification.Builder builder = Build.VERSION.SDK_INT >= 26
                    ? new Notification.Builder(activity, MESSAGE_CHANNEL_ID)
                    : new Notification.Builder(activity);
            builder.setSmallIcon(R.drawable.ic_notification)
                    .setContentTitle(title == null ? "争渡" : title)
                    .setContentText(body == null ? "" : body)
                    .setStyle(new Notification.BigTextStyle().bigText(body == null ? "" : body))
                    .setAutoCancel(true)
                    .setContentIntent(pendingIntent)
                    .setShowWhen(true);
            manager.notify((int) (System.currentTimeMillis() & 0x7fffffff), builder.build());
        } catch (Exception ignored) {
        }
    }

    private String sanitizeFilename(String filename) {
        String name = filename == null ? "zhengdu-backup.json" : filename.trim();
        name = name.replaceAll("[\\\\/:*?\"<>|]", "-");
        return name.isEmpty() ? "zhengdu-backup.json" : name;
    }

    private void toast(String message) {
        activity.runOnUiThread(() -> Toast.makeText(activity, message, Toast.LENGTH_SHORT).show());
    }
}