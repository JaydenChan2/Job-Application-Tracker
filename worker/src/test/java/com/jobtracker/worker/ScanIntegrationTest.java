package com.jobtracker.worker;

import static org.assertj.core.api.Assertions.assertThat;

import com.jobtracker.worker.FakeBoards.Reply;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

/** The whole worker against a real Postgres and fake providers. Starting it also validates the schema. */
@SpringBootTest
class ScanIntegrationTest {

    private static final FakeBoards boards = startBoards();
    private static final Instant NOW = Instant.now().truncatedTo(ChronoUnit.MILLIS);
    private static final String LEVER = "/v0/postings/Acme-Co?mode=json";

    @Autowired
    ScanService scans;

    @Autowired
    JdbcClient jdbc;

    private static FakeBoards startBoards() {
        try {
            return new FakeBoards();
        } catch (java.io.IOException e) {
            throw new java.io.UncheckedIOException(e);
        }
    }

    @DynamicPropertySource
    static void properties(DynamicPropertyRegistry registry) throws Exception {
        String url = TestDatabase.create();
        registry.add("worker.database-url", () -> url);
        registry.add("worker.max-attempts", () -> 1);
        for (String provider : List.of("greenhouse", "lever", "ashby")) {
            registry.add("worker.providers." + provider + ".base-url", boards::url);
            registry.add("worker.providers." + provider + ".min-interval", () -> "0ms");
        }
    }

    @AfterAll
    static void stop() {
        boards.close();
    }

    /** Two users follow the same Lever board. The built-in boards all return 404 unless a test sets them up. */
    @BeforeEach
    void reset() {
        boards.reset();
        jdbc.sql("""
                truncate job_posting, board_scan, "User" cascade
                """).update();
        for (String user : List.of("u1", "u2")) {
            jdbc.sql("insert into \"User\" (id, email, \"passwordHash\") values (?, ?, 'x')").params(user, user).update();
        }
        follow("u1", "Acme-Co");
        follow("u2", "acme-co");
    }

    private void follow(String user, String slug) {
        jdbc.sql("insert into \"JobBoard\" (id, \"userId\", provider, slug, name) values (?, ?, 'lever', ?, 'Acme')")
                .params(user + slug, user, slug)
                .update();
    }

    private static String job(String id, String title, int daysAgo) {
        return """
                {"id": "%s", "text": "%s", "hostedUrl": "https://x/%s", "createdAt": %d, "descriptionPlain": "Java"}
                """.formatted(id, title, id, NOW.minus(daysAgo, ChronoUnit.DAYS).toEpochMilli());
    }

    private static String list(String... jobs) {
        return "[" + String.join(",", jobs) + "]";
    }

    private List<String> titles() {
        return jdbc.sql("select title from job_posting where board_key = 'lever:acme-co' order by title")
                .query(String.class)
                .list();
    }

    private Instant updatedAt(String id) {
        return jdbc.sql("select updated_at from job_posting where key = ?")
                .param("lever:acme-co:" + id)
                .query((row, i) -> row.getTimestamp(1).toInstant())
                .single();
    }

    private Map<String, Object> scanRow() {
        return jdbc.sql("select * from board_scan where board_key = 'lever:acme-co'").query().singleRow();
    }

    @Test
    void storesPostingsAndScansASharedBoardOnce() {
        boards.on(LEVER, list(job("1", "Engineer", 1), job("2", "Old", 20)));

        scans.scan();

        assertThat(titles()).containsExactly("Engineer");
        assertThat(boards.requests()).filteredOn(r -> r.toLowerCase().contains("/acme-co")).hasSize(1);
        assertThat(scanRow()).containsEntry("posting_count", 1).containsEntry("error", null);
        assertThat(scanRow().get("fetched_at")).isNotNull();
    }

    @Test
    void appliesAdditionsEditsAndRemovalsButLeavesUnchangedRowsAlone() {
        boards.on(LEVER, list(job("1", "Same", 1), job("2", "Before", 1), job("3", "Removed", 1)));
        scans.scan();
        Instant same = updatedAt("1");
        Instant edited = updatedAt("2");

        boards.on(LEVER, list(job("1", "Same", 1), job("2", "After", 1), job("4", "New", 1)));
        scans.scan();

        assertThat(titles()).containsExactly("After", "New", "Same");
        assertThat(updatedAt("1")).isEqualTo(same);
        assertThat(updatedAt("2")).isAfter(edited);
        assertThat(scanRow()).containsEntry("posting_count", 3);
    }

    @Test
    void aFailedScanKeepsTheLastGoodPostings() {
        boards.on(LEVER, list(job("1", "Engineer", 1)));
        scans.scan();
        Object fetchedAt = scanRow().get("fetched_at");

        boards.on(LEVER, Reply.status(500));
        scans.scan();

        assertThat(titles()).containsExactly("Engineer");
        assertThat(scanRow())
                .containsEntry("fetched_at", fetchedAt)
                .containsEntry("error", "Couldn't load job board")
                .containsEntry("posting_count", 1);
    }

    @Test
    void dropsPostingsOfBoardsNobodyFollows() {
        boards.on(LEVER, list(job("1", "Engineer", 1)));
        scans.scan();
        jdbc.sql("delete from \"JobBoard\"").update();

        scans.scan();

        assertThat(titles()).isEmpty();
        assertThat(jdbc.sql("select count(*) from board_scan where board_key = 'lever:acme-co'").query(Integer.class).single())
                .isZero();
    }

    @Test
    void reportsAnUnhealthyScanWhenMostBoardsFail() {
        ScanSummary summary = scans.scan(); // every board 404s
        assertThat(summary.failed()).isEqualTo(summary.boards()).isGreaterThan(80);
        assertThat(summary.healthy()).isFalse();
    }
}
