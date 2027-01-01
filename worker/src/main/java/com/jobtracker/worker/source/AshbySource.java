package com.jobtracker.worker.source;

import com.jobtracker.worker.board.Board;
import com.jobtracker.worker.board.Provider;
import com.jobtracker.worker.http.BoardClient;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import org.springframework.stereotype.Component;
import org.springframework.web.util.UriUtils;

@Component
class AshbySource implements BoardSource {

    record Jobs(List<Job> jobs) {}

    record Job(
            String id,
            String title,
            String location,
            List<SecondaryLocation> secondaryLocations,
            Boolean isRemote,
            String workplaceType,
            Boolean isListed,
            String publishedAt,
            String jobUrl,
            String descriptionPlain,
            String descriptionHtml,
            String employmentType,
            Compensation compensation) {

        Instant postedAt() {
            return OffsetDateTime.parse(publishedAt).toInstant();
        }
    }

    record SecondaryLocation(String location) {}

    record Compensation(String compensationTierSummary) {}

    private static final Map<String, String> EMPLOYMENT_LABELS = Map.of(
            "FullTime", "Full-time",
            "PartTime", "Part-time",
            "Intern", "Internship",
            "Contract", "Contract",
            "Temporary", "Temporary");

    private final BoardClient client;

    AshbySource(BoardClient client) {
        this.client = client;
    }

    @Override
    public Provider provider() {
        return Provider.ASHBY;
    }

    @Override
    public FetchResult fetch(Board board, Map<String, String> known, Instant since) {
        String path = "/posting-api/job-board/" + UriUtils.encodePathSegment(board.slug(), "UTF-8")
                + "?includeCompensation=true";
        List<Job> jobs = client.get(Provider.ASHBY, path, Jobs.class).jobs();
        List<Posting> postings = (jobs == null ? List.<Job>of() : jobs).stream()
                .filter(job -> !Boolean.FALSE.equals(job.isListed()) && !job.postedAt().isBefore(since))
                .map(job -> toPosting(board, job))
                .toList();
        return new FetchResult(postings, Set.of());
    }

    private static Posting toPosting(Board board, Job job) {
        Stream<String> secondary = job.secondaryLocations() == null
                ? Stream.empty()
                : job.secondaryLocations().stream().map(SecondaryLocation::location);
        String location = Stream.concat(Stream.of(job).map(Job::location), secondary)
                .filter(name -> name != null && !name.isEmpty())
                .collect(Collectors.joining(" · "));
        boolean remote = Boolean.TRUE.equals(job.isRemote())
                || "Remote".equals(job.workplaceType())
                || Text.mentionsRemote(location);
        String type = job.employmentType();
        return new Posting(
                Posting.key(board, job.id() != null ? job.id() : job.jobUrl()),
                board,
                board.name(),
                job.title(),
                location,
                remote,
                job.jobUrl(),
                job.postedAt(),
                job.descriptionPlain() != null ? job.descriptionPlain() : Text.fromHtml(job.descriptionHtml()),
                job.compensation() == null ? null : job.compensation().compensationTierSummary(),
                type == null ? null : EMPLOYMENT_LABELS.getOrDefault(type, type),
                List.of(),
                job.publishedAt());
    }
}
