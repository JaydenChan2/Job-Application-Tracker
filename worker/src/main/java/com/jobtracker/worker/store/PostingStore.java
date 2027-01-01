package com.jobtracker.worker.store;

import com.jobtracker.worker.source.FetchResult;
import com.jobtracker.worker.source.Posting;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Writes scan results. Each board is saved in one transaction, so readers never see half a scan. */
@Service
public class PostingStore {

    private final JobPostingRepository postings;
    private final BoardScanRepository scans;

    PostingStore(JobPostingRepository postings, BoardScanRepository scans) {
        this.postings = postings;
        this.scans = scans;
    }

    /** Removes postings older than the cutoff, and boards that nobody follows any more. */
    @Transactional
    public void prune(Collection<String> activeBoardKeys, Instant cutoff) {
        postings.deleteOutdated(activeBoardKeys, cutoff);
        scans.deleteOthers(activeBoardKeys);
    }

    /** Version of each stored posting on the board, by key. */
    @Transactional(readOnly = true)
    public Map<String, String> versions(String boardKey) {
        return postings.findVersions(boardKey).stream()
                .collect(Collectors.toMap(
                        JobPostingRepository.KeyVersion::key, JobPostingRepository.KeyVersion::version));
    }

    /**
     * Makes the stored postings match the scan: adds new ones, updates changed
     * ones and deletes those no longer on the board.
     *
     * @return how many postings the board has now
     */
    @Transactional
    public int saveScan(String boardKey, FetchResult result, Instant at) {
        Map<String, JobPosting> stored = postings.findByBoardKey(boardKey).stream()
                .collect(Collectors.toMap(JobPosting::getId, Function.identity()));
        // Keyed, in case a board lists the same job twice.
        Map<String, Posting> fetched = new HashMap<>();
        for (Posting posting : result.postings()) fetched.put(posting.key(), posting);

        List<JobPosting> added = new ArrayList<>();
        fetched.forEach((key, posting) -> {
            JobPosting existing = stored.get(key);
            if (existing != null) existing.update(posting);
            else added.add(new JobPosting(posting));
        });
        postings.saveAll(added);

        List<JobPosting> gone = stored.values().stream()
                .filter(p -> !fetched.containsKey(p.getId()) && !result.unchanged().contains(p.getId()))
                .toList();
        postings.deleteAllInBatch(gone);

        int count = stored.size() + added.size() - gone.size();
        BoardScan scan = scans.findById(boardKey).orElseGet(() -> new BoardScan(boardKey));
        scan.succeeded(at, count);
        scans.save(scan);
        return count;
    }

    @Transactional
    public void saveFailure(String boardKey, String message, Instant at) {
        BoardScan scan = scans.findById(boardKey).orElseGet(() -> new BoardScan(boardKey));
        scan.failed(at, message);
        scans.save(scan);
    }
}
