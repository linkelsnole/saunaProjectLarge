package com.example.modbus_api.controller;

import com.example.modbus_api.dto.PhysicalScheduleDto.*;
import com.example.modbus_api.service.PhysicalScheduleService;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import java.util.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class ScheduleBackupTest {
    @Test void protectsLastCopyAndObservesWeeklyInterval() throws Exception {
        SingleConnectionDataSource source=new SingleConnectionDataSource("jdbc:sqlite::memory:",true);
        try {
            JdbcTemplate db=new JdbcTemplate(source);
            PhysicalScheduleService plc=mock(PhysicalScheduleService.class);
            ScheduleBackupController backup=new ScheduleBackupController(plc,db,new ObjectMapper());
            backup.init();
            List<Slot> slots=new ArrayList<>();
            for(int id=1; id<=20; id++) slots.add(new Slot(id,8192+32*(id-1),new ArrayList<>(Collections.nCopies(18,0))));
            List<Integer> row=slots.get(2).getValues();
            row.set(0,3);row.set(2,31);row.set(6,3072);
            Snapshot live=new Snapshot(slots,20,0L);
            when(plc.readAll()).thenReturn(live);
            backup.capture();
            assertTrue(backup.backup().containsKey("savedAt"));
            backup.capture();verify(plc,times(2)).readAll();
            db.update("UPDATE schedule_backup SET saved_at=1");
            String original=db.queryForObject("SELECT payload FROM schedule_backup",String.class);
            slots.get(3).getValues().set(2,null);
            backup.capture();
            slots.get(3).getValues().set(2,0);row.set(0,0);
            backup.capture();
            assertEquals(original,db.queryForObject("SELECT payload FROM schedule_backup",String.class));
            assertEquals(1L,db.queryForObject("SELECT saved_at FROM schedule_backup",Long.class).longValue());
        } finally {source.destroy();}
    }
}
