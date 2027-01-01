package com.jobtracker.worker;

import com.jobtracker.worker.board.Board;
import com.jobtracker.worker.board.BoardCatalog;
import com.jobtracker.worker.board.Provider;
import com.jobtracker.worker.http.BoardRequestException;
import com.jobtracker.worker.source.BoardSource;
import com.jobtracker.worker.source.FetchResult;
import com.jobtracker.worker.store.PostingStore;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.OptionalInt;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

/** Scans every board and stores the result. One board failing never affects the others. */
@Service
public class ScanService {

    private static final Logger log = LoggerFactory.getLogger(ScanService.class);

    private final BoardCatalog catalog;
    private final PostingStore store;
    private final Map<Provider, BoardSource> sources;
    private final WorkerProperties properties;
    private final Clock clock;

    ScanService(
            BoardCatalog catalog,
            PostingStore store,
            List<BoardSource> sources,
            WorkerProperties properties,
            Clock clock) {
        this.catalog = catalog;
        this.store = store;
        this.sources = sources.stream().collect(Collectors.toMap(BoardSource::provider, Function.identity()));
        this.properties = properties;
        this.clock = clock;
    }

    public ScanSummary scan() {
        Instant started = clock.instant();
        Instant since = started.minus(properties.maxAge());
        List<Board> boards = catalog.activeBoards();
        store.prune(boards.stream().map(Board::key).toList(), since);

        int failed = 0;
        int postings = 0;
        // Threads are cheap here; the per-provider throttle is what limits the work.
        try (var executor = Executors.newVirtualThreadPerTaskExecutor()) {
            List<Future<OptionalInt>> results = new ArrayList<>();
            for (Board board : boards) results.add(executor.submit(() -> scanBoard(board, since)));
            for (Future<OptionalInt> result : results) {
                OptionalInt count = await(result);
                if (count.isPresent()) postings += count.getAsInt();
                else failed++;
            }
        }

        var summary = new ScanSummary(boards.size(), failed, postings);
        log.info(
                "Scanned {} boards in {}s: {} postings, {} boards failed",
                summary.boards(),
                Duration.between(started, clock.instant()).toSeconds(),
                summary.postings(),
                summary.failed());
        return summary;
    }

    /** Number of recent postings on the board, or empty if the scan failed. */
    private OptionalInt scanBoard(Board board, Instant since) {
        try {
            FetchResult result = sources.get(board.provider()).fetch(board, store.versions(board.key()), since);
            return OptionalInt.of(store.saveScan(board.key(), result, clock.instant()));
        } catch (BoardRequestException e) {
            log.warn("{}: {}", board.label(), e.getMessage());
            return recordFailure(board, e.getMessage());
        } catch (RuntimeException e) {
            log.error("{}: unexpected error", board.label(), e);
            return recordFailure(board, "Couldn't load job board");
        }
    }

    private OptionalInt recordFailure(Board board, String message) {
        try {
            store.saveFailure(board.key(), message, clock.instant());
        } catch (RuntimeException e) {
            log.error("{}: couldn't record the failure", board.label(), e);
        }
        return OptionalInt.empty();
    }

    private static OptionalInt await(Future<OptionalInt> result) {
        try {
            return result.get();
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("Scan interrupted", e);
        } catch (ExecutionException e) {
            throw new IllegalStateException(e.getCause());
        }
    }
}
