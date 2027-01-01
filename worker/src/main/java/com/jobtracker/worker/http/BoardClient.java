package com.jobtracker.worker.http;

import com.jobtracker.worker.WorkerProperties;
import com.jobtracker.worker.WorkerProperties.ProviderSettings;
import com.jobtracker.worker.board.Provider;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpTimeoutException;
import java.time.Duration;
import java.util.EnumMap;
import java.util.Map;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.json.JsonMapper;

/** Fetches JSON from the providers' public APIs, within each one's limits. */
@Component
public class BoardClient {

    private static final String USER_AGENT = "JobTracker/1.0 (job suggestions)";
    private static final Duration FIRST_BACKOFF = Duration.ofSeconds(2);
    private static final Duration MAX_BACKOFF = Duration.ofMinutes(1);

    /** Either a parsed body, or the reason to try again. */
    private record Attempt<T>(T body, String problem, Duration retryAfter) {}

    private final RestClient http;
    private final JsonMapper json;
    private final int maxAttempts;
    private final Sleeper sleeper;
    private final Map<Provider, String> baseUrls = new EnumMap<>(Provider.class);
    private final Map<Provider, Throttle> throttles = new EnumMap<>(Provider.class);

    @Autowired
    public BoardClient(WorkerProperties properties, JsonMapper json) {
        this(properties, json, Thread::sleep);
    }

    BoardClient(WorkerProperties properties, JsonMapper json, Sleeper sleeper) {
        this.json = json;
        this.maxAttempts = properties.maxAttempts();
        this.sleeper = sleeper;
        for (Provider provider : Provider.values()) {
            ProviderSettings settings = properties.providers().get(provider);
            if (settings == null) throw new IllegalArgumentException("No settings for " + provider.id());
            baseUrls.put(provider, settings.baseUrl());
            throttles.put(
                    provider,
                    new Throttle(settings.maxConcurrent(), settings.minInterval(), System::nanoTime, sleeper));
        }
        var factory = new JdkClientHttpRequestFactory(HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(10))
                .followRedirects(HttpClient.Redirect.NORMAL)
                .build());
        factory.setReadTimeout(properties.requestTimeout());
        factory.enableCompression(true); // full boards are several MB uncompressed
        this.http = RestClient.builder()
                .requestFactory(factory)
                .defaultHeader(HttpHeaders.USER_AGENT, USER_AGENT)
                .defaultHeader(HttpHeaders.ACCEPT, MediaType.APPLICATION_JSON_VALUE)
                .build();
    }

    /**
     * Retries rate limits, server errors and network failures with backoff.
     *
     * @param path path and query, already encoded
     */
    public <T> T get(Provider provider, String path, Class<T> type) {
        URI uri = URI.create(baseUrls.get(provider) + path);
        Throttle throttle = throttles.get(provider);
        Duration backoff = FIRST_BACKOFF;
        for (int attempt = 1; ; attempt++) {
            Attempt<T> result = attempt(throttle, uri, type);
            if (result.problem() == null) return result.body();

            Duration wait = result.retryAfter() != null ? result.retryAfter() : backoff;
            if (attempt >= maxAttempts || wait.compareTo(MAX_BACKOFF) > 0) {
                throw new BoardRequestException(result.problem());
            }
            sleep(wait);
            backoff = backoff.multipliedBy(2);
        }
    }

    private <T> Attempt<T> attempt(Throttle throttle, URI uri, Class<T> type) {
        try {
            return throttle.call(() -> http.get().uri(uri).exchange((request, response) -> {
                HttpStatusCode status = response.getStatusCode();
                if (status.is2xxSuccessful()) {
                    return new Attempt<>(json.readValue(response.getBody(), type), null, null);
                }
                if (status.value() == 404) throw new BoardRequestException("No public job board found");
                if (status.value() == 429) {
                    Duration retryAfter = retryAfter(response.getHeaders());
                    throttle.pause(retryAfter == null ? FIRST_BACKOFF : min(retryAfter, MAX_BACKOFF));
                    return new Attempt<T>(null, "Job board is rate-limiting requests", retryAfter);
                }
                if (status.is5xxServerError()) return new Attempt<T>(null, "Couldn't load job board", null);
                throw new BoardRequestException("Couldn't load job board");
            }));
        } catch (ResourceAccessException | JacksonException e) {
            // Jackson wraps an I/O error that happens midway through the body.
            return new Attempt<>(null, isTimeout(e) ? "Timed out" : "Couldn't load job board", null);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new BoardRequestException("Interrupted", e);
        } catch (RuntimeException e) {
            throw e;
        } catch (Exception e) {
            throw new BoardRequestException("Couldn't load job board", e);
        }
    }

    private void sleep(Duration duration) {
        try {
            sleeper.sleep(duration);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new BoardRequestException("Interrupted", e);
        }
    }

    /** Seconds from the Retry-After header; null if absent or given as a date. */
    private static Duration retryAfter(HttpHeaders headers) {
        String value = headers.getFirst(HttpHeaders.RETRY_AFTER);
        return value != null && value.matches("\\d{1,6}") ? Duration.ofSeconds(Long.parseLong(value)) : null;
    }

    private static Duration min(Duration a, Duration b) {
        return a.compareTo(b) < 0 ? a : b;
    }

    private static boolean isTimeout(Throwable e) {
        for (Throwable t = e; t != null; t = t.getCause()) {
            if (t instanceof HttpTimeoutException) return true;
            if (t instanceof IOException && String.valueOf(t.getMessage()).contains("timed out")) return true;
        }
        return false;
    }
}
