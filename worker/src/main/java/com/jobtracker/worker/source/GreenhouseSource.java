package com.jobtracker.worker.source;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.jobtracker.worker.board.Board;
import com.jobtracker.worker.board.Provider;
import com.jobtracker.worker.http.BoardClient;
import com.jobtracker.worker.http.BoardRequestException;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.stream.Stream;
import org.springframework.stereotype.Component;
import org.springframework.web.util.UriUtils;

@Component
class GreenhouseSource implements BoardSource {

    record Jobs(List<Job> jobs) {}

    record Job(
            long id,
            String title,
            @JsonProperty("absolute_url") String url,
            @JsonProperty("updated_at") String updatedAt,
            @JsonProperty("first_published") String firstPublished,
            @JsonProperty("company_name") String companyName,
            Location location,
            String content,
            List<Field> metadata) {

        Instant postedAt() {
            return OffsetDateTime.parse(firstPublished != null ? firstPublished : updatedAt).toInstant();
        }
    }

    record Location(String name) {}

    /** A custom field. The value may be text, a list, a number, a currency object, ... */
    record Field(String name, Object value) {}

    private static final int MAX_SINGLE_REQUESTS = 3;
    private static final Pattern TYPE_FIELD = Pattern.compile(
            "employment|time type|worker|req(?:uisition)? type|job type|commitment|position type",
            Pattern.CASE_INSENSITIVE);
    private static final Pattern OTHER_FIELD = Pattern.compile("workplace|event|quota", Pattern.CASE_INSENSITIVE);

    private final BoardClient client;

    GreenhouseSource(BoardClient client) {
        this.client = client;
    }

    @Override
    public Provider provider() {
        return Provider.GREENHOUSE;
    }

    /**
     * The list without descriptions is about 10x smaller than with them, so it's
     * fetched first. Then only new or edited jobs are downloaded: one by one if
     * there are a few, otherwise with a single request for the whole board.
     */
    @Override
    public FetchResult fetch(Board board, Map<String, String> known, Instant since) {
        String path = "/v1/boards/" + UriUtils.encodePathSegment(board.slug(), "UTF-8") + "/jobs";
        List<Job> all = list(path);
        String company = all.stream()
                .map(Job::companyName)
                .filter(name -> name != null && !name.isBlank())
                .findFirst()
                .orElse(board.name());

        Set<String> unchanged = new HashSet<>();
        List<Job> changed = new ArrayList<>();
        for (Job job : all) {
            if (job.postedAt().isBefore(since)) continue;
            String key = Posting.key(board, job.id());
            if (job.updatedAt().equals(known.get(key))) unchanged.add(key);
            else changed.add(job);
        }

        Map<Long, String> content = changed.size() > MAX_SINGLE_REQUESTS ? allContent(path) : content(path, changed);
        List<Posting> postings = new ArrayList<>();
        for (Job job : changed) {
            String html = content.get(job.id());
            if (html != null) {
                postings.add(toPosting(board, company, job, html));
            } else if (known.containsKey(Posting.key(board, job.id()))) {
                // Still up, but its new text didn't load: keep the old one and retry next scan.
                unchanged.add(Posting.key(board, job.id()));
            }
        }
        return new FetchResult(postings, unchanged);
    }

    private List<Job> list(String path) {
        List<Job> jobs = client.get(Provider.GREENHOUSE, path, Jobs.class).jobs();
        return jobs == null ? List.of() : jobs;
    }

    private Map<Long, String> allContent(String path) {
        Map<Long, String> content = new HashMap<>();
        for (Job job : list(path + "?content=true")) if (job.content() != null) content.put(job.id(), job.content());
        return content;
    }

    private Map<Long, String> content(String path, List<Job> jobs) {
        Map<Long, String> content = new HashMap<>();
        for (Job job : jobs) {
            try {
                String html = client.get(Provider.GREENHOUSE, path + "/" + job.id(), Job.class).content();
                if (html != null) content.put(job.id(), html);
            } catch (BoardRequestException e) {
                // Often a job taken down since the list was fetched. The rest are still good.
            }
        }
        return content;
    }

    private static Posting toPosting(Board board, String company, Job job, String html) {
        String location = job.location() == null ? null : job.location().name();
        return new Posting(
                Posting.key(board, job.id()),
                board,
                company,
                job.title(),
                location,
                Text.mentionsRemote(location, job.title()),
                job.url(),
                job.postedAt(),
                Text.fromHtml(html),
                null,
                null,
                typeLabels(job.metadata()),
                job.updatedAt());
    }

    /** Values of custom fields that describe the employment type (others, like "Workplace Type", don't). */
    static List<String> typeLabels(List<Field> metadata) {
        if (metadata == null) return List.of();
        return metadata.stream()
                .filter(field -> field.name() != null
                        && TYPE_FIELD.matcher(field.name()).find()
                        && !OTHER_FIELD.matcher(field.name()).find())
                .flatMap(field -> field.value() instanceof Collection<?> values ? values.stream() : Stream.of(field).map(Field::value))
                .filter(String.class::isInstance)
                .map(String.class::cast)
                .toList();
    }
}
