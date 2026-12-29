package app.felt.journal;

import android.app.Activity;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.common.util.concurrent.ListenableFuture;
import com.google.mlkit.genai.common.FeatureStatus;
import com.google.mlkit.genai.prompt.Candidate;
import com.google.mlkit.genai.prompt.GenerateContentResponse;
import com.google.mlkit.genai.prompt.Generation;
import com.google.mlkit.genai.prompt.GenerativeModel;
import com.google.mlkit.genai.prompt.java.GenerativeModelFutures;
import java.util.List;
import java.util.concurrent.ExecutionException;
import java.util.function.Consumer;

/**
 * Android's on-device model (Gemini Nano, served by AICore) through ML Kit's
 * GenAI Prompt API.
 *
 * Everything is local: no API key, no network call from this plugin, and no
 * fallback to a cloud model. `availability` reports what this specific device
 * offers so the web layer can stay on its deterministic path when the answer is
 * "not available".
 */
@CapacitorPlugin(name = "FeltOnDeviceAi")
public class OnDeviceAiPlugin extends Plugin {

    private static final String ENGINE = "Gemini Nano (Android AICore)";
    private GenerativeModelFutures model;

    private synchronized GenerativeModelFutures model() {
        if (model == null) {
            GenerativeModel base = Generation.INSTANCE.getClient();
            model = GenerativeModelFutures.from(base);
        }
        return model;
    }

    @PluginMethod
    public void availability(PluginCall call) {
        try {
            whenDone(
                model().checkStatus(),
                status -> resolveOnUiThread(call, availabilityPayload(status)),
                error -> resolveOnUiThread(call, unavailablePayload(message(error)))
            );
        } catch (Throwable error) {
            call.resolve(unavailablePayload(message(error)));
        }
    }

    @PluginMethod
    public void generate(PluginCall call) {
        String prompt = call.getString("prompt", "");
        if (prompt == null || prompt.trim().isEmpty()) {
            call.reject("Nothing to send to the model.");
            return;
        }
        try {
            whenDone(
                model().generateContent(prompt.trim()),
                response -> {
                    String text = firstText(response);
                    if (text.isEmpty()) {
                        call.reject("The on-device model returned no text.");
                        return;
                    }
                    JSObject payload = new JSObject();
                    payload.put("text", text);
                    payload.put("engine", ENGINE);
                    resolveOnUiThread(call, payload);
                },
                error -> call.reject(message(error))
            );
        } catch (Throwable error) {
            call.reject(message(error));
        }
    }

    private JSObject availabilityPayload(int status) {
        JSObject payload = new JSObject();
        payload.put("available", status == FeatureStatus.AVAILABLE);
        payload.put("status", status);
        payload.put("engine", ENGINE);
        if (status == FeatureStatus.DOWNLOADABLE || status == FeatureStatus.DOWNLOADING) {
            payload.put("reason", "Gemini Nano is supported here but the model is not ready yet.");
        } else if (status != FeatureStatus.AVAILABLE) {
            payload.put("reason", "This device does not offer Gemini Nano through AICore.");
        }
        return payload;
    }

    private JSObject unavailablePayload(String reason) {
        JSObject payload = new JSObject();
        payload.put("available", false);
        payload.put("status", FeatureStatus.UNAVAILABLE);
        payload.put("reason", reason);
        return payload;
    }

    private String firstText(GenerateContentResponse response) {
        List<Candidate> candidates = response.getCandidates();
        if (candidates == null || candidates.isEmpty()) return "";
        String text = candidates.get(0).getText();
        return text == null ? "" : text.trim();
    }

    private String message(Throwable error) {
        String detail = error.getMessage();
        return detail == null || detail.isEmpty() ? "The on-device model failed." : detail;
    }

    private void resolveOnUiThread(PluginCall call, JSObject payload) {
        Activity activity = getActivity();
        if (activity == null) {
            call.resolve(payload);
            return;
        }
        activity.runOnUiThread(() -> call.resolve(payload));
    }

    /**
     * ListenableFuture offers no listener helpers without Guava, so unwrap it on
     * the main executor with what the interface itself provides.
     */
    private <T> void whenDone(ListenableFuture<T> future, Consumer<T> onSuccess, Consumer<Throwable> onFailure) {
        Runnable read = () -> {
            try {
                onSuccess.accept(future.get());
            } catch (ExecutionException error) {
                onFailure.accept(error.getCause() == null ? error : error.getCause());
            } catch (InterruptedException error) {
                Thread.currentThread().interrupt();
                onFailure.accept(error);
            } catch (Throwable error) {
                onFailure.accept(error);
            }
        };
        try {
            future.addListener(read, ContextCompat.getMainExecutor(getContext()));
        } catch (Throwable error) {
            onFailure.accept(error);
        }
    }
}
