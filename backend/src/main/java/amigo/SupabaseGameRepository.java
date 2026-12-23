package amigo;

import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

/**
 * Almacenamiento en Supabase usando su API REST (PostgREST) con la clave secreta.
 * Sin dependencias: solo java.net.http. La clave secreta vive únicamente en este backend.
 *
 * Tablas: ver supabase/schema.sql
 */
final class SupabaseGameRepository implements GameRepository {

    private static final Pattern SAFE_ID = Pattern.compile("^[A-Za-z0-9_-]{1,64}$");

    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(8)).build();
    private final String base;
    private final String key;

    SupabaseGameRepository(String supabaseUrl, String secretKey) {
        String u = supabaseUrl.trim();
        while (u.endsWith("/")) u = u.substring(0, u.length() - 1);
        this.base = u + "/rest/v1";
        this.key = secretKey.trim();
    }

    // ------------------------------------------------------------------ operaciones

    @Override
    public void insert(Game g) {
        send("POST", "/games", Json.write(gameRow(g)), "return=minimal");
        try {
            List<Object> rows = new ArrayList<>();
            for (int i = 0; i < g.participants.size(); i++) rows.add(participantRow(g, g.participants.get(i), i));
            send("POST", "/participants", Json.write(rows), "return=minimal");
        } catch (RuntimeException e) {
            // Compensación: que no quede un sorteo a medias (los participantes se borran en cascada).
            try { send("DELETE", "/games?id=eq." + enc(g.id), null, "return=minimal"); } catch (RuntimeException ignored) { }
            throw e;
        }
    }

    @Override
    @SuppressWarnings("unchecked")
    public Game find(String id) {
        if (id == null || !SAFE_ID.matcher(id).matches()) return null;
        String body = send("GET", "/games?id=eq." + enc(id) + "&select=*,participants(*)", null, null);
        List<Object> rows = (List<Object>) Json.parse(body);
        return rows.isEmpty() ? null : fromRow((Map<String, Object>) rows.get(0));
    }

    @Override
    public boolean claimDraw(String gameId, String participantId, String token, long drawnAt) {
        requireSafe(gameId, participantId);
        Map<String, Object> patch = new LinkedHashMap<>();
        patch.put("token", token);
        patch.put("drawn_at", Instant.ofEpochMilli(drawnAt).toString());
        // «token is null» en el filtro hace que el UPDATE sea atómico: solo uno gana si hay carreras.
        String body = send("PATCH",
                "/participants?game_id=eq." + enc(gameId) + "&id=eq." + enc(participantId) + "&token=is.null",
                Json.write(patch), "return=representation");
        return !((List<?>) Json.parse(body)).isEmpty();
    }

    @Override
    public void clearDraw(String gameId, String participantId) {
        requireSafe(gameId, participantId);
        Map<String, Object> patch = new LinkedHashMap<>();
        patch.put("token", null);
        patch.put("drawn_at", null);
        send("PATCH", "/participants?game_id=eq." + enc(gameId) + "&id=eq." + enc(participantId),
                Json.write(patch), "return=minimal");
    }

    @Override
    @SuppressWarnings("unchecked")
    public List<Game> listByOwner(String ownerId) {
        requireSafe(ownerId);
        return list("&owner_id=eq." + enc(ownerId));
    }

    @Override
    public List<Game> listAll() {
        return list("");
    }

    @SuppressWarnings("unchecked")
    private List<Game> list(String filter) {
        String body = send("GET", "/games?select=*,participants(*)&order=created_at.desc&limit=1000" + filter, null, null);
        List<Game> out = new ArrayList<>();
        for (Object o : (List<Object>) Json.parse(body)) out.add(fromRow((Map<String, Object>) o));
        return out;
    }

    @Override
    public void updateGame(Game g) {
        requireSafe(g.id);
        Map<String, Object> patch = new LinkedHashMap<>();
        patch.put("title", g.title);
        patch.put("budget_min", g.budgetMin);
        patch.put("budget_max", g.budgetMax);
        patch.put("budget", g.budget);
        patch.put("themes", new ArrayList<>(g.themes));
        send("PATCH", "/games?id=eq." + enc(g.id), Json.write(patch), "return=minimal");
    }

    @Override
    public void updateParticipant(String gameId, String participantId, String name, String theme) {
        requireSafe(gameId, participantId);
        Map<String, Object> patch = new LinkedHashMap<>();
        patch.put("name", name);
        patch.put("theme", theme);
        send("PATCH", "/participants?game_id=eq." + enc(gameId) + "&id=eq." + enc(participantId),
                Json.write(patch), "return=minimal");
    }

    @Override
    public boolean delete(String id) {
        requireSafe(id);
        String body = send("DELETE", "/games?id=eq." + enc(id) + "&select=id", null, "return=representation");
        return !((List<?>) Json.parse(body)).isEmpty();
    }

    @Override
    public void ping() {
        send("GET", "/games?select=id&limit=1", null, null);
    }

    @Override
    public int purgeOlderThan(long cutoff) {
        String body = send("DELETE", "/games?created_at=lt." + Instant.ofEpochMilli(cutoff) + "&select=id",
                null, "return=representation");
        return ((List<?>) Json.parse(body)).size();
    }

    // ------------------------------------------------------------------ mapeo filas <-> modelo

    private static Map<String, Object> gameRow(Game g) {
        Map<String, Object> r = new LinkedHashMap<>();
        r.put("id", g.id);
        r.put("admin_token", g.adminToken);
        r.put("owner_id", g.ownerId);
        r.put("owner_email", g.ownerEmail);
        r.put("title", g.title);
        r.put("mode", g.mode.name());
        r.put("budget_min", g.budgetMin);
        r.put("budget_max", g.budgetMax);
        r.put("budget", g.budget);
        r.put("themes", new ArrayList<>(g.themes));
        r.put("created_at", Instant.ofEpochMilli(g.createdAt).toString());
        return r;
    }

    private static Map<String, Object> participantRow(Game g, Game.Participant p, int position) {
        Map<String, Object> r = new LinkedHashMap<>();
        r.put("game_id", g.id);
        r.put("id", p.id);
        r.put("position", position);
        r.put("name", p.name);
        r.put("target_id", p.targetId);
        r.put("theme", p.theme);
        r.put("token", null);
        r.put("drawn_at", null);
        return r;
    }

    @SuppressWarnings("unchecked")
    private static Game fromRow(Map<String, Object> r) {
        Game g = new Game();
        g.id = (String) r.get("id");
        g.adminToken = (String) r.get("admin_token");
        g.ownerId = (String) r.get("owner_id");
        g.ownerEmail = (String) r.get("owner_email");
        g.title = (String) r.get("title");
        g.mode = Game.Mode.valueOf((String) r.get("mode"));
        g.budget = (String) r.get("budget");
        g.budgetMin = r.get("budget_min") instanceof Number n ? n.doubleValue() : null;
        g.budgetMax = r.get("budget_max") instanceof Number n ? n.doubleValue() : null;
        g.createdAt = millis(r.get("created_at"));
        if (r.get("themes") instanceof List<?> ts) for (Object t : ts) g.themes.add((String) t);

        List<Map<String, Object>> ps = new ArrayList<>();
        if (r.get("participants") instanceof List<?> l) for (Object o : l) ps.add((Map<String, Object>) o);
        ps.sort(Comparator.comparingLong(m -> m.get("position") instanceof Number n ? n.longValue() : 0L));
        for (Map<String, Object> pm : ps) {
            Game.Participant p = new Game.Participant();
            p.id = (String) pm.get("id");
            p.name = (String) pm.get("name");
            p.targetId = (String) pm.get("target_id");
            p.theme = (String) pm.get("theme");
            p.token = (String) pm.get("token");
            p.drawnAt = millis(pm.get("drawn_at"));
            g.participants.add(p);
        }
        return g;
    }

    private static long millis(Object ts) {
        return ts instanceof String s ? OffsetDateTime.parse(s).toInstant().toEpochMilli() : 0L;
    }

    // ------------------------------------------------------------------ HTTP

    private static void requireSafe(String... ids) {
        for (String id : ids)
            if (id == null || !SAFE_ID.matcher(id).matches()) throw new StorageException("Identificador no válido");
    }

    private static String enc(String s) { return URLEncoder.encode(s, StandardCharsets.UTF_8); }

    /** Lanza la petición y devuelve el cuerpo. Reintenta una vez las lecturas si hay fallo de red o 5xx. */
    private String send(String method, String pathAndQuery, String body, String prefer) {
        HttpRequest.Builder b = HttpRequest.newBuilder(URI.create(base + pathAndQuery))
                .timeout(Duration.ofSeconds(15))
                .header("apikey", key)
                .header("Accept", "application/json");
        // Las claves nuevas (sb_secret_…) no son JWT y van solo en «apikey».
        // Las claves antiguas (service_role) sí son JWT y se aceptan también como Bearer.
        if (key.startsWith("eyJ")) b.header("Authorization", "Bearer " + key);
        if (prefer != null) b.header("Prefer", prefer);
        if (body != null) b.header("Content-Type", "application/json");
        b.method(method, body == null ? HttpRequest.BodyPublishers.noBody() : HttpRequest.BodyPublishers.ofString(body));
        HttpRequest req = b.build();

        int attempts = method.equals("GET") ? 2 : 1;
        for (int i = 1; ; i++) {
            try {
                HttpResponse<String> res = http.send(req, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
                int code = res.statusCode();
                if (code >= 500 && i < attempts) continue;
                if (code >= 400) throw new StorageException("Supabase respondió " + code + " a " + method + " " + path(pathAndQuery) + ": " + abbreviate(res.body()));
                return res.body() == null ? "" : res.body();
            } catch (IOException e) {
                if (i < attempts) continue;
                throw new StorageException("No se pudo contactar con Supabase (" + e.getClass().getSimpleName() + ": " + e.getMessage() + ")", e);
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
                throw new StorageException("Petición interrumpida", e);
            }
        }
    }

    private static String path(String pathAndQuery) {
        int q = pathAndQuery.indexOf('?');
        return q < 0 ? pathAndQuery : pathAndQuery.substring(0, q);
    }

    private static String abbreviate(String s) {
        if (s == null) return "";
        return s.length() > 300 ? s.substring(0, 300) + "…" : s;
    }
}
