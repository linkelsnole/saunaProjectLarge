package com.example.modbus_api.controller;

import com.example.modbus_api.service.ModbusClientAdapter;
import com.example.modbus_api.service.ModbusRegisterMap;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.web.server.ResponseStatusException;
import java.nio.file.Path;
import java.util.*;
import static com.example.modbus_api.service.ModbusConstants.SAUNA_PLC;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class FilterCalibrationTest {
    @TempDir Path dir;
    @Test void savesEachFilterSeparatelyAndPreservesHistoryOnRejectedRequests() throws Exception {
        ModbusClientAdapter plc = mock(ModbusClientAdapter.class);
        JdbcTemplate db = new JdbcTemplate(new DriverManagerDataSource("jdbc:sqlite:" + dir.resolve("filters.db")));
        FilterCalibrationController controller = new FilterCalibrationController(plc, db);
        controller.initialize();
        assertTrue(controller.list().isEmpty());
        int state = ModbusRegisterMap.AGGREGATE_STATE;
        Map<Integer,Integer> words = new HashMap<>();
        words.put(state, 1);
        for (int register : Arrays.asList(0x052C,0x052E)) {
            float clean = register == 0x052C ? 8.1f : 9.2f;
            words.put(register, ModbusRegisterMap.floatLowWord(clean));
            words.put(register+1, ModbusRegisterMap.floatHighWord(clean));
            when(plc.readRegisters(SAUNA_PLC, Arrays.asList(state,register,register+1))).thenReturn(words);
        }
        controller.calibrate("supply");
        List<Map<String,Object>> saved = controller.calibrate("exhaust");
        assertEquals(2,saved.size());
        assertEquals(242, ((Number)saved.get(0).get("dirtyPa")).doubleValue(), 0.0001);
        assertEquals(81, ((Number)saved.get(1).get("cleanPa")).doubleValue(), 0.0001);
        assertEquals(231, ((Number)saved.get(1).get("dirtyPa")).doubleValue(), 0.0001);
        assertTrue(((Number)saved.get(1).get("calibratedAt")).longValue()>0);
        for (Integer status : Arrays.asList(0,8,16,32,64,128,512,null)) {
            words.put(state,status);
            assertThrows(ResponseStatusException.class, () -> controller.calibrate("supply"));
        }
        words.put(state,1);
        words.remove(0x052D);
        assertThrows(ResponseStatusException.class, () -> controller.calibrate("supply"));
        assertEquals(saved, new FilterCalibrationController(plc,db).list());
    }

    @Test void invalidPressureAndMissingWordsNeverReplaceTheLastGoodReading() throws Exception {
        ModbusClientAdapter plc = mock(ModbusClientAdapter.class);
        FilterCalibrationController controller = new FilterCalibrationController(plc,
                new JdbcTemplate(new DriverManagerDataSource("jdbc:sqlite:" + dir.resolve("pressure.db"))));
        controller.initialize();
        int state = ModbusRegisterMap.AGGREGATE_STATE;
        int address = 0x052E;
        Map<Integer,Integer> words = new HashMap<>();
        words.put(state,1);
        when(plc.readRegisters(SAUNA_PLC, Arrays.asList(state,address,address+1))).thenReturn(words);
        for (float clean : new float[]{0, 12.25f}) {
            words.put(address,ModbusRegisterMap.floatLowWord(clean));
            words.put(address+1,ModbusRegisterMap.floatHighWord(clean));
            long before = System.currentTimeMillis();
            List<Map<String,Object>> rows = controller.calibrate("exhaust");
            assertEquals(1, rows.size());
            Map<String,Object> row = rows.get(0);
            long time = ((Number)row.get("calibratedAt")).longValue();
            assertTrue(time >= before && time <= System.currentTimeMillis());
            assertEquals(clean * 10.0,row.get("cleanPa"));
            assertEquals(clean * 10.0 + 150.0,row.get("dirtyPa"));
        }
        List<Map<String,Object>> original = controller.list();
        for (float invalid : new float[]{-2f,Float.NaN,Float.POSITIVE_INFINITY,Float.NEGATIVE_INFINITY}) {
            words.put(address,ModbusRegisterMap.floatLowWord(invalid));
            words.put(address+1,ModbusRegisterMap.floatHighWord(invalid));
            assertThrows(ResponseStatusException.class, () -> controller.calibrate("exhaust"));
        }
        words.remove(address);
        assertThrows(ResponseStatusException.class, () -> controller.calibrate("exhaust"));
        assertThrows(ResponseStatusException.class, () -> controller.calibrate("other"));
        when(plc.readRegisters(SAUNA_PLC, Arrays.asList(state,address,address+1))).thenThrow(new java.io.IOException("offline"));
        assertThrows(java.io.IOException.class, () -> controller.calibrate("exhaust"));
        assertEquals(original,controller.list());
    }
}
