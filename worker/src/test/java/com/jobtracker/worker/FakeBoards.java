package com.jobtracker.worker;

import com.jobtracker.worker.WorkerProperties.ProviderSettings;
import com.jobtracker.worker.board.Provider;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayDeque;
import java.util.Arrays;
import java.util.Collections;
import java.util.Deque;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.Executors;
import java.util.function.Function;
import java.util.stream.Collectors;

/** A local HTTP server standing in for all three providers. Unknown paths return 404. */
public class FakeBoards implements AutoCloseable {

    public record Reply(int status, String body, Map<String, String> headers) {

        public static Reply ok(String body) {
            return new Reply(200, body, Map.of());
        }

        public static Reply status(int status) {
            return new Reply(status, "{}", Map.of());
        }
    }

    private final HttpServer server;
    private final Map<String, Deque<Reply>> replies = new ConcurrentHashMap<>();
    private final List<String> requests = new CopyOnWriteArrayList<>();

    public FakeBoards() throws IOException {
        server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
        server.setExecutor(Executors.newVirtualThreadPerTaskExecutor());
        server.createContext("/", exchange -> {
            String uri = exchange.getRequestURI().toString();
            requests.add(uri);
            Reply reply = next(uri);
            reply.headers().forEach(exchange.getResponseHeaders()::set);
            byte[] body = reply.body().getBytes(StandardCharsets.UTF_8);
            exchange.sendResponseHeaders(reply.status(), body.length);
            try (var out = exchange.getResponseBody()) {
                out.write(body);
            }
        });
        server.start();
    }

    /** Replies in order; the last one repeats. */
    public void on(String uri, Reply... inOrder) {
        replies.put(uri, new ArrayDeque<>(Arrays.asList(inOrder)));
    }

    public void on(String uri, String body) {
        on(uri, Reply.ok(body));
    }

    public List<String> requests() {
        return Collections.unmodifiableList(requests);
    }

    public void reset() {
        replies.clear();
        requests.clear();
    }

    public String url() {
        return "http://127.0.0.1:" + server.getAddress().getPort();
    }

    public WorkerProperties properties() {
        var settings = new ProviderSettings(url(), 4, Duration.ZERO);
        return new WorkerProperties(
                null,
                Duration.ofDays(14),
                Duration.ofSeconds(5),
                3,
                Arrays.stream(Provider.values()).collect(Collectors.toMap(Function.identity(), p -> settings)));
    }

    private Reply next(String uri) {
        Deque<Reply> queue = replies.get(uri);
        if (queue == null) return Reply.status(404);
        synchronized (queue) {
            return queue.size() > 1 ? queue.poll() : queue.peek();
        }
    }

    @Override
    public void close() {
        server.stop(0);
    }
}
