package com.jobtracker.worker.source;

import com.jobtracker.worker.board.Board;
import com.jobtracker.worker.board.Provider;
import java.time.Instant;
import java.util.Map;

/** Reads one provider's boards and converts its jobs to {@link Posting}s. */
public interface BoardSource {

    Provider provider();

    /**
     * Postings published since {@code since}.
     *
     * @param known versions of the postings already stored for this board, by key
     */
    FetchResult fetch(Board board, Map<String, String> known, Instant since);
}
