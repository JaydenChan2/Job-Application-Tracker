package com.jobtracker.worker;

import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;

@Configuration
@EnableScheduling
@Profile("schedule")
class ScheduledScan {

    private final ScanService scans;

    ScheduledScan(ScanService scans) {
        this.scans = scans;
    }

    // Fixed delay, not fixed rate: a slow scan must never overlap the next one.
    @Scheduled(fixedDelayString = "${worker.scan-interval}")
    void scan() {
        scans.scan();
    }
}
