package com.jobtracker.worker.source;

import com.jobtracker.worker.board.Board;
import java.time.Instant;
import java.util.List;

/**
 * A job in the same shape whichever provider it came from.
 *
 * @param employmentType the board's own label, e.g. "Full-time"
 * @param typeLabels other fields that hint at the employment type
 * @param version the provider's last-modified marker
 */
public record Posting(
        String key,
        Board board,
        String company,
        String title,
        String location,
        boolean remote,
        String url,
        Instant postedAt,
        String description,
        String salary,
        String employmentType,
        List<String> typeLabels,
        String version) {

    private static final int MAX_DESCRIPTION = 30_000;

    public Posting {
        title = Text.clean(title);
        company = Text.clean(company);
        location = Text.cleanOrNull(location);
        description = Text.truncate(Text.removeNulls(description), MAX_DESCRIPTION);
        salary = salary != null ? Text.cleanOrNull(salary) : Text.findSalary(description);
        employmentType = Text.cleanOrNull(employmentType);
        typeLabels = typeLabels.stream().map(Text::removeNulls).toList();
    }

    static String key(Board board, Object id) {
        return board.key() + ":" + id;
    }
}
