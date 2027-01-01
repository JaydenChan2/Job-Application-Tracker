package com.jobtracker.worker.http;

import static com.jobtracker.worker.board.Provider.LEVER;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.jobtracker.worker.FakeBoards;
import com.jobtracker.worker.FakeBoards.Reply;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

class BoardClientTest {

    record Body(String name) {}

    private static final Reply OK = Reply.ok("{\"name\":\"Acme\",\"unknown\":1}");

    private final List<Duration> sleeps = new CopyOnWriteArrayList<>();
    private FakeBoards boards;
    private BoardClient client;

    @BeforeEach
    void start() throws Exception {
        boards = new FakeBoards();
        // Records the wait and returns after a moment, so that pauses end quickly.
        client = new BoardClient(boards.properties(), JsonMapper.builder().build(), duration -> {
            sleeps.add(duration);
            Thread.sleep(Math.min(duration.toMillis(), 1100));
        });
    }

    @AfterEach
    void stop() {
        boards.close();
    }

    private String get() {
        return client.get(LEVER, "/x", Body.class).name();
    }

    @Test
    void parsesJsonAndIgnoresUnknownFields() {
        boards.on("/x", OK);
        assertThat(get()).isEqualTo("Acme");
        assertThat(sleeps).isEmpty();
    }

    @Test
    void waitsAsLongAsRetryAfterSays() {
        boards.on("/x", new Reply(429, "", Map.of("Retry-After", "1")), OK);
        assertThat(get()).isEqualTo("Acme");
        assertThat(sleeps).contains(Duration.ofSeconds(1));
        assertThat(boards.requests()).hasSize(2);
    }

    @Test
    void retriesServerErrorsWithIncreasingWaitsThenGivesUp() {
        boards.on("/x", Reply.status(503));
        assertThatThrownBy(this::get).isInstanceOf(BoardRequestException.class).hasMessage("Couldn't load job board");
        assertThat(boards.requests()).hasSize(3);
        assertThat(sleeps).containsExactly(Duration.ofSeconds(2), Duration.ofSeconds(4));
    }

    @Test
    void givesUpAtOnceWhenAskedToWaitTooLong() {
        boards.on("/x", new Reply(429, "", Map.of("Retry-After", "3600")));
        assertThatThrownBy(this::get).hasMessage("Job board is rate-limiting requests");
        assertThat(boards.requests()).hasSize(1);
    }

    @Test
    void doesNotRetryAMissingBoard() {
        assertThatThrownBy(this::get).hasMessage("No public job board found");
        assertThat(boards.requests()).hasSize(1);
    }

    @Test
    void retriesAMalformedBody() {
        boards.on("/x", Reply.ok("{\"name\":"), OK);
        assertThat(get()).isEqualTo("Acme");
    }
}
