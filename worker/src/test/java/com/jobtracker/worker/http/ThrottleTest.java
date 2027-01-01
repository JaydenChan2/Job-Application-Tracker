package com.jobtracker.worker.http;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;

class ThrottleTest {

    private long now;
    private final Sleeper advanceClock = duration -> now += duration.toNanos();

    private Throttle throttle(Duration interval) {
        return new Throttle(1, interval, () -> now, advanceClock);
    }

    private List<Long> startTimesMs(Throttle throttle, int requests) throws Exception {
        List<Long> starts = new ArrayList<>();
        for (int i = 0; i < requests; i++) {
            throttle.call(() -> starts.add(TimeUnit.NANOSECONDS.toMillis(now)));
        }
        return starts;
    }

    @Test
    void spacesOutRequests() throws Exception {
        assertThat(startTimesMs(throttle(Duration.ofMillis(250)), 4)).containsExactly(0L, 250L, 500L, 750L);
    }

    @Test
    void doesNotDelayARequestThatIsAlreadyLate() throws Exception {
        Throttle throttle = throttle(Duration.ofMillis(250));
        startTimesMs(throttle, 1);
        now += Duration.ofSeconds(5).toNanos();
        assertThat(startTimesMs(throttle, 2)).containsExactly(5000L, 5250L);
    }

    @Test
    void pauseHoldsBackTheNextRequest() throws Exception {
        Throttle throttle = throttle(Duration.ofMillis(250));
        throttle.pause(Duration.ofSeconds(10));
        throttle.pause(Duration.ofSeconds(1)); // a shorter pause must not cut it short
        assertThat(startTimesMs(throttle, 1)).containsExactly(10_000L);
    }

    @Test
    void noticesAPauseThatBeginsWhileWaiting() throws Exception {
        var holder = new Throttle[1];
        var sleeps = new AtomicInteger();
        holder[0] = new Throttle(1, Duration.ofMillis(250), () -> now, duration -> {
            if (sleeps.getAndIncrement() == 0) holder[0].pause(Duration.ofSeconds(3));
            now += duration.toNanos();
        });
        assertThat(startTimesMs(holder[0], 2)).containsExactly(0L, 3000L);
    }

    @Test
    void limitsConcurrentRequests() throws Exception {
        var throttle = new Throttle(2, Duration.ZERO, System::nanoTime, Thread::sleep);
        var running = new AtomicInteger();
        var peak = new AtomicInteger();
        var twoRunning = new CountDownLatch(2);
        try (var executor = Executors.newVirtualThreadPerTaskExecutor()) {
            for (int i = 0; i < 10; i++) {
                executor.submit(() -> throttle.call(() -> {
                    peak.accumulateAndGet(running.incrementAndGet(), Math::max);
                    twoRunning.countDown();
                    twoRunning.await(5, TimeUnit.SECONDS);
                    Thread.sleep(5);
                    return running.decrementAndGet();
                }));
            }
        }
        assertThat(peak).hasValue(2);
    }
}
