package com.jobtracker.worker.http;

import java.time.Duration;
import java.util.concurrent.Callable;
import java.util.concurrent.Semaphore;
import java.util.function.LongSupplier;

/**
 * Limits requests to one provider: at most {@code maxConcurrent} at a time, with
 * starts at least {@code minInterval} apart. {@link #pause} holds back every
 * caller, so one 429 slows down the whole provider and not just one thread.
 */
class Throttle {

    private final Semaphore slots;
    private final long intervalNanos;
    private final LongSupplier nanoTime;
    private final Sleeper sleeper;
    private long nextStart;

    Throttle(int maxConcurrent, Duration minInterval, LongSupplier nanoTime, Sleeper sleeper) {
        this.slots = new Semaphore(maxConcurrent, true);
        this.intervalNanos = minInterval.toNanos();
        this.nanoTime = nanoTime;
        this.sleeper = sleeper;
        this.nextStart = nanoTime.getAsLong();
    }

    <T> T call(Callable<T> request) throws Exception {
        slots.acquire();
        try {
            awaitStart();
            return request.call();
        } finally {
            slots.release();
        }
    }

    synchronized void pause(Duration duration) {
        long resume = nanoTime.getAsLong() + duration.toNanos();
        if (resume - nextStart > 0) nextStart = resume;
    }

    private void awaitStart() throws InterruptedException {
        // Checked again after each sleep, because a pause may have begun meanwhile.
        for (long wait = claimStart(); wait > 0; wait = claimStart()) {
            sleeper.sleep(Duration.ofNanos(wait));
        }
    }

    /** Takes the next start time if it has come, otherwise returns how long to wait. */
    private synchronized long claimStart() {
        long now = nanoTime.getAsLong();
        if (now - nextStart < 0) return nextStart - now;
        nextStart = now + intervalNanos;
        return 0;
    }
}
