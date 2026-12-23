package amigo;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** Pruebas por HTTP de cuentas, permisos, edición, borrado y panel de administración. */
public final class AuthTest {
    private static int checks = 0;
    private static HttpClient http = HttpClient.newHttpClient();
    private static int port;

    private record Res(int status, Object json) {
        @SuppressWarnings("unchecked") Map<String, Object> map() { return (Map<String, Object>) json; }
        @SuppressWarnings("unchecked") List<Object> list(String k) { return (List<Object>) map().get(k); }
    }

    private static void check(boolean c, String msg) { checks++; if (!c) throw new AssertionError("FALLO: " + msg); }

    private static Res call(String method, String path, String user, Object body, String... extra) throws Exception {
        HttpRequest.Builder b = HttpRequest.newBuilder(URI.create("http://localhost:" + port + path));
        if (user != null) b.header("Authorization", "Bearer " + (user.contains("@") ? "dev:" + user : user));
        for (int i = 0; i < extra.length; i += 2) b.header(extra[i], extra[i + 1]);
        b.header("Content-Type", "application/json");
        b.method(method, body == null ? HttpRequest.BodyPublishers.noBody()
                : HttpRequest.BodyPublishers.ofString(Json.write(body)));
        HttpResponse<String> r = http.send(b.build(), HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
        return new Res(r.statusCode(), r.body().isEmpty() ? null : Json.parse(r.body()));
    }

    private static Res create(String user, String mode, int n) throws Exception {
        List<String> names = new java.util.ArrayList<>();
        for (int i = 0; i < n; i++) names.add("Nombre" + i);
        Map<String, Object> b = new java.util.LinkedHashMap<>();
        b.put("title", "Sorteo de " + user); b.put("mode", mode); b.put("participants", names);
        if (mode.equals("THEMED")) b.put("themes", List.of("Libros", "Dulces"));
        return call("POST", "/api/games", user, b);
    }

    public static void main(String[] args) throws Exception {
        var repo = new FileGameRepository(Files.createTempDirectory("amigo-auth").resolve("g.json"));
        HttpApp app = new HttpApp(0, new GameService(repo), false, Set.of("*"),
                new Auth.DevAuthenticator(), new Auth.Admins(Set.of("Admin@Test.com")));
        app.start();
        port = app.port();
        try {
            // Sin sesión
            check(call("POST", "/api/games", null, Map.of("mode", "SIMPLE")).status == 401, "crear sin sesión → 401");
            check(call("GET", "/api/my/games", null, null).status == 401, "mis sorteos sin sesión → 401");
            check(call("GET", "/api/me", "dev:mal", null).status == 200, "dev token válido");
            check(call("GET", "/api/me", "nada", null).status == 401, "token inválido → 401");

            Res me = call("GET", "/api/me", "admin@test.com", null);
            check(Boolean.TRUE.equals(me.map().get("isAdmin")), "admin detectado sin distinguir mayúsculas");
            check(Boolean.FALSE.equals(call("GET", "/api/me", "alice@test.com", null).map().get("isAdmin")), "alice no es admin");

            // Un correo sin confirmar nunca es admin
            check(!new Auth.Admins(Set.of("a@b.c")).isAdmin(new Auth.User("1", "a@b.c", false)), "admin exige correo confirmado");
            check(!new Auth.Admins(Set.of()).isAdmin(new Auth.User("1", "a@b.c", true)), "sin ADMIN_EMAIL nadie es admin");

            // Crear y listar
            Res g1 = create("alice@test.com", "SIMPLE", 5);
            check(g1.status == 201, "alice crea sorteo");
            String id1 = (String) g1.map().get("id");
            Res g2 = create("bob@test.com", "THEMED", 4);
            String id2 = (String) g2.map().get("id");
            check(call("GET", "/api/my/games", "alice@test.com", null).list("games").size() == 1, "alice ve solo el suyo");
            check(call("GET", "/api/my/games", "bob@test.com", null).list("games").size() == 1, "bob ve solo el suyo");

            // Panel admin: permisos
            check(call("GET", "/api/admin/games", null, null).status == 401, "admin sin sesión → 401");
            check(call("GET", "/api/admin/games", "alice@test.com", null).status == 403, "alice no entra al panel");
            Res all = call("GET", "/api/admin/games", "admin@test.com", null);
            check(all.status == 200 && all.list("games").size() == 2, "admin ve todos");
            check(call("GET", "/api/admin/games/" + id1, "alice@test.com", null).status == 403, "alice no ve el reparto");
            check(call("GET", "/api/admin/games/" + id1, null, null, "X-Admin-Token", (String) g1.map().get("adminToken")).status == 401,
                    "el enlace de organizador NO da acceso al reparto");

            // El reparto solo lo ve el admin y es una permutación sin puntos fijos
            Res det = call("GET", "/api/admin/games/" + id1, "admin@test.com", null);
            check(det.status == 200, "admin ve detalle");
            java.util.Set<Object> targets = new java.util.HashSet<>();
            for (Object o : det.list("participants")) {
                @SuppressWarnings("unchecked") Map<String, Object> p = (Map<String, Object>) o;
                check(!p.get("id").equals(p.get("targetId")), "nadie se regala a sí mismo");
                check(targets.add(p.get("targetId")), "receptor único");
                check(p.get("targetName") != null, "nombre del receptor");
            }
            check(!Json.write(call("GET", "/api/games/" + id1, null, null).json).contains("target"), "la vista pública no revela el reparto");
            check(!Json.write(call("GET", "/api/games/" + id1 + "/admin", null, null,
                    "X-Admin-Token", (String) g1.map().get("adminToken")).json).contains("target"), "la vista de organizador no revela el reparto");

            // Edición: permisos
            Map<String, Object> edit = Map.of("title", "Nuevo título", "budgetMin", 10, "budgetMax", 20, "names", Map.of("p0", "Marta"));
            check(call("PATCH", "/api/games/" + id1, null, edit).status == 401, "editar sin sesión → 401");
            check(call("PATCH", "/api/games/" + id1, "bob@test.com", edit).status == 403, "bob no edita el de alice");
            check(call("PATCH", "/api/games/" + id1, null, edit, "X-Admin-Token", (String) g1.map().get("adminToken")).status == 401,
                    "el enlace de organizador no basta para editar");
            Res ok = call("PATCH", "/api/games/" + id1, "alice@test.com", edit);
            check(ok.status == 200 && "Nuevo título".equals(ok.map().get("title")), "alice edita el suyo");
            check("Entre 10 € y 20 €".equals(ok.map().get("budget")), "presupuesto recalculado");

            // El reparto no cambia al editar
            Res det2 = call("GET", "/api/admin/games/" + id1, "admin@test.com", null);
            check(det2.list("participants").size() == det.list("participants").size(), "mismo nº de participantes");
            for (int i = 0; i < det.list("participants").size(); i++) {
                @SuppressWarnings("unchecked") Map<String, Object> a = (Map<String, Object>) det.list("participants").get(i);
                @SuppressWarnings("unchecked") Map<String, Object> b = (Map<String, Object>) det2.list("participants").get(i);
                check(a.get("targetId").equals(b.get("targetId")), "el reparto sigue igual tras editar");
            }
            check("Marta".equals(((Map<?, ?>) det2.list("participants").get(0)).get("name")), "nombre corregido");

            // Validaciones
            check(call("PATCH", "/api/games/" + id1, "alice@test.com", Map.of("names", Map.of("p1", "Marta"))).status == 400, "nombre repetido → 400");
            check(call("PATCH", "/api/games/" + id1, "alice@test.com", Map.of("names", Map.of("p1", " "))).status == 400, "nombre vacío → 400");
            check(call("PATCH", "/api/games/" + id1, "alice@test.com", Map.of("names", Map.of("zz", "X"))).status == 404, "participante inexistente");
            check(call("PATCH", "/api/games/" + id1, "alice@test.com", Map.of("budgetMin", 30, "budgetMax", 20)).status == 400, "mínimo > máximo");
            check(call("PATCH", "/api/games/" + id1, "alice@test.com", Map.of("themes", List.of("a", "b", "c"))).status == 400, "temas en sorteo sin temas");
            check(call("PATCH", "/api/games/" + id2, "bob@test.com", Map.of("themes", List.of("Libros"))).status == 400, "no se pueden quitar temas");
            Res th = call("PATCH", "/api/games/" + id2, "admin@test.com", Map.of("themes", List.of("Libross corregido", "Dulces")));
            check(th.status == 200, "admin corrige un tema");
            Res det3 = call("GET", "/api/admin/games/" + id2, "admin@test.com", null);
            for (Object o : det3.list("participants")) {
                String t = (String) ((Map<?, ?>) o).get("theme");
                check(t.equals("Libross corregido") || t.equals("Dulces"), "los temas de los participantes siguen el renombrado");
            }
            Map<String, Object> nobudget = new java.util.LinkedHashMap<>();
            nobudget.put("budgetMin", null);
            nobudget.put("budgetMax", null);
            Res cleared = call("PATCH", "/api/games/" + id1, "alice@test.com", nobudget);
            check(cleared.status == 200 && cleared.map().get("budget") == null, "quitar presupuesto");

            // Gestión con el enlace de organizador antiguo (permitir volver a ver)
            check(call("GET", "/api/games/" + id1 + "/admin", null, null, "X-Admin-Token", (String) g1.map().get("adminToken")).status == 200, "enlace de organizador sigue funcionando");
            check(call("GET", "/api/games/" + id1 + "/admin", "bob@test.com", null).status == 403, "bob no gestiona");
            check(call("GET", "/api/games/" + id1 + "/admin", "alice@test.com", null).status == 200, "alice gestiona por cuenta");

            // Borrado
            check(call("DELETE", "/api/games/" + id1, null, null).status == 401, "borrar sin sesión");
            check(call("DELETE", "/api/games/" + id1, "bob@test.com", null).status == 403, "bob no borra el de alice");
            check(call("DELETE", "/api/games/" + id1, null, null, "X-Admin-Token", (String) g1.map().get("adminToken")).status == 401, "el enlace no basta para borrar");
            check(call("DELETE", "/api/games/" + id1, "alice@test.com", null).status == 200, "alice borra el suyo");
            check(call("GET", "/api/games/" + id1, null, null).status == 404, "ya no existe");
            check(call("DELETE", "/api/games/" + id2, "admin@test.com", null).status == 200, "admin borra el de bob");
            check(call("GET", "/api/admin/games", "admin@test.com", null).list("games").isEmpty(), "panel vacío");
            check(call("DELETE", "/api/games/" + id2, "admin@test.com", null).status == 404, "borrar lo ya borrado → 404");

            // CORS con Authorization y PATCH/DELETE
            HttpRequest pre = HttpRequest.newBuilder(URI.create("http://localhost:" + port + "/api/games/x"))
                    .method("OPTIONS", HttpRequest.BodyPublishers.noBody()).header("Origin", "http://x.test").build();
            HttpResponse<String> pr = http.send(pre, HttpResponse.BodyHandlers.ofString());
            check(pr.statusCode() == 204, "preflight 204");
            check(pr.headers().firstValue("access-control-allow-headers").orElse("").contains("Authorization"), "CORS permite Authorization");
            check(pr.headers().firstValue("access-control-allow-methods").orElse("").contains("DELETE"), "CORS permite DELETE");
        } finally {
            app.stop();
        }
        System.out.println("OK (cuentas y admin): " + checks + " comprobaciones superadas");
    }
}
