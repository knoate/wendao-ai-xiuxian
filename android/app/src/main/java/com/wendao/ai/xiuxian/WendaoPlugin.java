package com.wendao.ai.xiuxian;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.ConnectException;
import java.net.HttpURLConnection;
import java.net.MalformedURLException;
import java.net.ProtocolException;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.net.UnknownHostException;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.Key;
import java.security.KeyStore;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.RejectedExecutionException;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import javax.net.ssl.SSLException;

@CapacitorPlugin(name = "Wendao")
public class WendaoPlugin extends Plugin {
    private static final int DEFAULT_TIMEOUT_MS = 30000;
    private static final int MAX_ERROR_RESPONSE_CHARS = 500;
    private static final int MAX_ERROR_RESPONSE_BYTES = 4096;
    private static final int GCM_IV_LENGTH = 12;
    private static final String KEY_ALIAS = "wendao_ai_xiuxian_data_key";
    private static final String UPDATE_DIRECTORY = "wendao-updates";

    private final ExecutorService networkExecutor = Executors.newCachedThreadPool();
    private final ConcurrentHashMap<String, ChatRequest> activeChats = new ConcurrentHashMap<>();
    private final Object keyStoreLock = new Object();

    @PluginMethod
    public void request(PluginCall call) {
        final URL url;
        try {
            url = parseHttpUrl(call.getString("url"));
        } catch (MalformedURLException e) {
            call.reject("请求地址无效，仅支持 http/https");
            return;
        }

        String requestedMethod = call.getString("method", "GET");
        final String method = requestedMethod == null ? "GET" : requestedMethod.trim().toUpperCase(Locale.ROOT);
        if (!method.matches("[A-Z]+")) {
            call.reject("请求方法无效");
            return;
        }

        final String body = call.getString("body");
        final String responseType = call.getString("responseType", "text");
        if (!"text".equals(responseType) && !"base64".equals(responseType)) {
            call.reject("responseType 仅支持 text 或 base64");
            return;
        }

        final int timeoutMs = call.getInt("timeoutMs", DEFAULT_TIMEOUT_MS);
        if (timeoutMs <= 0) {
            call.reject("timeoutMs 必须是正整数");
            return;
        }

        final Map<String, String> headers;
        try {
            headers = readRequestHeaders(call.getObject("headers", new JSObject()));
        } catch (IllegalArgumentException e) {
            call.reject(e.getMessage());
            return;
        }

        try {
            networkExecutor.execute(() -> performRequest(call, url, method, headers, body, responseType, timeoutMs));
        } catch (RejectedExecutionException e) {
            call.reject("网络请求服务已停止");
        }
    }

    private void performRequest(
        PluginCall call,
        URL url,
        String method,
        Map<String, String> headers,
        String body,
        String responseType,
        int timeoutMs
    ) {
        HttpURLConnection connection = null;
        try {
            connection = (HttpURLConnection) url.openConnection();
            connection.setRequestMethod(method);
            connection.setConnectTimeout(timeoutMs);
            connection.setReadTimeout(timeoutMs);
            connection.setUseCaches(false);
            connection.setInstanceFollowRedirects(true);
            for (Map.Entry<String, String> header : headers.entrySet()) {
                connection.setRequestProperty(header.getKey(), header.getValue());
            }

            if (body != null && !body.isEmpty()) {
                byte[] bodyBytes = body.getBytes(StandardCharsets.UTF_8);
                connection.setDoOutput(true);
                connection.setFixedLengthStreamingMode(bodyBytes.length);
                try (OutputStream output = connection.getOutputStream()) {
                    output.write(bodyBytes);
                }
            }

            int status = connection.getResponseCode();
            JSObject result = new JSObject();
            result.put("status", status);
            result.put("headers", responseHeaders(connection));

            InputStream responseStream = status >= 400 ? connection.getErrorStream() : connection.getInputStream();
            byte[] responseBytes = readAllBytes(responseStream);
            if ("base64".equals(responseType)) {
                result.put("data", Base64.encodeToString(responseBytes, Base64.NO_WRAP));
                result.put("mime", mimeType(connection.getContentType()));
            } else {
                result.put("body", new String(responseBytes, StandardCharsets.UTF_8));
            }
            call.resolve(result);
        } catch (Exception e) {
            call.reject("网络请求失败：" + readableNetworkError(e, "网络连接异常"));
        } finally {
            if (connection != null) {
                connection.disconnect();
            }
        }
    }

    @PluginMethod
    public void chat(PluginCall call) {
        String reqId = call.getString("reqId");
        String baseURL = call.getString("baseURL");
        String apiKey = call.getString("apiKey");
        String model = call.getString("model");
        JSArray messages = call.getArray("messages");

        if (reqId == null || reqId.trim().isEmpty()) {
            call.resolve(errorResult("reqId 不能为空"));
            return;
        }
        reqId = reqId.trim();
        if (apiKey == null || apiKey.trim().isEmpty()) {
            call.resolve(errorResult("API Key 不能为空"));
            return;
        }
        apiKey = apiKey.trim();
        if (containsLineBreak(apiKey)) {
            call.resolve(errorResult("API Key 格式无效"));
            return;
        }
        if (model == null || model.trim().isEmpty()) {
            call.resolve(errorResult("模型名称不能为空"));
            return;
        }
        model = model.trim();
        if (messages == null) {
            call.resolve(errorResult("messages 必须是数组"));
            return;
        }
        if (baseURL == null || baseURL.trim().isEmpty()) {
            call.resolve(errorResult("模型接口地址不能为空"));
            return;
        }

        String endpoint = baseURL.trim();
        while (endpoint.endsWith("/")) {
            endpoint = endpoint.substring(0, endpoint.length() - 1);
        }
        if (!endpoint.endsWith("/chat/completions")) {
            endpoint += "/chat/completions";
        }

        final URL url;
        try {
            url = parseHttpUrl(endpoint);
        } catch (MalformedURLException e) {
            call.resolve(errorResult("模型接口地址无效，仅支持 http/https"));
            return;
        }

        double temperature = call.getDouble("temperature", 0.7);
        double topP = call.getDouble("topP", 1.0);
        int maxTokens = call.getInt("maxTokens", 2048);
        if (!Double.isFinite(temperature) || temperature < 0 || temperature > 2) {
            call.resolve(errorResult("temperature 必须在 0 到 2 之间"));
            return;
        }
        if (!Double.isFinite(topP) || topP <= 0 || topP > 1) {
            call.resolve(errorResult("topP 必须大于 0 且不超过 1"));
            return;
        }
        if (maxTokens <= 0) {
            call.resolve(errorResult("maxTokens 必须是正整数"));
            return;
        }

        final String payloadWithOptions;
        final String payloadWithoutOptions;
        try {
            JSONObject payload = new JSONObject();
            payload.put("model", model);
            payload.put("messages", messages);
            payload.put("temperature", temperature);
            payload.put("top_p", topP);
            payload.put("max_tokens", maxTokens);
            payload.put("stream", true);
            payload.put("stream_options", new JSONObject().put("include_usage", true));
            payloadWithOptions = payload.toString();
            payload.remove("stream_options");
            payloadWithoutOptions = payload.toString();
        } catch (JSONException e) {
            call.resolve(errorResult("聊天请求参数格式无效"));
            return;
        }

        ChatRequest chatRequest = new ChatRequest();
        ChatRequest existing = activeChats.putIfAbsent(reqId, chatRequest);
        if (existing != null) {
            call.resolve(errorResult("相同 reqId 的聊天请求正在进行"));
            return;
        }

        final String authorizationKey = apiKey;
        final String requestId = reqId;
        try {
            networkExecutor.execute(() -> runChat(
                call,
                chatRequest,
                requestId,
                url,
                authorizationKey,
                payloadWithOptions,
                payloadWithoutOptions
            ));
        } catch (RejectedExecutionException e) {
            activeChats.remove(reqId, chatRequest);
            call.resolve(errorResult("聊天请求服务已停止"));
        }
    }

    private void runChat(
        PluginCall call,
        ChatRequest chatRequest,
        String reqId,
        URL url,
        String apiKey,
        String payloadWithOptions,
        String payloadWithoutOptions
    ) {
        try {
            JSObject result = performChat(
                chatRequest,
                reqId,
                url,
                apiKey,
                payloadWithOptions,
                payloadWithoutOptions
            );
            call.resolve(chatRequest.aborted ? abortedResult() : result);
        } catch (ChatAbortedException e) {
            call.resolve(abortedResult());
        } catch (JSONException e) {
            call.resolve(chatRequest.aborted ? abortedResult() : errorResult("模型响应格式不正确"));
        } catch (Exception e) {
            call.resolve(chatRequest.aborted
                ? abortedResult()
                : errorResult("模型请求失败：" + readableNetworkError(e, "网络连接异常")));
        } finally {
            chatRequest.disconnect();
            activeChats.remove(reqId, chatRequest);
        }
    }

    private JSObject performChat(
        ChatRequest chatRequest,
        String reqId,
        URL url,
        String apiKey,
        String payloadWithOptions,
        String payloadWithoutOptions
    ) throws Exception {
        HttpURLConnection connection = openChatConnection(
            url,
            apiKey,
            payloadWithOptions.getBytes(StandardCharsets.UTF_8),
            chatRequest
        );
        int status = connection.getResponseCode();

        if (status == HttpURLConnection.HTTP_BAD_REQUEST) {
            connection.disconnect();
            ensureChatActive(chatRequest);
            connection = openChatConnection(
                url,
                apiKey,
                payloadWithoutOptions.getBytes(StandardCharsets.UTF_8),
                chatRequest
            );
            status = connection.getResponseCode();
        }

        if (status < 200 || status >= 300) {
            return errorResult("模型接口返回 " + status + "：" + readErrorResponse(connection));
        }

        String contentType = connection.getContentType();
        if (contentType != null && contentType.toLowerCase(Locale.ROOT).contains("application/json")) {
            return readJsonChatResponse(connection, chatRequest, reqId);
        }
        return readSseChatResponse(connection, chatRequest, reqId);
    }

    private HttpURLConnection openChatConnection(
        URL url,
        String apiKey,
        byte[] payload,
        ChatRequest chatRequest
    ) throws Exception {
        ensureChatActive(chatRequest);
        HttpURLConnection connection = (HttpURLConnection) url.openConnection();
        chatRequest.attach(connection);
        ensureChatActive(chatRequest);
        connection.setRequestMethod("POST");
        connection.setConnectTimeout(DEFAULT_TIMEOUT_MS);
        connection.setReadTimeout(0);
        connection.setUseCaches(false);
        connection.setDoOutput(true);
        connection.setRequestProperty("Content-Type", "application/json; charset=utf-8");
        connection.setRequestProperty("Accept", "text/event-stream, application/json");
        connection.setRequestProperty("Authorization", "Bearer " + apiKey);
        connection.setFixedLengthStreamingMode(payload.length);
        try (OutputStream output = connection.getOutputStream()) {
            output.write(payload);
        }
        return connection;
    }

    private JSObject readJsonChatResponse(
        HttpURLConnection connection,
        ChatRequest chatRequest,
        String reqId
    ) throws Exception {
        String response = new String(readAllBytes(connection.getInputStream()), StandardCharsets.UTF_8);
        ensureChatActive(chatRequest);
        JSONObject json = new JSONObject(response);
        String text = extractContent(json);
        StringBuilder completeText = new StringBuilder();
        if (text != null && !text.isEmpty()) {
            completeText.append(text);
            emitDelta(reqId, text, chatRequest);
        }
        return successResult(completeText.toString(), parseUsage(json));
    }

    private JSObject readSseChatResponse(
        HttpURLConnection connection,
        ChatRequest chatRequest,
        String reqId
    ) throws Exception {
        StringBuilder completeText = new StringBuilder();
        JSObject usage = null;
        InputStream input = connection.getInputStream();
        if (input == null) {
            return successResult("", null);
        }

        try (BufferedReader reader = new BufferedReader(new InputStreamReader(input, StandardCharsets.UTF_8))) {
            String line;
            while ((line = reader.readLine()) != null) {
                ensureChatActive(chatRequest);
                if (!line.startsWith("data:")) {
                    continue;
                }
                String data = line.substring(5).trim();
                if (data.isEmpty()) {
                    continue;
                }
                if ("[DONE]".equals(data)) {
                    break;
                }

                final JSONObject event;
                try {
                    event = new JSONObject(data);
                } catch (JSONException e) {
                    continue;
                }
                JSObject eventUsage = parseUsage(event);
                if (eventUsage != null) {
                    usage = eventUsage;
                }
                String delta = extractContent(event);
                if (delta != null && !delta.isEmpty()) {
                    completeText.append(delta);
                    emitDelta(reqId, delta, chatRequest);
                }
            }
        }
        ensureChatActive(chatRequest);
        return successResult(completeText.toString(), usage);
    }

    private String extractContent(JSONObject response) {
        JSONArray choices = response.optJSONArray("choices");
        if (choices == null || choices.length() == 0) {
            return null;
        }
        JSONObject choice = choices.optJSONObject(0);
        if (choice == null) {
            return null;
        }
        String content = contentFrom(choice.optJSONObject("delta"));
        if (content == null) {
            content = contentFrom(choice.optJSONObject("message"));
        }
        return content;
    }

    private String contentFrom(JSONObject container) {
        if (container == null) {
            return null;
        }
        Object content = container.opt("content");
        return content instanceof String ? (String) content : null;
    }

    private JSObject parseUsage(JSONObject response) {
        JSONObject usage = response.optJSONObject("usage");
        if (usage == null) {
            return null;
        }
        JSObject result = new JSObject();
        result.put("promptTokens", usage.optInt("prompt_tokens", 0));
        result.put("completionTokens", usage.optInt("completion_tokens", 0));
        result.put("totalTokens", usage.optInt("total_tokens", 0));
        return result;
    }

    private void emitDelta(String reqId, String text, ChatRequest chatRequest) throws ChatAbortedException {
        ensureChatActive(chatRequest);
        JSObject event = new JSObject();
        event.put("reqId", reqId);
        event.put("text", text);
        notifyListeners("llmDelta", event);
    }

    private void ensureChatActive(ChatRequest chatRequest) throws ChatAbortedException {
        if (chatRequest.aborted || Thread.currentThread().isInterrupted()) {
            throw new ChatAbortedException();
        }
    }

    @PluginMethod
    public void abortChat(PluginCall call) {
        String reqId = call.getString("reqId");
        if (reqId != null) {
            ChatRequest chatRequest = activeChats.get(reqId.trim());
            if (chatRequest != null) {
                chatRequest.abort();
            }
        }
        JSObject result = new JSObject();
        result.put("ok", true);
        call.resolve(result);
    }

    @PluginMethod
    public void encrypt(PluginCall call) {
        String value = call.getString("value");
        JSObject result = new JSObject();
        if (value == null) {
            result.put("value", "");
            call.resolve(result);
            return;
        }

        synchronized (keyStoreLock) {
            try {
                Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
                cipher.init(Cipher.ENCRYPT_MODE, getOrCreateSecretKey());
                byte[] iv = cipher.getIV();
                byte[] ciphertext = cipher.doFinal(value.getBytes(StandardCharsets.UTF_8));
                byte[] combined = ByteBuffer.allocate(iv.length + ciphertext.length).put(iv).put(ciphertext).array();
                result.put("value", "safe:" + Base64.encodeToString(combined, Base64.NO_WRAP));
            } catch (Exception e) {
                result.put("value", "");
            }
        }
        call.resolve(result);
    }

    @PluginMethod
    public void decrypt(PluginCall call) {
        String value = call.getString("value");
        JSObject result = new JSObject();
        result.put("value", "");
        if (value == null) {
            call.resolve(result);
            return;
        }

        synchronized (keyStoreLock) {
            try {
                if (value.startsWith("plain:")) {
                    byte[] decoded = Base64.decode(value.substring(6), Base64.DEFAULT);
                    result.put("value", new String(decoded, StandardCharsets.UTF_8));
                } else if (value.startsWith("safe:")) {
                    byte[] combined = Base64.decode(value.substring(5), Base64.DEFAULT);
                    if (combined.length < GCM_IV_LENGTH + 16) {
                        throw new IllegalArgumentException("Invalid ciphertext");
                    }
                    byte[] iv = new byte[GCM_IV_LENGTH];
                    byte[] ciphertext = new byte[combined.length - GCM_IV_LENGTH];
                    System.arraycopy(combined, 0, iv, 0, GCM_IV_LENGTH);
                    System.arraycopy(combined, GCM_IV_LENGTH, ciphertext, 0, ciphertext.length);
                    Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
                    cipher.init(Cipher.DECRYPT_MODE, getOrCreateSecretKey(), new GCMParameterSpec(128, iv));
                    result.put("value", new String(cipher.doFinal(ciphertext), StandardCharsets.UTF_8));
                }
            } catch (Exception e) {
                result.put("value", "");
            }
        }
        call.resolve(result);
    }

    private SecretKey getOrCreateSecretKey() throws Exception {
        KeyStore keyStore = KeyStore.getInstance("AndroidKeyStore");
        keyStore.load(null);
        Key existingKey = keyStore.getKey(KEY_ALIAS, null);
        if (existingKey instanceof SecretKey) {
            return (SecretKey) existingKey;
        }

        KeyGenerator keyGenerator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        KeyGenParameterSpec specification = new KeyGenParameterSpec.Builder(
            KEY_ALIAS,
            KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT
        )
            .setKeySize(256)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setRandomizedEncryptionRequired(true)
            .build();
        keyGenerator.init(specification);
        return keyGenerator.generateKey();
    }

    @PluginMethod
    public void appInfo(PluginCall call) {
        PackageManager packageManager = getContext().getPackageManager();
        String version = "";
        try {
            PackageInfo packageInfo = packageManager.getPackageInfo(getContext().getPackageName(), 0);
            if (packageInfo.versionName != null) {
                version = packageInfo.versionName;
            }
        } catch (PackageManager.NameNotFoundException ignored) {
        }

        CharSequence label = getContext().getApplicationInfo().loadLabel(packageManager);
        JSObject result = new JSObject();
        result.put("version", version);
        result.put("name", label == null ? getContext().getPackageName() : label.toString());
        result.put("dataPath", new File(getContext().getFilesDir(), "wendao-data").getAbsolutePath());
        result.put("encryption", true);
        result.put("platform", "android");
        call.resolve(result);
    }

    @PluginMethod
    public void openUrl(PluginCall call) {
        final URL parsedUrl;
        try {
            parsedUrl = parseHttpUrl(call.getString("url"));
        } catch (MalformedURLException e) {
            call.resolve(errorResult("链接无效，仅支持 http/https"));
            return;
        }

        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(parsedUrl.toString()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            JSObject result = new JSObject();
            result.put("ok", true);
            call.resolve(result);
        } catch (ActivityNotFoundException e) {
            call.resolve(errorResult("未找到可打开该链接的应用"));
        } catch (Exception e) {
            call.resolve(errorResult("无法打开链接"));
        }
    }

    @PluginMethod
    public void downloadApk(PluginCall call) {
        final URL url;
        try {
            url = parseHttpUrl(call.getString("url"));
        } catch (MalformedURLException e) {
            call.resolve(errorResult("下载地址无效，仅支持 http/https"));
            return;
        }
        String path = url.getPath();
        if (path == null || !path.toLowerCase(Locale.ROOT).endsWith(".apk")) {
            call.resolve(errorResult("下载地址必须以 .apk 结尾"));
            return;
        }

        String version = call.getString("version");
        if (version == null || version.trim().isEmpty()) {
            call.resolve(errorResult("版本号不能为空"));
            return;
        }
        final String safeVersion = safeVersion(version);
        try {
            networkExecutor.execute(() -> performDownload(call, url, safeVersion));
        } catch (RejectedExecutionException e) {
            call.resolve(errorResult("下载服务已停止"));
        }
    }

    private void performDownload(PluginCall call, URL url, String version) {
        HttpURLConnection connection = null;
        File temporaryFile = null;
        try {
            File updateDirectory = getUpdateDirectory();
            if ((!updateDirectory.exists() && !updateDirectory.mkdirs()) || !updateDirectory.isDirectory()) {
                call.resolve(errorResult("无法创建应用更新目录"));
                return;
            }

            File targetFile = new File(updateDirectory, "wendao-ai-xiuxian-" + version + ".apk");
            temporaryFile = new File(
                updateDirectory,
                targetFile.getName() + "." + System.nanoTime() + ".download"
            );

            connection = (HttpURLConnection) url.openConnection();
            connection.setRequestMethod("GET");
            connection.setConnectTimeout(DEFAULT_TIMEOUT_MS);
            connection.setReadTimeout(DEFAULT_TIMEOUT_MS);
            connection.setInstanceFollowRedirects(true);
            connection.setUseCaches(false);
            int status = connection.getResponseCode();
            if (status < 200 || status >= 300) {
                call.resolve(errorResult("下载安装包失败：HTTP " + status));
                return;
            }

            try (
                InputStream input = connection.getInputStream();
                FileOutputStream output = new FileOutputStream(temporaryFile)
            ) {
                byte[] buffer = new byte[8192];
                int count;
                while ((count = input.read(buffer)) != -1) {
                    output.write(buffer, 0, count);
                }
                output.flush();
            }

            if (targetFile.exists() && !targetFile.delete()) {
                call.resolve(errorResult("无法替换已有的安装包"));
                return;
            }
            if (!temporaryFile.renameTo(targetFile)) {
                call.resolve(errorResult("无法保存安装包"));
                return;
            }

            JSObject result = new JSObject();
            result.put("ok", true);
            result.put("filePath", targetFile.getCanonicalPath());
            call.resolve(result);
        } catch (Exception e) {
            call.resolve(errorResult("下载安装包失败：" + readableNetworkError(e, "网络或文件读写异常")));
        } finally {
            if (connection != null) {
                connection.disconnect();
            }
            if (temporaryFile != null && temporaryFile.exists()) {
                temporaryFile.delete();
            }
        }
    }

    @PluginMethod
    public void installApk(PluginCall call) {
        final File apkFile;
        try {
            String filePath = call.getString("filePath");
            if (filePath == null || filePath.trim().isEmpty()) {
                call.resolve(errorResult("安装包路径不能为空"));
                return;
            }
            File updateDirectory = getUpdateDirectory().getCanonicalFile();
            apkFile = new File(filePath).getCanonicalFile();
            if (
                !updateDirectory.equals(apkFile.getParentFile())
                || !apkFile.getName().toLowerCase(Locale.ROOT).endsWith(".apk")
                || !apkFile.isFile()
            ) {
                call.resolve(errorResult("仅允许安装应用更新目录中的 APK 文件"));
                return;
            }
        } catch (Exception e) {
            call.resolve(errorResult("安装包路径无效"));
            return;
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !getContext().getPackageManager().canRequestPackageInstalls()) {
            try {
                Intent permissionIntent = new Intent(
                    Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + getContext().getPackageName())
                );
                permissionIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(permissionIntent);
                JSObject result = errorResult("请允许安装未知应用后重试");
                result.put("needsPermission", true);
                call.resolve(result);
            } catch (Exception e) {
                call.resolve(errorResult("无法打开未知应用安装设置"));
            }
            return;
        }

        try {
            String authority = getContext().getPackageName() + ".fileprovider";
            Uri contentUri = FileProvider.getUriForFile(getContext(), authority, apkFile);
            Intent installIntent = new Intent(Intent.ACTION_VIEW);
            installIntent.setDataAndType(contentUri, "application/vnd.android.package-archive");
            installIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(installIntent);
            JSObject result = new JSObject();
            result.put("ok", true);
            call.resolve(result);
        } catch (ActivityNotFoundException e) {
            call.resolve(errorResult("未找到可用的安装程序"));
        } catch (Exception e) {
            call.resolve(errorResult("无法启动安装程序"));
        }
    }

    @Override
    protected void handleOnDestroy() {
        for (ChatRequest chatRequest : activeChats.values()) {
            chatRequest.abort();
        }
        activeChats.clear();
        networkExecutor.shutdownNow();
    }

    private Map<String, String> readRequestHeaders(JSObject headers) {
        Map<String, String> result = new LinkedHashMap<>();
        Iterator<String> keys = headers.keys();
        while (keys.hasNext()) {
            String name = keys.next();
            Object rawValue = headers.opt(name);
            if (rawValue == null || rawValue == JSONObject.NULL) {
                continue;
            }
            String value = String.valueOf(rawValue);
            if (name.trim().isEmpty() || containsLineBreak(name) || containsLineBreak(value)) {
                throw new IllegalArgumentException("请求头格式无效");
            }
            result.put(name, value);
        }
        return result;
    }

    private JSObject responseHeaders(HttpURLConnection connection) {
        JSObject result = new JSObject();
        Map<String, List<String>> headers = connection.getHeaderFields();
        if (headers == null) {
            return result;
        }
        for (Map.Entry<String, List<String>> header : headers.entrySet()) {
            if (header.getKey() != null) {
                String value = header.getValue() == null ? "" : String.join(", ", header.getValue());
                result.put(header.getKey().toLowerCase(Locale.ROOT), value);
            }
        }
        return result;
    }

    private byte[] readAllBytes(InputStream input) throws IOException {
        if (input == null) {
            return new byte[0];
        }
        try (InputStream stream = input; ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[8192];
            int count;
            while ((count = stream.read(buffer)) != -1) {
                output.write(buffer, 0, count);
            }
            return output.toByteArray();
        }
    }

    private String readErrorResponse(HttpURLConnection connection) {
        InputStream errorStream = connection.getErrorStream();
        if (errorStream == null) {
            return "无响应内容";
        }
        try (InputStream input = errorStream; ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[1024];
            while (output.size() < MAX_ERROR_RESPONSE_BYTES) {
                int count = input.read(buffer, 0, Math.min(buffer.length, MAX_ERROR_RESPONSE_BYTES - output.size()));
                if (count == -1) {
                    break;
                }
                output.write(buffer, 0, count);
            }
            String response = new String(output.toByteArray(), StandardCharsets.UTF_8).trim();
            if (response.isEmpty()) {
                return "无响应内容";
            }
            if (response.length() > MAX_ERROR_RESPONSE_CHARS) {
                return response.substring(0, MAX_ERROR_RESPONSE_CHARS) + "…";
            }
            return response;
        } catch (IOException e) {
            return "无法读取响应内容";
        }
    }

    private JSObject successResult(String text, JSObject usage) {
        JSObject result = new JSObject();
        result.put("ok", true);
        result.put("text", text);
        result.put("usage", usage == null ? JSONObject.NULL : usage);
        return result;
    }

    private JSObject abortedResult() {
        JSObject result = errorResult("已中止生成");
        result.put("aborted", true);
        return result;
    }

    private JSObject errorResult(String error) {
        JSObject result = new JSObject();
        result.put("ok", false);
        result.put("error", error);
        return result;
    }

    private URL parseHttpUrl(String rawUrl) throws MalformedURLException {
        if (rawUrl == null || rawUrl.trim().isEmpty()) {
            throw new MalformedURLException();
        }
        URL url = new URL(rawUrl.trim());
        String protocol = url.getProtocol();
        if (!("http".equalsIgnoreCase(protocol) || "https".equalsIgnoreCase(protocol)) || url.getHost().isEmpty()) {
            throw new MalformedURLException();
        }
        return url;
    }

    private String mimeType(String contentType) {
        if (contentType == null || contentType.trim().isEmpty()) {
            return "application/octet-stream";
        }
        int parameterStart = contentType.indexOf(';');
        return (parameterStart >= 0 ? contentType.substring(0, parameterStart) : contentType).trim();
    }

    private String readableNetworkError(Exception error, String fallback) {
        if (error instanceof SocketTimeoutException) {
            return "连接或读取超时";
        }
        if (error instanceof UnknownHostException) {
            return "无法解析服务器地址";
        }
        if (error instanceof ConnectException) {
            return "无法连接服务器";
        }
        if (error instanceof SSLException) {
            return "安全连接失败";
        }
        if (error instanceof ProtocolException) {
            return "请求方法或协议不受支持";
        }
        if (error instanceof SecurityException) {
            return "系统拒绝了该操作";
        }
        return fallback;
    }

    private boolean containsLineBreak(String value) {
        return value.indexOf('\r') >= 0 || value.indexOf('\n') >= 0;
    }

    private String safeVersion(String version) {
        String safe = version.trim().replaceAll("[^\\p{L}\\p{N}._-]", "_");
        if (safe.length() > 64) {
            safe = safe.substring(0, 64);
        }
        return safe.isEmpty() ? "unknown" : safe;
    }

    private File getUpdateDirectory() {
        return new File(getContext().getCacheDir(), UPDATE_DIRECTORY);
    }

    private static class ChatRequest {
        private volatile boolean aborted;
        private volatile HttpURLConnection connection;

        private void attach(HttpURLConnection connection) {
            this.connection = connection;
            if (aborted) {
                connection.disconnect();
            }
        }

        private void abort() {
            aborted = true;
            disconnect();
        }

        private void disconnect() {
            HttpURLConnection current = connection;
            if (current != null) {
                current.disconnect();
            }
        }
    }

    private static class ChatAbortedException extends IOException {
    }
}
