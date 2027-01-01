package com.jobtracker.worker.store;

import java.time.Instant;
import java.util.Collection;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

interface JobPostingRepository extends JpaRepository<JobPosting, String> {

    record KeyVersion(String key, String version) {}

    List<JobPosting> findByBoardKey(String boardKey);

    @Query("select new com.jobtracker.worker.store.JobPostingRepository$KeyVersion(p.key, p.version)"
            + " from JobPosting p where p.boardKey = :boardKey")
    List<KeyVersion> findVersions(String boardKey);

    @Modifying
    @Query("delete from JobPosting p where p.postedAt < :cutoff or p.boardKey not in :boardKeys")
    int deleteOutdated(Collection<String> boardKeys, Instant cutoff);
}
