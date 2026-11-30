package com.example.modbus_api.controller;

import com.example.modbus_api.service.ModbusClientAdapter;
import com.example.modbus_api.service.ModbusRegisterMap;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

import javax.annotation.PostConstruct;
import java.io.IOException;
import java.util.Arrays;
import java.util.List;
import java.util.Map;

import static com.example.modbus_api.service.ModbusConstants.SAUNA_PLC;

@RestController
@RequestMapping("/api/v1/devices/filter-calibrations")
public class FilterCalibrationController {
    private static final String UNIT = "large";
    private final ModbusClientAdapter plc;
    private final JdbcTemplate db;

    public FilterCalibrationController(ModbusClientAdapter plc, JdbcTemplate db) {
        this.plc = plc;
        this.db = db;
    }

    @PostConstruct
    void initialize() {
        db.execute("CREATE TABLE IF NOT EXISTS filter_calibrations(unit TEXT NOT NULL, filter TEXT NOT NULL," +
                " calibrated_at INTEGER NOT NULL, clean_pa REAL NOT NULL, dirty_pa REAL NOT NULL, PRIMARY KEY(unit,filter))");
    }

    @GetMapping
    @PreAuthorize("isAuthenticated()")
    public List<Map<String,Object>> list() {
        return db.queryForList("SELECT filter, calibrated_at AS calibratedAt, clean_pa AS cleanPa, dirty_pa AS dirtyPa" +
                " FROM filter_calibrations WHERE unit=? ORDER BY filter", UNIT);
    }

    @PostMapping("/{filter}")
    @PreAuthorize("hasAnyRole('ADMIN','USER')")
    public List<Map<String,Object>> calibrate(@PathVariable String filter) throws IOException {
        final int register;
        switch (filter) {
            case "supply": register = ModbusRegisterMap.FILTER_IN_SETPOINT; break; // PFilterIn, Pa, low word first
            case "exhaust": register = ModbusRegisterMap.FILTER_OUT_SETPOINT; break; // PFilterOut
            default: throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Неизвестный фильтр");
        }
        synchronized (plc) {
            int state = ModbusRegisterMap.AGGREGATE_STATE;
            Map<Integer,Integer> values = plc.readRegisters(SAUNA_PLC, Arrays.asList(state, register, register + 1));
            if (!Integer.valueOf(1).equals(values.get(state)))
                throw new ResponseStatusException(HttpStatus.CONFLICT, "Для калибровки выключите установку");
            Double clean = ModbusRegisterMap.decodeFloat(values.get(register), values.get(register + 1));
            if (clean == null || clean < 0)
                throw new ResponseStatusException(HttpStatus.SERVICE_UNAVAILABLE, "Давление фильтра недоступно");
            db.update("INSERT INTO filter_calibrations(unit,filter,calibrated_at,clean_pa,dirty_pa) VALUES(?,?,?,?,?)" +
                    " ON CONFLICT(unit,filter) DO UPDATE SET calibrated_at=excluded.calibrated_at," +
                    " clean_pa=excluded.clean_pa,dirty_pa=excluded.dirty_pa",
                    UNIT, filter, System.currentTimeMillis(), clean, clean + 150);
            return list();
        }
    }
}
