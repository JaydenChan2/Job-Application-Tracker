package com.jobtracker.worker.store;

import java.util.Collection;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

interface BoardScanRepository extends JpaRepository<BoardScan, String> {

    @Modifying
    @Query("delete from BoardScan s where s.boardKey not in :boardKeys")
    int deleteOthers(Collection<String> boardKeys);
}
