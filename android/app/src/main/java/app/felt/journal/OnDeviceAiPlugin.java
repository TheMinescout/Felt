package app.felt.journal;

import android.app.Activity;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.common.util.concurrent.ListenableFuture;
import com.google.mlkit.genai.common.DownloadCallback;
import com.google.mlkit.genai.common.FeatureStatus;
import com.google.mlkit.genai.common.GenAiException;
import com.google.mlkit.genai.prompt.Candidate;
import com.google.mlkit.genai.prompt.GenerateContentResponse;
import com.google.mlkit.genai.prompt.Generation;
import com.google.mlkit.genai.prompt.GenerationConfig;
import com.google.mlkit.genai.prompt.GenerativeModel;
import com.google.mlkit.genai.prompt.ModelConfig;
import com.google.mlkit.genai.prompt.ModelPreference;
import com.google.mlkit.genai.prompt.ModelReleaseStage;
import com.google.mlkit.genai.prompt.java.GenerativeModelFutures;
import java.util.List;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Android's on-device model (Gemini Nano, served by AICore) through ML Kit's
 * GenAI Prompt API.
 *
 * The client Felt asks for first is explicitly configured for
 * {@link ModelReleaseStage#PREVIEW} + {@link ModelPreference#FAST}, the
 * configuration Google documents for Gemini Nano 4 Fast. The no-argument
 * {@code Generation.getClient()} targets the stable/full default, which is a
 * different client and cannot stand in for an installed preview model. The
 * stable/default client is checked separately and reported as its own
 * capability.
 *
 * Everything is local: no API key, no network call from this plugin, and no
 * fallback to a cloud model.
 */
@CapacitorPlugin(name = "FeltOnDeviceAi")
public class OnDeviceAiPlugin extends Plugin {

    private static final String ENGINE = "Gemini Nano (Android AICore)";
    private static final String PREVIEW_FAST_ENGINE = "Gemini Nano 4 Fast (preview)";
    /** No ML Kit status: the check itself failed, which is not "unavailable". */
    private static final int ERROR_STATUS = -1;

    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private GenerativeModelFutures previewFast;
    private GenerativeModelFutures stable;

    private synchronized GenerativeModelFutures previewFast() {
        if (previewFast == null) previewFast = client(true);
        return previewFast;
    }

    private synchronized GenerativeModelFutures stable() {
        if (stable == null) stable = client(false);
        return stable;
    }

    private GenerativeModelFutures client(boolean previewFastModel) {
        ModelConfig.Builder model = new ModelConfig.Builder();
        if (previewFastModel) {
            model.setReleaseStage(ModelReleaseStage.PREVIEW);
            model.setPreference(ModelPreference.FAST);
        } else {
            model.setReleaseStage(ModelReleaseStage.STABLE);
            model.setPreference(ModelPreference.FULL);
        }
        GenerationConfig.Builder options = new GenerationConfig.Builder();
        options.setModelConfig(model.build());
        GenerativeModel base = Generation.INSTANCE.getClient(options.build());
        return GenerativeModelFutures.from(base);
    }

    @PluginMethod
    public void availability(final PluginCall call) {
        worker.execute(() -> {
            JSObject payload;
            try {
                payload = availabilityPayload(probe(previewFast()), probe(stable()));
            } catch (Throwable error) {
                payload = errorPayload(message(error));
            }
            resolveOnUiThread(call, payload);
        });
    }

    @PluginMethod
    public void generate(final PluginCall call) {
        String prompt = call.getString("prompt", "");
        if (prompt == null || prompt.trim().isEmpty()) {
            call.reject("Nothing to send to the model.");
            return;
        }
        final String text = prompt.trim();
        worker.execute(() -> {
            try {
                Probe fast = probe(previewFast());
                boolean useFast = fast.status == FeatureStatus.AVAILABLE;
                Probe chosen = fast;
                if (!useFast) {
                    chosen = probe(stable());
                    if (chosen.status != FeatureStatus.AVAILABLE) {
                        rejectOnUiThread(call, "On-device AI is not available on this device.");
                        return;
                    }
                }
                GenerativeModelFutures client = useFast ? previewFast() : stable();
                GenerateContentResponse response = client.generateContent(text).get();
                String body = firstText(response);
                if (body.isEmpty()) {
                    rejectOnUiThread(call, "The on-device model returned no text.");
                    return;
                }
                JSObject payload = new JSObject();
                payload.put("text", body);
                payload.put("engine", useFast ? PREVIEW_FAST_ENGINE : ENGINE);
                payload.put("model", chosen.model);
                resolveOnUiThread(call, payload);
            } catch (ExecutionException error) {
                rejectOnUiThread(call, message(error.getCause() == null ? error : error.getCause()));
            } catch (Throwable error) {
                rejectOnUiThread(call, message(error));
            }
        });
    }

    /**
     * Starts a download the user asked for. Nothing calls this on its own, and
     * the call answers as soon as the download has started so the sheet is not
     * blocked for minutes.
     */
    @PluginMethod
    public void download(final PluginCall call) {
        worker.execute(() -> {
            try {
                Probe fast = probe(previewFast());
                Probe stable = probe(stable());
                boolean useFast = fast.status != FeatureStatus.UNAVAILABLE;
                boolean downloadable = useFast
                    ? fast.status == FeatureStatus.DOWNLOADABLE || fast.status == FeatureStatus.DOWNLOADING
                    : stable.status == FeatureStatus.DOWNLOADABLE || stable.status == FeatureStatus.DOWNLOADING;
                if (!downloadable) {
                    rejectOnUiThread(call, "There is no on-device model to download here.");
                    return;
                }
                GenerativeModelFutures client = useFast ? previewFast() : stable();
                client.download(new DownloadCallback() {
                    @Override
                    public void onDownloadStarted(long bytesToDownload) {}

                    @Override
                    public void onDownloadProgress(long totalBytesDownloaded) {}

                    @Override
                    public void onDownloadCompleted() {}

                    @Override
                    public void onDownloadFailed(GenAiException error) {}
                });
                JSObject payload = new JSObject();
                payload.put("started", true);
                resolveOnUiThread(call, payload);
            } catch (Throwable error) {
                rejectOnUiThread(call, message(error));
            }
        });
    }

    @Override
    protected void handleOnDestroy() {
        worker.shutdownNow();
        super.handleOnDestroy();
    }

    private JSObject availabilityPayload(Probe fast, Probe stable) {
        boolean fastReady = fast.status == FeatureStatus.AVAILABLE;
        boolean stableReady = stable.status == FeatureStatus.AVAILABLE;
        Probe chosen;
        String config;
        if (fastReady) {
            chosen = fast;
            config = "preview-fast";
        } else if (stableReady) {
            chosen = stable;
            config = "stable-default";
        } else if (fast.status == FeatureStatus.DOWNLOADABLE || fast.status == FeatureStatus.DOWNLOADING) {
            chosen = fast;
            config = "preview-fast";
        } else {
            chosen = stable;
            config = "stable-default";
        }

        JSObject payload = new JSObject();
        payload.put("available", fastReady || stableReady);
        payload.put("status", chosen.status);
        payload.put("state", stateName(chosen.status));
        payload.put("config", config);
        payload.put("model", chosen.model);
        payload.put("engine", "preview-fast".equals(config) ? PREVIEW_FAST_ENGINE : ENGINE);
        payload.put(
            "downloadable",
            fast.status == FeatureStatus.DOWNLOADABLE || stable.status == FeatureStatus.DOWNLOADABLE
        );
        payload.put("previewFast", probePayload(fast));
        payload.put("stable", probePayload(stable));
        payload.put("reason", reasonFor(fast, stable, fastReady, stableReady));
        return payload;
    }

    private String reasonFor(Probe fast, Probe stable, boolean fastReady, boolean stableReady) {
        if (fastReady) {
            return "Gemini Nano 4 Fast (preview) is ready on this device" + modelSuffix(fast.model) + ".";
        }
        if (stableReady) {
            return "The stable Gemini Nano model is ready on this device"
                + modelSuffix(stable.model)
                + "; the Gemini Nano 4 Fast preview is not available.";
        }
        if (fast.status == FeatureStatus.DOWNLOADING || stable.status == FeatureStatus.DOWNLOADING) {
            return "The on-device model is downloading. AI stays off until it is ready.";
        }
        if (fast.status == FeatureStatus.DOWNLOADABLE || stable.status == FeatureStatus.DOWNLOADABLE) {
            return "Gemini Nano is supported on this device but not downloaded yet.";
        }
        if (fast.error != null && stable.error != null) {
            return fast.error.equals(stable.error)
                ? fast.error
                : fast.error + " (stable check: " + stable.error + ")";
        }
        if (fast.error != null) {
            return "The Gemini Nano 4 Fast preview check failed: "
                + fast.error
                + " The stable model is not available.";
        }
        if (stable.error != null) {
            return "The preview model is not available here, and the stable check failed: " + stable.error;
        }
        return "This device does not offer the Gemini Nano 4 Fast preview or a stable Gemini Nano model.";
    }

    private JSObject probePayload(Probe probe) {
        JSObject payload = new JSObject();
        payload.put("status", probe.status);
        payload.put("state", stateName(probe.status));
        payload.put("model", probe.model);
        if (probe.error != null) payload.put("reason", probe.error);
        return payload;
    }

    private JSObject errorPayload(String reason) {
        JSObject payload = new JSObject();
        payload.put("available", false);
        payload.put("status", ERROR_STATUS);
        payload.put("state", "error");
        payload.put("reason", reason);
        return payload;
    }

    static String stateName(int status) {
        if (status == FeatureStatus.AVAILABLE) return "available";
        if (status == FeatureStatus.DOWNLOADING) return "downloading";
        if (status == FeatureStatus.DOWNLOADABLE) return "downloadable";
        if (status == FeatureStatus.UNAVAILABLE) return "unavailable";
        return "error";
    }

    static String modelSuffix(String model) {
        return model == null || model.isEmpty() ? "" : " (" + model + ")";
    }

    private Probe probe(GenerativeModelFutures client) {
        try {
            int status = client.checkStatus().get();
            return new Probe(status, baseModelName(client), null);
        } catch (ExecutionException error) {
            Throwable cause = error.getCause() == null ? error : error.getCause();
            return new Probe(ERROR_STATUS, null, message(cause));
        } catch (Throwable error) {
            return new Probe(ERROR_STATUS, null, message(error));
        }
    }

    /** The SDK's own name for the variant that is serving this client, e.g. nano-v4-fast. */
    @SuppressWarnings("UnsafeOptInUsageError")
    private String baseModelName(GenerativeModelFutures client) {
        try {
            ListenableFuture<String> name = client.getBaseModelName();
            String value = name.get();
            return value == null || value.trim().isEmpty() ? null : value.trim();
        } catch (Throwable ignored) {
            // Older runtimes may not answer; the status is still authoritative.
            return null;
        }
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

    private void rejectOnUiThread(PluginCall call, String reason) {
        Activity activity = getActivity();
        if (activity == null) {
            call.reject(reason);
            return;
        }
        activity.runOnUiThread(() -> call.reject(reason));
    }

    private static final class Probe {

        final int status;
        final String model;
        final String error;

        Probe(int status, String model, String error) {
            this.status = status;
            this.model = model;
            this.error = error;
        }
    }
}
