package com.example.modbus_api.controller;

import com.example.modbus_api.security.model.AppUser;
import com.example.modbus_api.security.repository.UserRepository;
import com.example.modbus_api.security.repository.RefreshTokenRepository;
import com.example.modbus_api.service.PasswordChanges;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import javax.annotation.PostConstruct;
import javax.validation.Valid;
import javax.validation.constraints.*;
import java.nio.charset.StandardCharsets;
import java.util.*;

@RestController
@RequestMapping("/api/v1")
@PreAuthorize("isAuthenticated()")
public class AccountController {
    private final JdbcTemplate db;
    private final UserRepository users;
    private final PasswordEncoder encoder;
    private final RefreshTokenRepository sessions;
    private final PasswordChanges changes;

    public AccountController(JdbcTemplate db, UserRepository users, PasswordEncoder encoder,
                             RefreshTokenRepository sessions, PasswordChanges changes) {
        this.db = db;
        this.users = users;
        this.encoder = encoder;
        this.sessions = sessions;
        this.changes = changes;
    }

    @PostConstruct
    public void initialize() {
        db.execute("CREATE TABLE IF NOT EXISTS web_account_profile(user_id INTEGER PRIMARY KEY REFERENCES app_users(id) ON DELETE CASCADE,full_name TEXT NOT NULL,phone TEXT NOT NULL,email TEXT NOT NULL)");
        db.execute("CREATE TABLE IF NOT EXISTS web_mail_settings(id INTEGER PRIMARY KEY CHECK(id=1),host TEXT NOT NULL,port INTEGER NOT NULL,login TEXT NOT NULL,password TEXT NOT NULL,recipients TEXT NOT NULL)");
    }

    public static class Contacts {
        @NotNull @Size(max=160) public String fullName = "";
        @NotNull @Size(max=40) public String phone = "";
        @NotNull @Email @Size(max=254) public String email = "";
    }

    public static class Password {
        @NotNull public String currentPassword;
        @NotNull @Size(min=6,max=72) public String newPassword;
    }

    public static class Mail {
        @NotBlank @Size(max=253) public String host;
        @Min(1) @Max(65535) public int port = 587;
        @NotNull @Size(max=254) public String login = "";
        @Size(max=1024) public String password;
        @NotNull @Size(max=5) public List<@NotBlank @Email @Size(max=254) String> recipients = new ArrayList<>();
    }

    private AppUser self(Authentication actor) {
        return users.findByUsername(actor.getName()).orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED));
    }

    @GetMapping("/account/profile")
    public Contacts profile(Authentication actor) {
        List<Contacts> rows = db.query("SELECT full_name,phone,email FROM web_account_profile WHERE user_id=?", (r,i) -> {
            Contacts p = new Contacts();
            p.fullName = r.getString(1); p.phone = r.getString(2); p.email = r.getString(3);
            return p;
        }, self(actor).getId());
        return rows.isEmpty() ? new Contacts() : rows.get(0);
    }

    @PutMapping("/account/profile")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void saveProfile(Authentication actor, @Valid @RequestBody Contacts data) {
        db.update("INSERT INTO web_account_profile(user_id,full_name,phone,email) VALUES(?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET full_name=excluded.full_name,phone=excluded.phone,email=excluded.email",
                self(actor).getId(), data.fullName.trim(), data.phone.trim(), data.email.trim());
    }

    @Transactional
    @PostMapping("/account/password")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void password(Authentication actor, @Valid @RequestBody Password data) {
        AppUser user = self(actor);
        if (!encoder.matches(data.currentPassword,user.getPassword()))
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Неверный текущий пароль");
        if (data.newPassword.getBytes(StandardCharsets.UTF_8).length > 72)
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST,"Пароль длиннее 72 байт");
        int updated = db.update("UPDATE app_users SET password=? WHERE id=? AND password=?",
                encoder.encode(data.newPassword),user.getId(),user.getPassword());
        if (updated != 1) throw new ResponseStatusException(HttpStatus.CONFLICT,"Пароль уже изменился");
        sessions.deleteByUserId(user.getId());
        sessions.flush();
        changes.record(user.getUsername());
    }

    @PreAuthorize("hasRole('ADMIN')")
    @GetMapping("/admin/mail")
    public Map<String,Object> mail() {
        Map<String,Object> result = new LinkedHashMap<>();
        result.put("host",""); result.put("port",587); result.put("login","");
        result.put("hasPassword",false); result.put("recipients",Collections.emptyList());
        db.query("SELECT host,port,login,password != '',recipients FROM web_mail_settings WHERE id=1", r -> {
            result.put("host",r.getString(1)); result.put("port",r.getInt(2)); result.put("login",r.getString(3));
            result.put("hasPassword",r.getBoolean(4));
            String addresses = r.getString(5);
            result.put("recipients",addresses.isEmpty() ? Collections.emptyList() : Arrays.asList(addresses.split("\n")));
        });
        return result;
    }

    @PreAuthorize("hasRole('ADMIN')")
    @PutMapping("/admin/mail")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    public void saveMail(@Valid @RequestBody Mail data) {
        db.update("INSERT INTO web_mail_settings(id,host,port,login,password,recipients) VALUES(1,?,?,?,coalesce(?,''),?) ON CONFLICT(id) DO UPDATE SET host=excluded.host,port=excluded.port,login=excluded.login,password=coalesce(?,web_mail_settings.password),recipients=excluded.recipients",
                data.host.trim(),data.port,data.login,data.password,String.join("\n",data.recipients),data.password);
    }
}
