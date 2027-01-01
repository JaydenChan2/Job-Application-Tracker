package com.jobtracker.worker;

import java.time.Clock;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;
import org.springframework.context.annotation.Bean;
import org.springframework.core.env.Profiles;

/**
 * Scans once and exits by default, which suits a cron job. With the "schedule"
 * profile it stays up and {@link ScheduledScan} repeats the scan.
 */
@SpringBootApplication
@ConfigurationPropertiesScan
public class WorkerApplication {

    public static void main(String[] args) {
        var context = SpringApplication.run(WorkerApplication.class, args);
        if (context.getEnvironment().acceptsProfiles(Profiles.of("schedule"))) return;

        ScanSummary summary = context.getBean(ScanService.class).scan();
        // A non-zero exit marks the cron run as failed.
        System.exit(SpringApplication.exit(context, () -> summary.healthy() ? 0 : 1));
    }

    @Bean
    Clock clock() {
        return Clock.systemUTC();
    }
}
