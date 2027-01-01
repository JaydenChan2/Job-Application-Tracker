package com.jobtracker.worker.store;

import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import java.time.Instant;
import java.time.temporal.ChronoUnit;

/** Outcome of a board's latest scan. Defined by BoardScan in backend/prisma/schema.prisma. */
@Entity
class BoardScan {

    @Id
    private String boardKey;

    private Instant fetchedAt;
    private Instant failedAt;
    private String error;
    private int postingCount;

    protected BoardScan() {}

    BoardScan(String boardKey) {
        this.boardKey = boardKey;
    }

    void succeeded(Instant at, int postings) {
        fetchedAt = at.truncatedTo(ChronoUnit.MILLIS);
        failedAt = null;
        error = null;
        postingCount = postings;
    }

    /** Keeps fetchedAt and the count: the postings from the last good scan are still shown. */
    void failed(Instant at, String message) {
        failedAt = at.truncatedTo(ChronoUnit.MILLIS);
        error = message;
    }
}
