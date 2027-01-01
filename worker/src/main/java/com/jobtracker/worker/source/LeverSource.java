package com.jobtracker.worker.source;

import com.jobtracker.worker.board.Board;
import com.jobtracker.worker.board.Provider;
import com.jobtracker.worker.http.BoardClient;
import java.math.BigDecimal;
import java.text.DecimalFormat;
import java.text.DecimalFormatSymbols;
import java.time.Instant;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import org.springframework.stereotype.Component;
import org.springframework.web.util.UriUtils;

@Component
class LeverSource implements BoardSource {

    record Job(
            String id,
            String text,
            String hostedUrl,
            long createdAt,
            Long updatedAt,
            String workplaceType,
            Categories categories,
            String descriptionPlain,
            List<Section> lists,
            String additionalPlain,
            SalaryRange salaryRange) {}

    record Categories(String location, List<String> allLocations, String commitment) {}

    record Section(String text, String content) {}

    record SalaryRange(BigDecimal min, BigDecimal max, String currency, String interval) {}

    private final BoardClient client;

    LeverSource(BoardClient client) {
        this.client = client;
    }

    @Override
    public Provider provider() {
        return Provider.LEVER;
    }

    @Override
    public FetchResult fetch(Board board, Map<String, String> known, Instant since) {
        String path = "/v0/postings/" + UriUtils.encodePathSegment(board.slug(), "UTF-8") + "?mode=json";
        List<Posting> postings = Arrays.stream(client.get(Provider.LEVER, path, Job[].class))
                .filter(job -> job.createdAt() >= since.toEpochMilli())
                .map(job -> toPosting(board, job))
                .toList();
        return new FetchResult(postings, Set.of());
    }

    private static Posting toPosting(Board board, Job job) {
        Categories categories = job.categories() != null ? job.categories() : new Categories(null, null, null);
        String location = categories.allLocations() != null && !categories.allLocations().isEmpty()
                ? String.join(" · ", categories.allLocations())
                : categories.location();
        return new Posting(
                Posting.key(board, job.id()),
                board,
                board.name(),
                job.text(),
                location,
                "remote".equals(job.workplaceType()) || Text.mentionsRemote(location),
                job.hostedUrl(),
                Instant.ofEpochMilli(job.createdAt()),
                description(job),
                salary(job.salaryRange()),
                categories.commitment(),
                List.of(),
                String.valueOf(job.updatedAt() != null ? job.updatedAt() : job.createdAt()));
    }

    private static String description(Job job) {
        var text = new StringBuilder(job.descriptionPlain() != null ? job.descriptionPlain() : "");
        if (job.lists() != null) {
            for (Section section : job.lists()) {
                text.append("\n\n").append(section.text()).append('\n').append(Text.fromHtml(section.content()));
            }
        }
        return text.append("\n\n").append(job.additionalPlain() != null ? job.additionalPlain() : "").toString();
    }

    private static String salary(SalaryRange range) {
        if (range == null || isMissing(range.min()) || isMissing(range.max())) return null;
        var format = new DecimalFormat("#,##0.###", DecimalFormatSymbols.getInstance(Locale.US));
        String currency = range.currency() != null ? range.currency() + " " : "";
        String interval = range.interval() != null ? " " + range.interval().replace('-', ' ') : "";
        return currency + format.format(range.min()) + " – " + format.format(range.max()) + interval;
    }

    private static boolean isMissing(BigDecimal amount) {
        return amount == null || amount.signum() == 0;
    }
}
