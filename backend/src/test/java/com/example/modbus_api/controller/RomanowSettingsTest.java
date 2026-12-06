package com.example.modbus_api.controller;

import com.example.modbus_api.service.ModbusClientAdapter;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.junit.jupiter.api.Test;
import org.springframework.web.server.ResponseStatusException;
import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.Mockito.*;

class RomanowSettingsTest {
    private final ObjectMapper json = new ObjectMapper();
    private final ModbusClientAdapter gateway = mock(ModbusClientAdapter.class);
    private final RomanowSettingsController api = new RomanowSettingsController(gateway);
    private ObjectNode mail(String password) {
        return json.createObjectNode().put("mailHost","smtp.example.org").put("mailPort",465)
            .put("mailBox","from@example.org").put("mailToSend","to@example.org").put("mailPass",password)
            .put("mailSecur","ssl/tls").put("mailNotifycation",false);
    }
    @Test void neverReturnsPasswordOrWritesMaskedPlaceholder() throws Exception {
        when(gateway.settingsRequest("/api/mail/box/get",false,null)).thenAnswer(i -> mail("*****"));
        assertFalse(api.readMail().has("mailPass"));
        assertThrows(ResponseStatusException.class, () -> api.saveMail(mail("")));
        verify(gateway,never()).settingsRequest(eq("/api/mail/box"),eq(true),any());
    }
    @Test void savingBoxKeepsPasswordAndUsesSeparateEnableOperation() throws Exception {
        when(gateway.settingsRequest("/api/mail/box/get",false,null)).thenAnswer(i -> mail("fixture-secret"));
        ObjectNode result = api.saveMail(mail("").put("mailNotifycation",true));
        verify(gateway).settingsRequest("/api/mail/box",true,mail("fixture-secret"));
        assertFalse(result.has("mailPass"));
        api.enable(true);
        verify(gateway).settingsRequest("/api/mail/enable?enable=true",true,null);
    }
    @Test void rejectsIncompleteRowsBeforeWriting() {
        assertThrows(ResponseStatusException.class,() -> api.importSettings(json.createArrayNode().addObject()));
        verifyNoInteractions(gateway);
    }
}
