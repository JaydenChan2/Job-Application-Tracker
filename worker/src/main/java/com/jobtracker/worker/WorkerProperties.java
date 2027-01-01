package com.jobtracker.worker;

import com.jobtracker.worker.board.Provider;
import java.time.Duration;
import java.util.Map;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * @param maxAge how long postings are kept after they're published
 * @param maxAttempts tries per request, including the first
 */
@ConfigurationProperties("worker")
public record WorkerProperties(
        String databaseUrl,
        Duration maxAge,
        Duration requestTimeout,
        int maxAttempts,
        Map<Provider, ProviderSettings> providers) {

    /** @param minInterval shortest gap between the starts of two requests */
    public record ProviderSettings(String baseUrl, int maxConcurrent, Duration minInterval) {}
}
