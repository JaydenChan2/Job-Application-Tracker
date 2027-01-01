package com.jobtracker.worker.store;

import java.net.URI;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import org.springframework.web.util.UriComponentsBuilder;

/** Converts the API's DATABASE_URL (postgresql://user:password@host/db) to what JDBC expects. */
record DatabaseUrl(String jdbcUrl, String username, String password) {

    private static final Set<String> LOCAL_HOSTS = Set.of("localhost", "127.0.0.1", "[::1]");

    static DatabaseUrl parse(String url) {
        if (url == null || url.isBlank()) throw new IllegalArgumentException("DATABASE_URL is not set");
        URI uri;
        try {
            uri = URI.create(url.strip());
        } catch (IllegalArgumentException e) {
            // Not chained: the original message contains the password.
            throw new IllegalArgumentException("DATABASE_URL is not a valid URL. Percent-encode special characters in the password.");
        }
        if (uri.getHost() == null || uri.getScheme() == null || !uri.getScheme().matches("postgres(ql)?")) {
            throw new IllegalArgumentException("DATABASE_URL must look like postgresql://user:password@host:5432/database");
        }

        // Most of Prisma's parameters mean nothing to JDBC, so only known ones are passed on.
        var query = UriComponentsBuilder.fromUri(uri).build().getQueryParams();
        List<String> options = new ArrayList<>();
        String sslMode = query.getFirst("sslmode");
        if (sslMode == null && !LOCAL_HOSTS.contains(uri.getHost())) sslMode = "require";
        if (sslMode != null) options.add("sslmode=" + sslMode);
        if (query.getFirst("schema") != null) options.add("currentSchema=" + query.getFirst("schema"));

        String[] login = uri.getRawUserInfo() == null ? new String[0] : uri.getRawUserInfo().split(":", 2);
        return new DatabaseUrl(
                "jdbc:postgresql://" + uri.getHost() + ":" + (uri.getPort() == -1 ? 5432 : uri.getPort()) + uri.getRawPath()
                        + (options.isEmpty() ? "" : "?" + String.join("&", options)),
                login.length > 0 ? decode(login[0]) : null,
                login.length > 1 ? decode(login[1]) : null);
    }

    // URLDecoder is meant for forms, where "+" is a space. In a URL's login it's a plus.
    private static String decode(String text) {
        return URLDecoder.decode(text.replace("+", "%2B"), StandardCharsets.UTF_8);
    }

    /** Keeps the password out of logs. */
    @Override
    public String toString() {
        return jdbcUrl;
    }
}
