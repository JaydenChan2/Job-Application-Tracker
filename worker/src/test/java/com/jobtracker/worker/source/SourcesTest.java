package com.jobtracker.worker.source;

import static org.assertj.core.api.Assertions.assertThat;

import com.jobtracker.worker.FakeBoards;
import com.jobtracker.worker.board.Board;
import com.jobtracker.worker.board.Provider;
import com.jobtracker.worker.http.BoardClient;
import com.jobtracker.worker.source.GreenhouseSource.Field;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

class SourcesTest {

    private static final Instant NOW = Instant.parse("2026-11-30T12:00:00Z");
    private static final Instant SINCE = NOW.minus(14, ChronoUnit.DAYS);

    private FakeBoards boards;
    private BoardClient client;

    @BeforeEach
    void start() throws Exception {
        boards = new FakeBoards();
        client = new BoardClient(boards.properties(), JsonMapper.builder().build());
    }

    @AfterEach
    void stop() {
        boards.close();
    }

    private static Instant daysAgo(int days) {
        return NOW.minus(days, ChronoUnit.DAYS);
    }

    @Nested
    class Greenhouse {

        private static final String LIST = "/v1/boards/acme/jobs";
        private final Board board = new Board(Provider.GREENHOUSE, "acme", "acme", true);

        private String job(int id, int days) {
            return job(id, days, "");
        }

        private String job(int id, int days, String extra) {
            return """
                    {"id": %d, "title": " Engineer %d ", "absolute_url": "https://acme.com/%d", "updated_at": "%s",
                     "first_published": "%s", "location": {"name": "Toronto, ON"}, "company_name": "Acme Corp" %s}
                    """.formatted(id, id, id, daysAgo(days), daysAgo(days), extra);
        }

        private String list(String... jobs) {
            return "{\"jobs\": [" + String.join(",", jobs) + "]}";
        }

        private FetchResult fetch(Map<String, String> known) {
            return new GreenhouseSource(client).fetch(board, known, SINCE);
        }

        @Test
        void keepsRecentJobsAndDownloadsAFewIndividually() {
            boards.on(LIST, list(job(1, 2), job(2, 30), job(3, 13)));
            String content = ", \"content\": \"&lt;ul&gt;&lt;li&gt;3+ years&lt;/li&gt;&lt;/ul&gt;\"";
            boards.on(LIST + "/1", job(1, 2, content));
            boards.on(LIST + "/3", job(3, 13, content));

            FetchResult result = fetch(Map.of());

            assertThat(boards.requests()).containsExactly(LIST, LIST + "/1", LIST + "/3");
            assertThat(result.postings()).extracting(Posting::key).containsExactly("greenhouse:acme:1", "greenhouse:acme:3");
            Posting first = result.postings().getFirst();
            assertThat(first.company()).isEqualTo("Acme Corp");
            assertThat(first.title()).isEqualTo("Engineer 1");
            assertThat(first.location()).isEqualTo("Toronto, ON");
            assertThat(first.remote()).isFalse();
            assertThat(first.postedAt()).isEqualTo(daysAgo(2));
            assertThat(first.description()).isEqualTo("• 3+ years");
        }

        @Test
        void usesOneRequestWhenManyJobsChanged() {
            String[] jobs = IntStream.rangeClosed(1, 40).mapToObj(i -> job(i, 1, ", \"content\": \"Hi\"")).toArray(String[]::new);
            boards.on(LIST, list(jobs));
            boards.on(LIST + "?content=true", list(jobs));

            assertThat(fetch(Map.of()).postings()).hasSize(40);
            assertThat(boards.requests()).containsExactly(LIST, LIST + "?content=true");
        }

        @Test
        void downloadsOnlyWhatChanged() {
            boards.on(LIST, list(job(1, 1), job(2, 2), job(3, 3)));
            boards.on(LIST + "/2", job(2, 2, ", \"content\": \"New text\""));

            FetchResult result = fetch(Map.of(
                    "greenhouse:acme:1", daysAgo(1).toString(),
                    "greenhouse:acme:2", "older version",
                    "greenhouse:acme:3", daysAgo(3).toString()));

            assertThat(boards.requests()).containsExactly(LIST, LIST + "/2");
            assertThat(result.postings()).extracting(Posting::description).containsExactly("New text");
            assertThat(result.unchanged()).containsExactlyInAnyOrder("greenhouse:acme:1", "greenhouse:acme:3");
        }

        @Test
        void keepsTheStoredPostingWhenItsNewTextFailsToLoad() {
            boards.on(LIST, list(job(1, 1), job(2, 1)));

            FetchResult result = fetch(Map.of("greenhouse:acme:1", "older version"));

            assertThat(result.postings()).isEmpty();
            assertThat(result.unchanged()).containsExactly("greenhouse:acme:1");
        }

        @Test
        void picksOutEmploymentTypeFields() {
            assertThat(GreenhouseSource.typeLabels(Arrays.asList(
                            new Field("Workplace Type", "Remote"),
                            new Field("Employment Type", "Summer Internship"),
                            new Field("Worker Sub-Type", "Fixed Term (Fixed Term)"),
                            new Field("Time Type", null),
                            new Field("Event Type", "Career fair"),
                            new Field("Quota Coverage Type", "Overlay"),
                            new Field(null, "x"),
                            new Field("Req Type", List.of("University - New Grad")))))
                    .containsExactly("Summer Internship", "Fixed Term (Fixed Term)", "University - New Grad");
            assertThat(GreenhouseSource.typeLabels(null)).isEmpty();
        }
    }

    @Test
    void lever() {
        boards.on("/v0/postings/acme?mode=json", """
                [{"id": "a1", "text": " Software Engineering Intern ", "hostedUrl": "https://jobs.lever.co/acme/a1",
                  "createdAt": %d, "workplaceType": "remote",
                  "categories": {"allLocations": ["Toronto", "Waterloo"], "commitment": "Internship"},
                  "descriptionPlain": "Build things.",
                  "lists": [{"text": "Requirements", "content": "<li>TypeScript</li><li>React</li>"}],
                  "additionalPlain": "Kubernetes is a plus.",
                  "salaryRange": {"min": 3000, "max": 4000.5, "currency": "CAD", "interval": "per-month-salary"}},
                 {"id": "bare", "text": "Bare", "hostedUrl": "x", "createdAt": %d},
                 {"id": "old", "text": "Old", "hostedUrl": "x", "createdAt": %d}]
                """.formatted(daysAgo(1).toEpochMilli(), daysAgo(1).toEpochMilli(), daysAgo(20).toEpochMilli()));

        List<Posting> postings = new LeverSource(client)
                .fetch(new Board(Provider.LEVER, "acme", "Acme", true), Map.of(), SINCE)
                .postings();

        assertThat(postings).extracting(Posting::key).containsExactly("lever:acme:a1", "lever:acme:bare");
        Posting intern = postings.getFirst();
        assertThat(intern.company()).isEqualTo("Acme");
        assertThat(intern.title()).isEqualTo("Software Engineering Intern");
        assertThat(intern.location()).isEqualTo("Toronto · Waterloo");
        assertThat(intern.remote()).isTrue();
        assertThat(intern.salary()).isEqualTo("CAD 3,000 – 4,000.5 per month salary");
        assertThat(intern.employmentType()).isEqualTo("Internship");
        assertThat(intern.description())
                .isEqualTo("Build things.\n\nRequirements\n• TypeScript\n• React\n\nKubernetes is a plus.");
    }

    @Test
    void ashby() {
        boards.on("/posting-api/job-board/Acme.AI?includeCompensation=true", """
                {"jobs": [
                  {"id": "j1", "title": "Senior Data Engineer", "location": "New York",
                   "secondaryLocations": [{"location": "Remote (US)"}], "isRemote": false, "isListed": true,
                   "publishedAt": "%s", "jobUrl": "https://jobs.ashbyhq.com/acme/j1",
                   "descriptionPlain": "Base pay $150,000 - $180,000.", "employmentType": "FullTime",
                   "compensation": {"compensationTierSummary": "$150K – $180K"}},
                  {"id": "j2", "title": "Analyst", "publishedAt": "%s", "jobUrl": "u", "isRemote": null,
                   "descriptionHtml": "<p>Pay: $25.00 - $32.50 per hour</p>"},
                  {"id": "hidden", "title": "Hidden", "isListed": false, "publishedAt": "%s", "jobUrl": "x"}]}
                """.formatted(daysAgo(3), daysAgo(1), daysAgo(1)));

        Map<String, Posting> postings = new AshbySource(client)
                .fetch(new Board(Provider.ASHBY, "Acme.AI", "Acme", true), Map.of(), SINCE).postings().stream()
                .collect(Collectors.toMap(Posting::key, p -> p));

        assertThat(postings).containsOnlyKeys("ashby:acme.ai:j1", "ashby:acme.ai:j2");
        Posting senior = postings.get("ashby:acme.ai:j1");
        assertThat(senior.location()).isEqualTo("New York · Remote (US)");
        assertThat(senior.remote()).isTrue(); // a remote location counts even when isRemote is false
        assertThat(senior.salary()).isEqualTo("$150K – $180K");
        assertThat(senior.employmentType()).isEqualTo("Full-time");
        Posting analyst = postings.get("ashby:acme.ai:j2");
        assertThat(analyst.location()).isNull();
        assertThat(analyst.salary()).isEqualTo("$25.00 - $32.50 per hour");
    }
}
