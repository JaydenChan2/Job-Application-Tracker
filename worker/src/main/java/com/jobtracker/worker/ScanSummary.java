package com.jobtracker.worker;

public record ScanSummary(int boards, int failed, int postings) {

    /** A few broken boards are normal; most of them failing means something is wrong on our side. */
    public boolean healthy() {
        return failed * 2 < boards;
    }
}
