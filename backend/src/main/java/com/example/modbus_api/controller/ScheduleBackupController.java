package com.example.modbus_api.controller;

import com.example.modbus_api.dto.PhysicalScheduleDto.Slot;
import com.example.modbus_api.dto.PhysicalScheduleDto.Snapshot;
import com.example.modbus_api.service.PhysicalScheduleService;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import javax.annotation.PostConstruct;
import java.io.IOException;
import java.util.*;

@RestController
@RequestMapping("/api/v1/devices/physical-schedules/backup")
public class ScheduleBackupController {
    private static final Logger LOG = LoggerFactory.getLogger(ScheduleBackupController.class);
    private static final long WEEK = 7L * 24 * 3600 * 1000;
    private final PhysicalScheduleService schedules;
    private final JdbcTemplate db;
    private final ObjectMapper json;
    public ScheduleBackupController(PhysicalScheduleService schedules, JdbcTemplate db, ObjectMapper json) {
        this.schedules = schedules;
        this.db = db;
        this.json = json;
    }
    @PostConstruct
    public void init() {
        db.execute("CREATE TABLE IF NOT EXISTS schedule_backup (id INTEGER PRIMARY KEY CHECK(id=1), saved_at INTEGER NOT NULL, payload TEXT NOT NULL)");
    }
    private static boolean validTime(int value) { return (value >> 8) < 24 && (value & 255) < 60; }

    static List<Slot> extract(Snapshot snapshot) {
        List<Slot> saved = new ArrayList<>();
        if (!Integer.valueOf(20).equals(snapshot.getReportedSlots()) || snapshot.getSlots().size()!=20) return Collections.emptyList();
        for (int i=0; i<20; i++) {
            Slot slot = snapshot.getSlots().get(i);
            List<Integer> values = slot.getValues();
            if (slot.getSlotId()!=i+1 || values.size()!=18 || values.contains(null)) return Collections.emptyList();
            int type = values.get(0);
            if (type<0 || type>5) return Collections.emptyList();
            if (i<2 || (type!=3 && type!=4)) continue;
            if ((type==3 && (values.get(2)==0 || values.get(2)>127)) || !validTime(values.get(5)) || !validTime(values.get(6)) || values.get(5).equals(values.get(6))) return Collections.emptyList();
            List<Integer> copy = new ArrayList<>(values);
            copy.set(1, values.get(1)&1);
            saved.add(new Slot(slot.getSlotId(), slot.getBaseAddress(), copy));
        }
        return saved;
    }
    @Scheduled(initialDelay=60000, fixedDelay=3600000)
    public void capture() throws IOException {
        List<Map<String,Object>> previous=db.queryForList("SELECT saved_at,payload FROM schedule_backup WHERE id=1");
        if (!previous.isEmpty() && System.currentTimeMillis()-((Number)previous.get(0).get("saved_at")).longValue()<WEEK) return;
        List<Slot> slots=extract(schedules.readAll());
        if (slots.isEmpty()) return;
        if (!previous.isEmpty()) {
            Set<Integer> ids = new HashSet<>();
            for (Slot slot : slots) ids.add(slot.getSlotId());
            for (JsonNode old : json.readTree((String)previous.get(0).get("payload"))) {
                if (!ids.contains(old.path("slotId").asInt())) return;
            }
        }
        if (!slots.equals(extract(schedules.readAll()))) return;
        db.update("INSERT OR REPLACE INTO schedule_backup(id,saved_at,payload) VALUES(1,?,?)",System.currentTimeMillis(),json.writeValueAsString(slots));
        LOG.info("Verified schedule backup saved ({} slots)",slots.size());
    }
    @GetMapping
    @PreAuthorize("hasRole('ADMIN')")
    public Map<String,Object> backup() throws IOException {
        List<Map<String,Object>> rows=db.queryForList("SELECT saved_at,payload FROM schedule_backup WHERE id=1");
        Map<String,Object> result=new HashMap<>();
        if (!rows.isEmpty()) {
            result.put("savedAt",rows.get(0).get("saved_at"));
            result.put("slots",json.readTree((String)rows.get(0).get("payload")));
        }
        return result;
    }
}
