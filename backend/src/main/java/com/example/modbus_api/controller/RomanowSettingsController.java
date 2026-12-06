package com.example.modbus_api.controller;

import com.example.modbus_api.service.ModbusClientAdapter;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.node.ObjectNode;
import java.io.IOException;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController
@RequestMapping("/api/v1/admin/controller")
@PreAuthorize("hasRole('ADMIN')")
public class RomanowSettingsController {
    private final ModbusClientAdapter gateway;
    public RomanowSettingsController(ModbusClientAdapter gateway) { this.gateway = gateway; }

    private JsonNode call(String path, boolean write, JsonNode body) {
        try { return gateway.settingsRequest(path, write, body); }
        catch (IOException ex) { throw new ResponseStatusException(HttpStatus.BAD_GATEWAY,
                "Запрос к DataServer не выполнен. Проверьте соединение и поддержку API 111.01."); }
    }

    private ObjectNode mailbox() {
        JsonNode value = call("/api/mail/box/get", false, null);
        if (!value.isObject() || !value.path("mailHost").isTextual() ||
                !value.path("mailNotifycation").isBoolean()) {
            throw new ResponseStatusException(HttpStatus.BAD_GATEWAY, "Некорректный ответ почтового сервера");
        }
        return (ObjectNode)value;
    }
    @GetMapping("/mail")
    public ObjectNode readMail() {
        ObjectNode mail = mailbox();
        mail.remove("mailPass");
        return mail;
    }
    @PostMapping("/mail")
    public synchronized ObjectNode saveMail(@RequestBody ObjectNode input) {
        ObjectNode mail = mailbox();
        for (String field : new String[]{"mailHost","mailBox","mailSecur","mailToSend"}) {
            if (!input.path(field).isTextual() || input.path(field).asText().trim().isEmpty())
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Заполните параметры почты");
            mail.set(field,input.get(field));
        }
        int port = input.path("mailPort").asInt();
        if (port < 1 || port > 65535) throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Проверьте порт");
        mail.put("mailPort",port);
        String password = input.path("mailPass").asText("");
        if (!password.isEmpty()) mail.put("mailPass",password);
        else if (mail.path("mailPass").asText("").matches("[*•]*"))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Введите пароль SMTP для сохранения");
        call("/api/mail/box",true,mail);
        return readMail();
    }
    @PostMapping("/mail/enable")
    public synchronized ObjectNode enable(@RequestParam boolean enable) {
        call("/api/mail/enable?enable="+enable,true,null);
        return readMail();
    }
    @GetMapping("/settings")
    public JsonNode exportSettings() { return call("/api/ess2/module/settings/export",false,null); }
    @PostMapping("/settings")
    public JsonNode importSettings(@RequestBody JsonNode rows) {
        if (!rows.isArray() || rows.size()==0 || rows.size()>10000)
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Некорректный список уставок");
        for (JsonNode row : rows) {
            if (!row.path("moduleName").isTextual() || !row.path("regName").isTextual() ||
                !row.path("regNum").isInt() || !row.path("regValue").isInt() || !row.path("savedRegValue").isInt())
                throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Некорректная уставка");
        }
        return call("/api/ess2/module/settings/import",true,rows);
    }
}
