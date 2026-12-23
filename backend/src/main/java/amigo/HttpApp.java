package amigo;

import com.sun.net.httpserver.Headers;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;

/** Servidor HTTP: solo API REST bajo /api (el frontend se sirve aparte, como sitio estático). */
final class HttpApp {

    private static final int MAX_BODY = 64 * 1024;
    private static final int CREATE_LIMIT_PER_HOUR = 20;

    private final GameService service;
    private final Auth.Authenticator auth;
    private final Auth.Admins admins;
    private final HttpServer server;
    private final java.util.concurrent.ExecutorService executor;
    private final boolean trustProxy;
    private final Set<String> corsOrigins;
    private final Map<String, Deque<Long>> createLog = new ConcurrentHashMap<>();

    HttpApp(int port, GameService service, boolean trustProxy, Set<String> corsOrigins) throws IOException {
        this(port, service, trustProxy, corsOrigins, null, new Auth.Admins(Set.of()));
    }

    HttpApp(int port, GameService service, boolean trustProxy, Set<String> corsOrigins,
            Auth.Authenticator auth, Auth.Admins admins) throws IOException {
        this.service = service;
        this.auth = auth;
        this.admins = admins;
        this.trustProxy = trustProxy;
        this.corsOrigins = corsOrigins;
        this.server = HttpServer.create(new InetSocketAddress(port), 0);
        this.server.createContext("/", this::handle);
        this.executor = Executors.newFixedThreadPool(16);
        this.server.setExecutor(executor);
    }

    void start() { server.start(); }

    void stop() { server.stop(1); executor.shutdown(); }

    int port() { return server.getAddress().getPort(); }

    // ------------------------------------------------------------------ routing

    private void handle(HttpExchange ex) throws IOException {
        try {
            baseHeaders(ex);
            cors(ex);
            if (ex.getRequestMethod().equals("OPTIONS")) {      // preflight CORS
                ex.sendResponseHeaders(204, -1);
                return;
            }
            String path = ex.getRequestURI().getPath();
            if (path.equals("/")) {
                sendJson(ex, 200, Map.of("service", "amigo-invisible-api", "status", "ok"));
            } else if (path.startsWith("/api/")) {
                api(ex, path.substring(5));
            } else {
                throw new ApiException(404, "Recurso no encontrado.");
            }
        } catch (ApiException e) {
            sendJson(ex, e.status, Map.of("error", e.getMessage()));
        } catch (Json.JsonException e) {
            sendJson(ex, 400, Map.of("error", "La petición no es un JSON válido."));
        } catch (StorageException e) {
            System.err.println("Error de almacenamiento: " + e.getMessage());
            sendJson(ex, 503, Map.of("error", "No se pudo acceder al almacenamiento. Inténtalo de nuevo en un momento."));
        } catch (Exception e) {
            e.printStackTrace();
            try { sendJson(ex, 500, Map.of("error", "Error interno. Inténtalo de nuevo.")); } catch (Exception ignored) { }
        } finally {
            ex.close();
        }
    }

    private void api(HttpExchange ex, String path) throws IOException {
        String method = ex.getRequestMethod();
        String[] seg = path.split("/");

        // GET y HEAD: los monitores (UptimeRobot, etc.) comprueban con HEAD por defecto.
        boolean read = method.equals("GET") || method.equals("HEAD");
        if (path.equals("health") && read) {
            sendJson(ex, 200, Map.of("status", "ok"));
            return;
        }
        // Toca la base de datos: lo usa la tarea programada de GitHub para que Supabase no se pause.
        if (path.equals("keepalive") && read) {
            service.ping();
            sendJson(ex, 200, Map.of("status", "ok", "storage", "ok"));
            return;
        }
        // GET /api/me: quién soy (cuenta y si soy administrador)
        if (path.equals("me") && method.equals("GET")) {
            Auth.User u = requireUser(ex);
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", u.id());
            m.put("email", u.email());
            m.put("isAdmin", admins.isAdmin(u));
            sendJson(ex, 200, m);
            return;
        }
        // GET /api/my/games: «Mis sorteos»
        if (path.equals("my/games") && method.equals("GET")) {
            Auth.User u = requireUser(ex);
            sendJson(ex, 200, Map.of("games", summaries(service.listMine(u), false)));
            return;
        }
        // Panel de administración (solo el administrador)
        if (seg.length >= 2 && seg[0].equals("admin") && seg[1].equals("games")) {
            Auth.User u = requireUser(ex);
            if (!admins.isAdmin(u)) throw new ApiException(403, "Solo el administrador puede ver esto.");
            // GET /api/admin/games
            if (seg.length == 2 && method.equals("GET")) {
                sendJson(ex, 200, Map.of("games", summaries(service.listAll(), true)));
                return;
            }
            // GET /api/admin/games/{id}: incluye quién regala a quién
            if (seg.length == 3 && method.equals("GET")) {
                sendJson(ex, 200, assignmentsView(service.get(seg[2])));
                return;
            }
        }
        if (seg.length >= 1 && seg[0].equals("games")) {
            // POST /api/games
            if (seg.length == 1 && method.equals("POST")) { createGame(ex); return; }
            if (seg.length >= 2) {
                String id = seg[1];
                // GET /api/games/{id}
                if (seg.length == 2 && method.equals("GET")) { sendJson(ex, 200, publicView(service.get(id))); return; }
                // PATCH /api/games/{id}: editar datos y nombres (propietario o administrador)
                if (seg.length == 2 && method.equals("PATCH")) { updateGame(ex, id); return; }
                // DELETE /api/games/{id}
                if (seg.length == 2 && method.equals("DELETE")) {
                    service.delete(manageable(ex, id, false));
                    sendJson(ex, 200, Map.of("ok", true));
                    return;
                }
                // POST /api/games/{id}/draw
                if (seg.length == 3 && seg[2].equals("draw") && method.equals("POST")) { draw(ex, id); return; }
                // GET /api/games/{id}/admin
                if (seg.length == 3 && seg[2].equals("admin") && method.equals("GET")) {
                    sendJson(ex, 200, adminView(manageable(ex, id, true)));
                    return;
                }
                // POST /api/games/{id}/admin/allow-review
                if (seg.length == 4 && seg[2].equals("admin") && seg[3].equals("allow-review") && method.equals("POST")) {
                    Map<String, Object> body = readBody(ex);
                    service.allowReview(manageable(ex, id, true), str(body.get("participantId")));
                    sendJson(ex, 200, Map.of("ok", true));
                    return;
                }
            }
        }
        throw new ApiException(404, "Recurso no encontrado.");
    }

    // ------------------------------------------------------------------ endpoints

    private void createGame(HttpExchange ex) throws IOException {
        Auth.User owner = requireUser(ex);
        if (!allowCreate(owner.id()))
            throw new ApiException(429, "Has creado muchos sorteos seguidos. Espera un rato e inténtalo de nuevo.");
        Map<String, Object> b = readBody(ex);
        Game g = service.create(owner, str(b.get("title")), str(b.get("mode")),
                strList(b.get("participants")), strList(b.get("themes")),
                num(b.get("budgetMin")), num(b.get("budgetMax")));
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("id", g.id);
        out.put("adminToken", g.adminToken);
        sendJson(ex, 201, out);
    }

    private void updateGame(HttpExchange ex, String id) throws IOException {
        Game g = manageable(ex, id, false);
        Map<String, Object> b = readBody(ex);
        Map<String, String> names = null;
        if (b.get("names") != null) {
            if (!(b.get("names") instanceof Map<?, ?> nm)) throw new ApiException(400, "Datos no válidos.");
            names = new LinkedHashMap<>();
            for (Map.Entry<?, ?> e : nm.entrySet()) {
                if (!(e.getKey() instanceof String k) || !(e.getValue() instanceof String v)) throw new ApiException(400, "Datos no válidos.");
                names.put(k, v);
            }
        }
        boolean budgetGiven = b.containsKey("budgetMin") || b.containsKey("budgetMax");
        List<String> themes = b.get("themes") == null ? null : strList(b.get("themes"));
        service.update(g, str(b.get("title")), budgetGiven, num(b.get("budgetMin")), num(b.get("budgetMax")), themes, names);
        sendJson(ex, 200, adminView(g));
    }

    private void draw(HttpExchange ex, String id) throws IOException {
        Map<String, Object> b = readBody(ex);
        GameService.DrawResult r = service.draw(id, str(b.get("participantId")), str(b.get("token")));
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("participantName", r.participantName());
        out.put("targetName", r.targetName());
        out.put("theme", r.theme());
        out.put("budget", r.budget());
        out.put("token", r.token());
        out.put("firstTime", r.firstTime());
        sendJson(ex, 200, out);
    }

    /** Vista pública: nunca incluye quién regala a quién. */
    private Map<String, Object> publicView(Game g) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", g.id);
        m.put("title", g.title);
        m.put("mode", g.mode.name());
        m.put("budget", g.budget);
        m.put("budgetMin", g.budgetMin);
        m.put("budgetMax", g.budgetMax);
        m.put("drawnCount", g.drawnCount());
        m.put("participants", participantList(g));
        return m;
    }

    private Map<String, Object> adminView(Game g) {
        Map<String, Object> m = publicView(g);
        m.put("themes", new ArrayList<>(g.themes));
        m.put("createdAt", g.createdAt);
        return m;
    }

    /** Vista del administrador: incluye el reparto (quién regala a quién). Solo para /api/admin/games/{id}. */
    private Map<String, Object> assignmentsView(Game g) {
        Map<String, Object> m = adminView(g);
        m.put("ownerEmail", g.ownerEmail);
        List<Object> list = new ArrayList<>();
        for (Game.Participant p : g.participants) {
            Game.Participant t = g.participant(p.targetId);
            Map<String, Object> pm = new LinkedHashMap<>();
            pm.put("id", p.id);
            pm.put("name", p.name);
            pm.put("drawn", p.drawn());
            pm.put("targetId", p.targetId);
            pm.put("targetName", t == null ? null : t.name);
            pm.put("theme", p.theme);
            list.add(pm);
        }
        m.put("participants", list);
        return m;
    }

    /** Resumen para listados. El token de organizador solo se entrega a quien ya puede gestionar el sorteo. */
    private List<Object> summaries(List<Game> games, boolean forAdmin) {
        List<Object> out = new ArrayList<>();
        for (Game g : games) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", g.id);
            m.put("adminToken", g.adminToken);
            m.put("title", g.title);
            m.put("mode", g.mode.name());
            m.put("budget", g.budget);
            m.put("createdAt", g.createdAt);
            m.put("participantCount", g.participants.size());
            m.put("drawnCount", g.drawnCount());
            if (forAdmin) m.put("ownerEmail", g.ownerEmail);
            out.add(m);
        }
        return out;
    }

    private List<Object> participantList(Game g) {
        List<Object> list = new ArrayList<>();
        for (Game.Participant p : g.participants) {
            Map<String, Object> pm = new LinkedHashMap<>();
            pm.put("id", p.id);
            pm.put("name", p.name);
            pm.put("drawn", p.drawn());
            list.add(pm);
        }
        return list;
    }

    // ------------------------------------------------------------------ cuentas

    /** Usuario de la cabecera «Authorization: Bearer …»; 401 si falta o no es válido. */
    private Auth.User requireUser(HttpExchange ex) {
        String h = ex.getRequestHeaders().getFirst("Authorization");
        if (h == null || !h.regionMatches(true, 0, "Bearer ", 0, 7) || h.length() < 8)
            throw new ApiException(401, "Inicia sesión para continuar.");
        if (auth == null) throw new ApiException(503, "Las cuentas no están configuradas en el servidor.");
        Auth.User u = auth.verify(h.substring(7).trim());
        if (u == null) throw new ApiException(401, "Tu sesión ha caducado. Vuelve a iniciar sesión.");
        return u;
    }

    /**
     * Sorteo que quien llama puede gestionar: con el enlace de organizador (X-Admin-Token, sorteos antiguos
     * y enlaces ya compartidos), o con sesión iniciada siendo su propietario o el administrador.
     *
     * @param allowToken si el enlace de organizador basta (el borrado y la edición exigen cuenta)
     */
    private Game manageable(HttpExchange ex, String id, boolean allowToken) {
        String adminToken = ex.getRequestHeaders().getFirst("X-Admin-Token");
        if (allowToken && adminToken != null) return service.admin(id, adminToken);
        Auth.User u = requireUser(ex);
        Game g = service.get(id);
        boolean owner = g.ownerId != null && g.ownerId.equals(u.id());
        if (!owner && !admins.isAdmin(u)) throw new ApiException(403, "No tienes permiso sobre este sorteo.");
        return g;
    }

    // ------------------------------------------------------------------ cabeceras

    private void baseHeaders(HttpExchange ex) {
        Headers h = ex.getResponseHeaders();
        h.set("X-Content-Type-Options", "nosniff");
        h.set("Referrer-Policy", "no-referrer");
        h.set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'");
    }

    /** CORS: solo se responde a los orígenes configurados en CORS_ORIGINS (el frontend). */
    private void cors(HttpExchange ex) {
        String origin = ex.getRequestHeaders().getFirst("Origin");
        if (origin == null) return;
        boolean any = corsOrigins.contains("*");
        if (!any && !corsOrigins.contains(origin)) return;
        Headers h = ex.getResponseHeaders();
        h.set("Access-Control-Allow-Origin", any ? "*" : origin);
        h.add("Vary", "Origin");
        h.set("Access-Control-Allow-Methods", "GET, POST, PATCH, DELETE, OPTIONS");
        h.set("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Admin-Token");
        h.set("Access-Control-Max-Age", "86400");
    }

    // ------------------------------------------------------------------ utilidades

    private Map<String, Object> readBody(HttpExchange ex) throws IOException {
        byte[] raw;
        try (InputStream in = ex.getRequestBody()) { raw = in.readNBytes(MAX_BODY + 1); }
        if (raw.length > MAX_BODY) throw new ApiException(413, "La petición es demasiado grande.");
        if (raw.length == 0) return new LinkedHashMap<>();
        Object v = Json.parse(new String(raw, StandardCharsets.UTF_8));
        if (!(v instanceof Map<?, ?>)) throw new ApiException(400, "La petición debe ser un objeto JSON.");
        @SuppressWarnings("unchecked") Map<String, Object> m = (Map<String, Object>) v;
        return m;
    }

    private static String str(Object o) {
        if (o == null) return null;
        if (o instanceof String s) return s;
        throw new ApiException(400, "Datos no válidos.");
    }

    private static Double num(Object o) {
        if (o == null) return null;
        if (o instanceof Number n) return n.doubleValue();
        throw new ApiException(400, "Datos no válidos.");
    }

    private static List<String> strList(Object o) {
        if (o == null) return new ArrayList<>();
        if (!(o instanceof List<?> l)) throw new ApiException(400, "Datos no válidos.");
        List<String> out = new ArrayList<>();
        for (Object x : l) {
            if (!(x instanceof String s)) throw new ApiException(400, "Datos no válidos.");
            out.add(s);
        }
        return out;
    }

    private String clientIp(HttpExchange ex) {
        if (trustProxy) {
            String xff = ex.getRequestHeaders().getFirst("X-Forwarded-For");
            if (xff != null && !xff.isBlank()) return xff.split(",")[0].trim();
        }
        return ex.getRemoteAddress().getAddress().getHostAddress();
    }

    private boolean allowCreate(String ip) {
        long now = System.currentTimeMillis();
        if (createLog.size() > 10_000) createLog.clear();
        Deque<Long> q = createLog.computeIfAbsent(ip, k -> new ArrayDeque<>());
        synchronized (q) {
            while (!q.isEmpty() && now - q.peekFirst() > 3_600_000L) q.pollFirst();
            if (q.size() >= CREATE_LIMIT_PER_HOUR) return false;
            q.addLast(now);
            return true;
        }
    }

    private void sendJson(HttpExchange ex, int status, Object body) throws IOException {
        byte[] data = Json.write(body).getBytes(StandardCharsets.UTF_8);
        ex.getResponseHeaders().set("Content-Type", "application/json; charset=utf-8");
        ex.getResponseHeaders().set("Cache-Control", "no-store");
        if (ex.getRequestMethod().equals("HEAD")) {          // HEAD: mismas cabeceras, sin cuerpo
            ex.sendResponseHeaders(status, -1);
            return;
        }
        ex.sendResponseHeaders(status, data.length);
        try (OutputStream os = ex.getResponseBody()) { os.write(data); }
    }
}
